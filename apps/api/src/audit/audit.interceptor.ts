import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable, from, switchMap, tap } from 'rxjs';
import { PrismaService } from '../common/prisma/prisma.service';
import { describe, errorText, targetLabel } from './audit-describe';
import { AuditService, AuditEntry } from './audit.service';

const SENSITIVE_KEYS = ['password', 'passwordHash', 'token', 'refreshToken', 'accessToken', 'secret'];

// 기록 완전 제외 — 인프라/폴링/메타 트래픽
const EXCLUDE_PATHS = [
  '/api/auth/me',
  '/api/auth/refresh',
  '/api/notifications',                       // 알림 읽음 표시 — 기록할 일이 아님
  '/api/logs',
  '/api/audit',
  '/api/lolbugi/scrim-stats/sync',             // 상태 폴링 POST 중복 방지는 dedupe에서 처리
  '/api/lolbugi/scrim-stats/champions',        // 외부 CDN 메타
  '/api/access-requests/count-pending',
  '/api/me/preferences',                       // 개인 화면 설정
  '/api/lolbugi/scrim-stats/predict',          // 팀 짤 때마다 부르는 계산 (저장하는 것 없음)
];

// GET 중에서도 특히 조회성 노이즈가 커서 완전 제외 (같은 경로의 변경 요청은 기록한다)
const EXCLUDE_GET_PATHS = [
  '/api/lolbugi/transactions/balance',         // 홈/장부 매 로드마다
  '/api/settings/menu-visibility',             // 매 페이지 로드마다 호출
  '/api/settings/home-layout',                 // 매 홈 로드마다 호출
  '/api/settings/stats-tabs',                  // 매 통계 로드마다 호출
];

// GET 반복 호출 억제 — 같은 유저 · 같은 path는 N초 동안 한 번만 기록
const DEDUP_WINDOW_MS = 60_000;
const MAX_DEDUP_ENTRIES = 2000;

function sanitizeBody(body: unknown): string | null {
  if (body == null) return null;
  try {
    const seen = new WeakSet<object>();
    const walk = (v: unknown): unknown => {
      if (v == null || typeof v !== 'object') return v;
      if (seen.has(v as object)) return '[Circular]';
      seen.add(v as object);
      if (Array.isArray(v)) return v.map(walk);
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        out[k] = SENSITIVE_KEYS.includes(k) ? '***' : walk(val);
      }
      return out;
    };
    const s = JSON.stringify(walk(body));
    return s.length > 4000 ? s.slice(0, 4000) + '…' : s;
  } catch {
    return null;
  }
}

function extractResource(path: string): string | null {
  const m = path.match(/^\/api\/(?:lolbugi\/)?([a-z-]+)/i);
  if (!m) return null;
  const raw = m[1];
  const map: Record<string, string> = {
    members: 'member',
    fees: 'fee',
    events: 'event',
    transactions: 'transaction',
    admins: 'admin',
    'access-requests': 'access-request',
    settings: 'setting',
    'scrim-stats': 'scrim-stat',
    audit: 'audit',
    logs: 'log',
    auth: 'auth',
    feedback: 'feedback',
    leagues: 'league',
    trash: 'trash',
  };
  return map[raw] ?? raw;
}

