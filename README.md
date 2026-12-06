# tj-labs

Multi-service personal platform (NestJS + Next.js + Prisma + SQLite, pnpm monorepo).

## Stack
- **Backend**: NestJS 10 (TypeScript, Prisma ORM)
- **Frontend**: Next.js 14 (App Router)
- **Database**: SQLite (dev) → PostgreSQL (future)
- **Infra**: Docker Compose + Nginx + Let's Encrypt
- **CI/CD**: GitHub Actions

## Services
- `/lolbugi/admin` — LoL 소모임 회비 관리
- `/lolbugi/tiers` — 내부 티어 관리
- `/lolbugi/scrim` — 내전 팀짜기 (planned)

## Local Dev

```bash
# 1. Install
pnpm install

# 2. Env
cp .env.example .env

# 3. DB
pnpm db:generate
pnpm db:migrate
pnpm db:seed    # optional sample data

# 4. Run
pnpm dev
# → API:  http://localhost:3001/api
# → Web:  http://localhost:3000
```

## Prod Deploy
Docker Compose on Oracle Cloud E2 instance behind Nginx reverse proxy.
