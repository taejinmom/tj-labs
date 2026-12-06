# ----- Stage 1: build (with all deps) -----
FROM node:20-alpine AS build
RUN corepack enable && corepack prepare pnpm@10.27.0 --activate
WORKDIR /repo

# Manifests first (cache-friendly)
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
COPY apps/api/package.json apps/api/
COPY packages/db/package.json packages/db/

RUN pnpm install --frozen-lockfile

# Source
COPY . .

# Prisma client generation (CLI is devDep — only available here)
RUN cd packages/db && pnpm exec prisma generate

# NestJS build
RUN pnpm --filter @tj-labs/api build

# ----- Stage 2: runtime -----
FROM node:20-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production

# Copy entire built repo (keeps generated Prisma client + node_modules intact)
COPY --from=build /repo /app

WORKDIR /app/apps/api
EXPOSE 3001

CMD ["node", "dist/main.js"]
