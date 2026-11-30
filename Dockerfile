# syntax=docker/dockerfile:1.7
# Image de production de Maquette (Next.js « standalone »).
# Cibles :
#   runner (défaut) : le site, ~250 Mo, sans les dépendances de développement
#   tools           : migrations Prisma et seed (docker compose run --rm migrate)

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@10.34.9 --activate
WORKDIR /app

# ── Dépendances (couche mise en cache tant que package.json / pnpm-lock.yaml ne changent pas)
FROM base AS deps
COPY package.json pnpm-lock.yaml prisma.config.ts ./
COPY prisma ./prisma
# Le postinstall génère le client Prisma (src/generated, exclu du contexte par .dockerignore).
# Valeur factice : prisma.config.ts l'exige, rien ne s'y connecte pendant l'installation.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm install --frozen-lockfile

# ── Compilation
FROM deps AS builder
COPY . .
# Adresse publique du site, inscrite dans le JavaScript client au moment du build.
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
# Les modules serveur exigent ces variables dès leur chargement ; les vraies valeurs ne sont
# fournies qu'à l'exécution (fichier .env du serveur), jamais inscrites dans l'image.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build AUTH_SECRET=build-only \
    pnpm build

# ── Outils : migrations et seed (contient tout le code et les dépendances de développement)
FROM builder AS tools
CMD ["sh", "-c", "pnpm db:deploy && pnpm db:seed"]

# ── Site
FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 nodejs && useradd --system --uid 1001 --gid nodejs nextjs
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
