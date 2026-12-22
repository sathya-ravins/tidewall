# One image: the Fastify server plus the built web app it serves from /.

FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/board/package.json packages/board/
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --ignore-scripts
COPY tsconfig.base.json ./
COPY packages/board packages/board
COPY web web
RUN npm run build -w web

FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/board/package.json packages/board/
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --omit=dev --ignore-scripts -w server -w packages/board

FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0 TIDEWALL_WEB_ROOT=/app/web/dist
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY package.json ./
COPY packages/board packages/board
COPY server server
COPY --from=build /app/web/dist web/dist
# The runtime needs neither npm nor yarn, and the npm bundled with the base
# image carries its own copy of tar with open advisories.
# The upgrade takes Alpine security fixes released after the base image was built.
RUN apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
      /usr/local/bin/corepack /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg \
    # The file store writes here when no blob account is configured.
    && mkdir -p .data && chown node:node .data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/api/health || exit 1
# Node strips the TypeScript types itself, so there is no compile step.
CMD ["node", "server/src/main.ts"]
