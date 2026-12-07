FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY index.html share-scene.mjs furniture-scene.mjs ./
COPY floorplans ./floorplans
COPY scripts/build-web.mjs ./scripts/build-web.mjs
ARG ICP_NUMBER=""
ENV ICP_NUMBER=${ICP_NUMBER}
RUN npm run build

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
