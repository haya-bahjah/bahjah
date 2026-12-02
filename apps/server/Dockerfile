FROM node:20-slim AS build
WORKDIR /repo
# Installed before `prisma generate` so Prisma detects the same OpenSSL
# version here as is installed in the final runtime stage below --
# otherwise it silently defaults to the wrong query engine target and
# crashes at runtime with a "Query Engine ... could not be located" error.
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/server/package.json apps/server/package.json
RUN npm install
COPY packages/shared packages/shared
COPY apps/server apps/server
RUN npm run build:shared
RUN npx prisma generate --schema=apps/server/prisma/schema.prisma
RUN npm run build --workspace=apps/server

FROM node:20-slim
WORKDIR /repo
ENV NODE_ENV=production
# Which commit this image was built from, so /api/health can answer "is the
# new build actually live" by being asked rather than guessed at.
#
# Render injects RENDER_GIT_COMMIT into the container by itself; Fly does
# not, so production has been reporting commit: null since it moved. It has
# to come in as a build argument because the git metadata is not in the
# build context -- the Dockerfile copies source, not .git.
ARG GIT_COMMIT=""
ARG GIT_BRANCH=""
ENV GIT_COMMIT=$GIT_COMMIT
ENV GIT_BRANCH=$GIT_BRANCH
# Prisma's schema/query engine binaries need libssl at runtime; the
# slim base image doesn't include it.
RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
COPY --from=build /repo/package.json package.json
COPY --from=build /repo/node_modules node_modules
COPY --from=build /repo/packages/shared packages/shared
COPY --from=build /repo/apps/server apps/server
COPY apps/web apps/web
EXPOSE 3001
# Applies any pending Prisma migrations and idempotently seeds the trivia
# question / knows-you-best prompt banks before the server starts -- safe
# to run on every boot (migrate deploy only applies pending migrations,
# and seed.ts skips tables that already have rows).
CMD ["npm", "run", "start:prod", "--workspace=apps/server"]
