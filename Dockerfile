FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/central-de-pedidos/package.json apps/central-de-pedidos/
COPY apps/dashboard/package.json apps/dashboard/
COPY packages/feature-flags-core/package.json packages/feature-flags-core/
COPY packages/feature-flags-vue/package.json packages/feature-flags-vue/
COPY packages/feature-flags-nuxt/package.json packages/feature-flags-nuxt/
COPY packages/shared-types/package.json packages/shared-types/
RUN pnpm install --frozen-lockfile
COPY . .
ENV DATABASE_URL=file:/data/flags.db
RUN pnpm --filter @feature-control/api db:generate && pnpm build
