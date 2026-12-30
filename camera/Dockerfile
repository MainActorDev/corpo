# The page camera: Chromium and nothing else. Built from the folder above, see compose.yml and "pnpm camera".
FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/browsers
RUN npm install -g --ignore-scripts pnpm@11.24.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY camera/package.json camera/
RUN pnpm install --frozen-lockfile --prod --filter @corpo/camera
# The Chromium that belongs to this version of playwright-core, with the libraries and fonts that it needs.
RUN node camera/node_modules/playwright-core/cli.js install --with-deps --only-shell chromium && rm -rf /var/lib/apt/lists/*
# New volumes take over this owner.
RUN mkdir -p /camera/in /camera/out && chown -R node:node /camera
COPY camera/pages.ts camera/main.ts camera/
USER node
CMD ["node", "camera/main.ts"]
