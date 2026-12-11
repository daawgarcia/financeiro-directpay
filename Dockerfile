FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate && npx next build

FROM base AS prismacli
WORKDIR /opt/prisma-cli
RUN echo '{}' > package.json && npm install --no-audit --no-fund prisma@6.19.3

FROM base AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN useradd --system --uid 1001 app
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=build /app/prisma/migrations ./prisma/migrations
COPY --from=build /app/prisma/criar-admin.mjs ./prisma/criar-admin.mjs
COPY --from=build /app/prisma/casos-teste.mjs ./prisma/casos-teste.mjs
COPY --from=build /app/node_modules/bcryptjs ./node_modules/bcryptjs
COPY --from=prismacli /opt/prisma-cli /opt/prisma-cli
RUN mkdir -p .next/cache && chown -R app .next/cache
USER app
EXPOSE 3000
CMD ["sh", "-c", "node /opt/prisma-cli/node_modules/prisma/build/index.js migrate deploy --schema prisma/schema.prisma && node prisma/criar-admin.mjs && node server.js"]
