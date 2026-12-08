import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';
import { AuditService, AuditEntry } from './audit.service';

// 민감한 필드는 로그에 '***' 로 마스킹
const SENSITIVE_KEYS = ['password', 'passwordHash', 'token', 'refreshToken', 'accessToken', 'secret'];

// 감사 로그에서 제외할 path prefix — 조회성·인프라성 트래픽, 로그 그 자체
const EXCLUDE_PATHS = [
  '/api/auth/me',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/refresh',
  '/api/auth/google',
  '/api/logs',
  '/api/audit',
  '/api/lolbugi/scrim-stats/sync',
  '/api/access-requests/count-pending',
];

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

// /api/lolbugi/members/5 → resource="member"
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
  };
  return map[raw] ?? raw;
}

function actionFor(method: string, path: string): AuditEntry['action'] {
  if (method === 'DELETE') return 'DELETE';
  if (method === 'POST') {
    // POST /xxx/:id/approve 같은 하위 액션도 CREATE 로 봐두면 충분
    return 'CREATE';
  }
  return 'UPDATE';
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<Request & { user?: { sub?: number; username?: string; name?: string; role?: string } }>();
    const res = ctx.switchToHttp().getResponse<Response>();

    const method = req.method;
    if (method !== 'POST' && method !== 'PATCH' && method !== 'DELETE') {
      return next.handle();
    }
    const path = req.originalUrl || req.url;
    if (EXCLUDE_PATHS.some((p) => path.startsWith(p))) {
      return next.handle();
    }

    const bodySnapshot = sanitizeBody(req.body);
    const resource = extractResource(path);
    const action = actionFor(method, path);
    const user = req.user ?? {};

    return next.handle().pipe(
      tap({
        next: () => {
          void this.audit.log({
            actorId: typeof user.sub === 'number' ? user.sub : null,
            actorName: user.name ?? user.username ?? null,
            actorRole: user.role ?? null,
            method,
            path: path.slice(0, 500),
            resource,
            action,
            body: bodySnapshot,
            statusCode: res.statusCode,
          });
        },
        error: () => {
          // 실패한 요청도 기록
          void this.audit.log({
            actorId: typeof user.sub === 'number' ? user.sub : null,
            actorName: user.name ?? user.username ?? null,
            actorRole: user.role ?? null,
            method,
            path: path.slice(0, 500),
            resource,
            action,
            body: bodySnapshot,
            statusCode: res.statusCode || 500,
          });
        },
      }),
    );
  }
}
