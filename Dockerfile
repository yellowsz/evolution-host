# syntax=docker/dockerfile:1.7
# Multi-stage build for evolution-host.

# ─── Stage 1: install + build ─────────────────────────────────
FROM node:20-bookworm-slim AS build

WORKDIR /app

# Install OS deps that node-gyp sometimes needs (canvas, sharp, etc.)
# We don't currently use them, but cheap insurance.
RUN apt-get update -qq && apt-get install -y --no-install-recommends \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Cache npm layer
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# Build frontend + (in-source) bundle
COPY tsconfig.json vite.config.ts ./
COPY index.html ./
COPY src ./src
COPY prompts ./prompts
RUN npm run web:build

# ─── Stage 2: runtime image ───────────────────────────────────
FROM node:20-bookworm-slim AS runtime

WORKDIR /app

# Production-only deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# Built artifacts + runtime sources
COPY --from=build /app/dist ./dist
COPY --from=build /app/prompts ./prompts
COPY tsconfig.json ./
COPY src ./src

# Data volume: persists conversations, prompts, profile, provider.json
# etc. across container restarts.
RUN mkdir -p /app/data
VOLUME ["/app/data"]

# Port
EXPOSE 3939

# Healthcheck: hit /api/state every 30s
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3939/api/state').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Use the bundled web entry: build once, then serve.
CMD ["npx", "tsx", "src/server.ts"]