function actionFor(method: string, path: string): AuditEntry['action'] {
  if (method === 'DELETE') return 'DELETE';
  if (/\/(change|undo)$/.test(path.replace(/\?.*$/, ''))) return 'UPDATE'; // 회비 상태 바꾸기
  if (/\/restore$/.test(path.replace(/\?.*$/, ''))) return 'UPDATE'; // 삭제된 항목 되살리기
  if (method === 'POST') return 'CREATE';
  if (method === 'PATCH' || method === 'PUT') return 'UPDATE';
  // GET
  // /api/lolbugi/members/5 → READ (상세)
  // /api/lolbugi/members → LIST (목록)
  const stripped = path.replace(/\?.*$/, '').replace(/\/+$/, '');
  const segs = stripped.split('/').filter(Boolean);
  // ['api','lolbugi','members','5'] 또는 ['api','lolbugi','members']
  const last = segs[segs.length - 1];
  // 숫자/UUID류의 상세 조회
  const isId = /^\d+$/.test(last) || /^[0-9a-f-]{8,}$/i.test(last);
  return isId ? 'READ' : 'LIST';
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  // 같은 유저가 같은 GET을 반복 호출하면 1분 동안 한 번만 기록
  private recentRead = new Map<string, number>();

  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  private shouldDedupe(key: string): boolean {
    const now = Date.now();
    const last = this.recentRead.get(key);
    if (last && now - last < DEDUP_WINDOW_MS) return true;
    // 간단한 TTL — 크기 초과 시 oldest 비우기
    if (this.recentRead.size >= MAX_DEDUP_ENTRIES) {
      const cutoff = now - DEDUP_WINDOW_MS;
      for (const [k, t] of this.recentRead) {
        if (t < cutoff) this.recentRead.delete(k);
      }
    }
    this.recentRead.set(key, now);
    return false;
  }

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    // 인증 가드가 로그인한 관리자를 req.admin 에 넣는다 (req.user 가 아님)
    const req = ctx.switchToHttp().getRequest<Request & { admin?: { sub?: number; username?: string; name?: string | null; role?: string } }>();
    const res = ctx.switchToHttp().getResponse<Response>();

    const method = req.method;
    const path = (req.originalUrl || req.url).slice(0, 500);

    if (EXCLUDE_PATHS.some((p) => path.startsWith(p))) {
      return next.handle();
    }
    // 리그 화면의 자동 저장 — 조작할 때마다 오므로 기록하지 않는다 (만들기·지우기는 기록)
    if (method === 'PUT' && /^\/api\/lolbugi\/leagues\/\d+$/.test(path.replace(/\?.*$/, ''))) {
      return next.handle();
    }
    if (method === 'GET' && EXCLUDE_GET_PATHS.some((p) => path.startsWith(p))) {
      return next.handle();
    }

    // 조회는 기록하지 않는다 — 활동기록은 바꾼 것만 (2026-12-23 박태진)
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next.handle();

    const user = req.admin ?? {};
    const userKey = user.sub ?? user.username ?? 'anon';

    // 읽기 요청은 중복 억제 (같은 유저 · 같은 path · 같은 method)
    if (method === 'GET') {
      const dedupeKey = `${userKey}|${method}|${path.replace(/\?.*$/, '')}`;
      if (this.shouldDedupe(dedupeKey)) return next.handle();
    }

    const bodySnapshot = method === 'GET' ? null : sanitizeBody(req.body);
    const resource = extractResource(path);
    const action = actionFor(method, path);

    // 오류가 난 시점엔 응답 상태코드가 아직 200 이라, 오류 객체의 상태코드를 쓴다
    const write = (label: string | null, err?: { getStatus?: () => number; status?: number }) => {
      const statusCode = err
        ? err.getStatus?.() ?? (typeof err.status === 'number' ? err.status : 500)
        : res.statusCode || 500;
      // 로그인은 처리 뒤에야 누군지 안다
      const actor = (req.admin ?? user) as typeof user;
      let parsed: Record<string, unknown> = {};
      try { parsed = JSON.parse(bodySnapshot ?? '{}') ?? {}; } catch { /* 잘린 내용 */ }
      void describe(this.prisma, method, path, parsed, label).then((summary) =>
        this.audit.log({
          actorId: typeof actor.sub === 'number' ? actor.sub : null,
          actorName: actor.name ?? actor.username ?? (path.startsWith('/api/auth/login') && typeof parsed.username === 'string' ? parsed.username : null),
          actorRole: actor.role ?? null,
          method,
          path,
          resource,
          action,
          body: bodySnapshot,
          statusCode,
          summary,
          error: err ? errorText(err) : null,
        }),
      );
    };

    // 대상 이름은 처리 전에 읽는다 (지운 뒤에는 못 찾음)
    return from(targetLabel(this.prisma, path)).pipe(
      switchMap((label) => next.handle().pipe(tap({ next: () => write(label), error: (e) => write(label, e) }))),
    );
  }
}
