# tj-labs

Multi-service personal platform (NestJS + Next.js + Prisma + SQLite, pnpm monorepo).

## Stack
- **Backend**: NestJS 10 (TypeScript, Prisma ORM)
- **Frontend**: Next.js 14 (App Router)
- **Database**: SQLite (dev) → PostgreSQL (future)
- **Infra**: Docker Compose + Nginx + Let's Encrypt
- **CI/CD**: main 에 push 하면 GitHub Actions(`build-images`)가 API·웹 이미지를 ghcr.io 에 빌드 → 서버에서 `./deploy/deploy.sh` (받아서 재시작만, 되돌릴 땐 `./deploy/deploy.sh <커밋해시>`). 서버에서 직접 빌드는 비상용 `docker compose -f docker-compose.prod.yml up -d --build` — 자세한 순서는 [`docs/운영배포_절차_GitHub빌드_서버재시작.md`](docs/운영배포_절차_GitHub빌드_서버재시작.md)

## Services
- `/lolbugi/admin` — 롤부기 관리자 (대시보드 · 회원 · 회비 · 이벤트 · 장부 · 관리자/접근요청)
- `/lolbugi/admin/scrim` — 내전 팀짜기
- 내부 티어 관리 — 스키마(`InternalTier`)만 있음, 화면 예정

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

- API 컨테이너는 기동 시 `prisma migrate deploy` 를 먼저 실행한다 (실패하면 기동 안 함).
- `db-backup` 컨테이너가 하루 한 번 `deploy/backups/dev_YYYYMMDD_HHMMSS.db` 로 SQLite 백업 (14일 보관).
  서버 자체 장애 대비로는 이 폴더를 주기적으로 서버 밖으로 복사할 것.
- 운영에서 `JWT_SECRET` 이 비어 있거나 `change-me` 로 시작하면 API 가 기동하지 않는다.
