# The images of the servers. The site is not here, it runs on Vercel, and apps/code-runner has a Dockerfile of its own.
#
#   docker build --target http-backend -t quickdraw-http-backend .
#
# Targets: http-backend, ws-backend, worker, ai-interviewer-agent, and migrate, which updates the tables and ends.
# Settings are environment variables, see .env.example of each app. None of them belongs in here.

# Node 22.18 or newer, because the servers load the .ts files of packages/ as they are.
# Debian and not Alpine: LiveKit has no build for Alpine.
FROM node:22.24.0-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e AS base
# Prisma needs openssl, also to find out which engine fits. LiveKit needs the certificates.
# tini is the first process: it passes on the signal to stop, which Node ignores when it is the first itself.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates openssl tini \
 && rm -rf /var/lib/apt/lists/*

# What runs in the end. No package managers: nothing uses them there, and scans find old packages in them.
FROM base AS runtime
RUN rm -rf /usr/local/lib/node_modules /opt/yarn-* \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
ENV NODE_ENV=production
# The user "node" as a number: Kubernetes cannot check that a name is not root.
# The files belong to root, so the servers cannot change their own code.
USER 1000:1000
ENTRYPOINT ["tini", "--"]

# Only what decides which packages are installed, so that a change of the code does not install them again.
FROM base AS manifests
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NODE_DISABLE_COMPILE_CACHE=1 PNPM_HOME=/pnpm
# The command line of Prisma, and TypeScript. They come along with other packages, but nothing that runs uses them.
ENV BUILD_ONLY="node_modules/.pnpm/prisma@* node_modules/.pnpm/@prisma+engines@* node_modules/.pnpm/typescript@*"
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack enable && corepack install && pnpm config set store-dir /pnpm/store
COPY apps/http-backend/package.json apps/http-backend/
COPY apps/ws-backend/package.json apps/ws-backend/
COPY apps/worker/package.json apps/worker/
COPY apps/ai-interviewer-agent/package.json apps/ai-interviewer-agent/
COPY packages/backend-common/package.json packages/backend-common/
COPY packages/common/package.json packages/common/
COPY packages/db/package.json packages/db/
COPY packages/monitoring/package.json packages/monitoring/
COPY packages/typescript-config packages/typescript-config
# Installing packages/db also makes the Prisma client
COPY packages/db/prisma/schema.prisma packages/db/prisma/
# The servers list some of our packages only for development, so the install for production leaves them out.
# This one link finds them all: @repo/db is packages/db.
RUN mkdir apps/node_modules && ln -s ../../packages apps/node_modules/@repo

FROM manifests AS build
# QuickDraw is the root: some apps use its TypeScript
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter QuickDraw \
      --filter "http-backend..." --filter "ws-backend..." --filter "worker..." --filter "ai-interviewer-agent..."
COPY packages packages
COPY apps apps
RUN pnpm --filter http-backend --filter ws-backend --filter worker --filter ai-interviewer-agent build

# The packages that run, without the tools for development. The three dots mean: with our packages that it uses.
# These stay in packages/. `pnpm deploy` would copy them into node_modules, where Node loads no .ts files.
FROM manifests AS http-backend-packages
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --prod --frozen-lockfile --filter "http-backend..." \
 && rm -rf $BUILD_ONLY

FROM manifests AS ws-backend-packages
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --prod --frozen-lockfile --filter "ws-backend..." \
 && rm -rf $BUILD_ONLY

FROM manifests AS worker-packages
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --prod --frozen-lockfile --filter "worker..." \
 && rm -rf $BUILD_ONLY

FROM manifests AS ai-interviewer-agent-packages
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --prod --frozen-lockfile --filter "ai-interviewer-agent..." \
 && rm -rf $BUILD_ONLY

FROM manifests AS migrate-packages
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --prod --frozen-lockfile --filter @repo/db

FROM runtime AS migrate
WORKDIR /app/packages/db
COPY --from=migrate-packages /app /app
COPY packages/db/prisma prisma
CMD ["node", "node_modules/prisma/build/index.js", "migrate", "deploy"]

FROM runtime AS ai-interviewer-agent
WORKDIR /app/apps/ai-interviewer-agent
COPY --from=ai-interviewer-agent-packages /app /app
COPY --from=build /app/apps/ai-interviewer-agent/dist dist
EXPOSE 8080
HEALTHCHECK --start-period=20s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 8080}`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/agent.js", "start"]

FROM runtime AS worker
WORKDIR /app/apps/worker
COPY --from=worker-packages /app /app
COPY packages /app/packages
# How emails are sent is part of the API
COPY --from=build /app/apps/http-backend/dist /app/apps/http-backend/dist
COPY --from=build /app/apps/worker/dist dist
EXPOSE 8081
HEALTHCHECK --start-period=20s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 8081}/health`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/index.js"]

FROM runtime AS ws-backend
WORKDIR /app/apps/ws-backend
COPY --from=ws-backend-packages /app /app
COPY packages /app/packages
COPY --from=build /app/apps/ws-backend/dist dist
EXPOSE 8080
HEALTHCHECK --start-period=20s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 8080}/health`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/index.js"]

FROM runtime AS http-backend
WORKDIR /app/apps/http-backend
COPY --from=http-backend-packages /app /app
COPY packages /app/packages
COPY --from=build /app/apps/http-backend/dist dist
EXPOSE 3001
HEALTHCHECK --start-period=20s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 3001}/health`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/index.js"]
