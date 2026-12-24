# Same Node version as the CI. Debian "slim" rather than Alpine: Prisma's
# engines are built for glibc, and Alpine uses musl.
FROM node:22-bookworm-slim AS base
# Prisma needs OpenSSL to talk to PostgreSQL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# 1. Dependencies. Copied before the source code so this layer stays cached
# as long as package.json and the lockfile don't change.
FROM base AS deps
COPY package.json package-lock.json ./
# The postinstall script runs `prisma generate`, which needs the schema.
COPY prisma ./prisma
RUN npm ci

# Applies the database migrations, run by docker compose before the app starts.
# The app image can't do it: the Prisma CLI is a dev dependency, left out of
# the standalone output. This stage sits before "runner" so that a plain
# `docker build` still produces the app image, which is the last stage.
FROM deps AS migrate
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

# 2. Build.
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# 3. Runtime: only the standalone server, no source code or dev dependencies.
FROM base AS runner
ENV NODE_ENV=production
# Listen on every interface, or the server is unreachable from outside the container.
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

COPY --from=builder /app/public ./public
# Owned by the unprivileged "node" user that the image provides.
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static

# Never run as root: a flaw in the app would not give root inside the container.
USER node
EXPOSE 3000
CMD ["node", "server.js"]
