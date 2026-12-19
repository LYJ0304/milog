FROM node:24-bookworm-slim AS build
ENV NEXT_TELEMETRY_DISABLED=1
RUN --mount=type=bind,target=/src --mount=type=secret,id=ca \
    set -eu; \
    if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; \
    mkdir /build; cp -R /src/. /build/; cd /build; \
    npm install -g pnpm@11.25.0; \
    pnpm install --frozen-lockfile --store-dir=/tmp/pnpm-store; \
    STANDALONE=1 pnpm build; \
    mv .next/standalone /release; \
    cp -R .next/static /release/.next/static; \
    cp -R public drizzle /release/; \
    pnpm exec esbuild scripts/db/user.ts scripts/db/migrate.ts --bundle --platform=node --outdir=/release/cli; \
    cd /; rm -rf /build /tmp/pnpm-store

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build --chown=node:node /release/ ./
ENV NODE_ENV=production HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
USER node
EXPOSE 3000
CMD ["sh","-c","node cli/migrate.js && exec node server.js"]
