FROM --platform=$BUILDPLATFORM node:26-bookworm-slim AS dependencies
WORKDIR /app
RUN npm install --global corepack@0.37.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack pnpm install --frozen-lockfile
# CI runs the same locked dependency tree as the production build.
FROM dependencies AS tests
COPY . .
RUN corepack pnpm build
RUN install -d -o node -g node node_modules/.vite node_modules/.vite-temp
USER node
# Leave CPU and memory headroom for Vitest worker startup on the shared CI runner.
CMD ["node", "node_modules/vitest/vitest.mjs", "run", "--config", "dev/vitest.config.mjs", "--maxWorkers=2", "--testTimeout=30000"]

FROM dependencies AS build
COPY babel.config.js jsconfig.json vue.config.js ./
COPY src ./src
COPY public/third-party ./public/third-party
COPY standalone/assets.mjs standalone/build.mjs standalone/index.html ./standalone/
RUN corepack pnpm build:files
RUN install -d -m 0750 /data && install -d -m 0755 /smb
RUN mkdir /files-node-modules && cp -RL node_modules/oauth4webapi /files-node-modules/

FROM node:26-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production FILES_HOST=0.0.0.0 FILES_PORT=8080 FILES_DIRECTORY=/data FILES_DRIVES_DIRECTORY=/mnt FILES_MOUNT_POINTS=[]
COPY --from=build /app/build/file-browser ./build/file-browser
COPY --from=build /files-node-modules ./node_modules
COPY standalone/assets.mjs standalone/server.mjs standalone/storage.mjs standalone/state.mjs standalone/accounts.mjs standalone/totp.mjs standalone/oidc.mjs standalone/samba.mjs standalone/smb-drives.mjs standalone/mount-info.mjs ./standalone/
COPY LICENSE docs/NOTICE ./
COPY --from=build --chown=node:node /data /data
COPY --from=build /smb /smb
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.FILES_PORT + '/healthz').then(r => { if (!r.ok) process.exitCode = 1 }).catch(() => { process.exitCode = 1 })"]
CMD ["node", "standalone/server.mjs"]
