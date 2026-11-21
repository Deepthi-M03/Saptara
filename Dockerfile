# Production image: Node 22 + Chromium (for Tamil/Malayalam PDF reports) + built website.
FROM mcr.microsoft.com/playwright:v1.50.0-noble AS base
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends fonts-noto-core fonts-noto-ui-core && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev --ignore-scripts || npm install --omit=dev
RUN npm install --no-save esbuild@0.25 react@19 react-dom@19
COPY . .
RUN node scripts/build-web.mjs && npx playwright install chromium
USER pwuser
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:4000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh", "-c", "node scripts/migrate.ts && node apps/server/src/main.ts"]
