import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';
import { AuditService, AuditEntry } from './audit.service';

const SENSITIVE_KEYS = ['password', 'passwordHash', 'token', 'refreshToken', 'accessToken', 'secret'];

// 기록 완전 제외 — 인프라/폴링/메타 트래픽
const EXCLUDE_PATHS = [
  '/api/auth/me',
  '/api/auth/refresh',
  '/api/logs',
  '/api/audit',
  '/api/lolbugi/scrim-stats/sync',             // 상태 폴링 POST 중복 방지는 dedupe에서 처리
  '/api/lolbugi/scrim-stats/champions',        // 외부 CDN 메타
  '/api/access-requests/count-pending',
  '/api/settings/menu-visibility',             // 매 페이지 로드마다 호출
  '/api/settings/home-layout',                 // 매 홈 로드마다 호출
  '/api/settings/stats-tabs',                  // 매 통계 로드마다 호출
];

// GET 중에서도 특히 조회성 노이즈가 커서 완전 제외
const EXCLUDE_GET_PATHS = [
  '/api/lolbugi/transactions/balance',         // 홈/장부 매 로드마다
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
  };
  return map[raw] ?? raw;
}

function actionFor(method: string, path: string): AuditEntry['action'] {
  if (method === 'DELETE') return 'DELETE';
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

  constructor(private readonly audit: AuditService) {}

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
    const req = ctx.switchToHttp().getRequest<Request & { user?: { sub?: number; username?: string; name?: string; role?: string } }>();
    const res = ctx.switchToHttp().getResponse<Response>();

    const method = req.method;
    const path = (req.originalUrl || req.url).slice(0, 500);

    if (EXCLUDE_PATHS.some((p) => path.startsWith(p))) {
      return next.handle();
    }
    if (method === 'GET' && EXCLUDE_GET_PATHS.some((p) => path.startsWith(p))) {
      return next.handle();
    }

    const user = req.user ?? {};
    const userKey = user.sub ?? user.username ?? 'anon';

    // 읽기 요청은 중복 억제 (같은 유저 · 같은 path · 같은 method)
    if (method === 'GET') {
      const dedupeKey = `${userKey}|${method}|${path.replace(/\?.*$/, '')}`;
      if (this.shouldDedupe(dedupeKey)) return next.handle();
    }

    const bodySnapshot = method === 'GET' ? null : sanitizeBody(req.body);
    const resource = extractResource(path);
    const action = actionFor(method, path);

    const write = () => {
      void this.audit.log({
        actorId: typeof user.sub === 'number' ? user.sub : null,
        actorName: user.name ?? user.username ?? null,
        actorRole: user.role ?? null,
        method,
        path,
        resource,
        action,
        body: bodySnapshot,
        statusCode: res.statusCode || 500,
      });
    };

    return next.handle().pipe(tap({ next: write, error: write }));
  }
}
