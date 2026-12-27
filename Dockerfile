FROM node:20-bookworm-slim AS builder
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm ci

COPY prisma ./prisma
COPY tsconfig*.json vite.config.ts tailwind.config.js postcss.config.js ./
COPY src ./src
COPY 1797832421911-twiggy_genie_v1 ./1797832421911-twiggy_genie_v1

RUN npm run build

FROM node:20-bookworm-slim AS runner
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV PORT=3001
ENV CORS_ORIGIN="*"
ENV DATABASE_URL="file:/app/prisma/data/twiggy.db"

COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/1797832421911-twiggy_genie_v1 ./1797832421911-twiggy_genie_v1

RUN mkdir -p /app/prisma/data
EXPOSE 3001

CMD ["sh", "-c", "npx prisma db push --skip-generate --accept-data-loss && npx tsx prisma/seed.ts && node dist/server/index.js"]
