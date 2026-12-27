FROM node:20-alpine AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY prisma ./prisma
COPY tsconfig*.json vite.config.ts tailwind.config.js postcss.config.js ./
COPY src ./src
COPY 1797832421911-twiggy_genie_v1 ./1797832421911-twiggy_genie_v1

RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
ENV DATABASE_URL="file:./data/twiggy.db"

COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/1797832421911-twiggy_genie_v1 ./1797832421911-twiggy_genie_v1

RUN mkdir -p /app/prisma/data /app/data
EXPOSE 3001

CMD ["sh", "-c", "npx prisma db push --skip-generate && npx tsx prisma/seed.ts && node dist/server/index.js"]
