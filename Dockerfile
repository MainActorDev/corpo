FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS base
WORKDIR /app
RUN npm install -g --ignore-scripts pnpm@11.24.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY server/package.json server/
COPY web/package.json web/
COPY camera/package.json camera/

FROM base AS web
RUN pnpm install --frozen-lockfile --filter @corpo/web
COPY web web
# The web app takes the types of the API from here.
COPY server/src/api-types.ts server/src/
RUN cd web && node_modules/.bin/vite build

FROM base AS deps
RUN pnpm install --frozen-lockfile --prod --filter @corpo/server

FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 CORPO_DATA_DIR=/data
# A new volume takes over this owner, those for the page camera too, so the server can write to it without root.
RUN mkdir -p /data/camera/in /data/camera/out && chown -R node:node /data
COPY --from=deps /app/node_modules node_modules
COPY --from=deps /app/server/node_modules server/node_modules
COPY server/package.json server/
COPY server/src server/src
# The rules that the app shares with the page camera.
COPY camera/pages.ts camera/
# The plugins that can be installed.
COPY plugins plugins
COPY --from=web /app/web/dist web/dist
USER node
EXPOSE 4180 4181
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:4180/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server/src/main.ts"]
