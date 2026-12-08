# ----- Stage 1: build (with all deps) -----
FROM node:20-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@10.27.0 --activate
WORKDIR /repo

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
COPY apps/api/package.json apps/api/
COPY packages/db/package.json packages/db/

RUN pnpm install --frozen-lockfile

COPY . .

RUN cd packages/db && pnpm exec prisma generate
RUN pnpm --filter @tj-labs/api build

# ----- Stage 2: runtime -----
FROM node:20-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

ENV NODE_ENV=production

COPY --from=build /repo /app

WORKDIR /app/apps/api
EXPOSE 3001

# 기동 시 미적용 마이그레이션을 먼저 반영한 뒤 서버를 띄운다 (실패하면 기동하지 않음)
CMD ["sh", "-c", "../../packages/db/node_modules/.bin/prisma migrate deploy --schema ../../packages/db/prisma/schema.prisma && exec node dist/main.js"]
