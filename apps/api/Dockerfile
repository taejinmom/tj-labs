# ----- Stage 1: deps -----
FROM node:20-alpine AS deps
RUN corepack enable && corepack prepare pnpm@10.27.0 --activate
WORKDIR /repo

# Monorepo manifests only (for cache efficiency)
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
COPY apps/api/package.json apps/api/
COPY packages/db/package.json packages/db/

RUN pnpm install --frozen-lockfile --prod=false

# ----- Stage 2: build -----
FROM node:20-alpine AS build
RUN corepack enable && corepack prepare pnpm@10.27.0 --activate
WORKDIR /repo

COPY --from=deps /repo/node_modules ./node_modules
COPY --from=deps /repo/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps /repo/packages/db/node_modules ./packages/db/node_modules
COPY . .

# Prisma generate + Nest build
RUN pnpm db:generate
RUN pnpm --filter @tj-labs/api build

# ----- Stage 3: runtime -----
FROM node:20-alpine AS runtime
RUN corepack enable && corepack prepare pnpm@10.27.0 --activate
WORKDIR /app

ENV NODE_ENV=production

# Only production files
COPY --from=build /repo/package.json /repo/pnpm-workspace.yaml /repo/pnpm-lock.yaml* ./
COPY --from=build /repo/apps/api/package.json ./apps/api/
COPY --from=build /repo/packages/db/package.json ./packages/db/
COPY --from=build /repo/packages/db/prisma ./packages/db/prisma
COPY --from=build /repo/packages/db/src ./packages/db/src
COPY --from=build /repo/apps/api/dist ./apps/api/dist

RUN pnpm install --frozen-lockfile --prod
RUN pnpm db:generate

WORKDIR /app/apps/api
EXPOSE 3001

CMD ["node", "dist/main.js"]
