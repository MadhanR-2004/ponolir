# The website. Build and start everything with "docker compose up" in the main folder.
FROM node:24-slim AS build
WORKDIR /srv
ENV NEXT_TELEMETRY_DISABLED=1 PONOLIR_STANDALONE=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The build stores these two addresses, so build again after changing them.
ARG PONOLIR_API_URL=http://127.0.0.1:8000
ARG PONOLIR_MEDIA_BASE_URL=http://localhost:8000/local-media
ENV PONOLIR_API_URL=$PONOLIR_API_URL PONOLIR_MEDIA_BASE_URL=$PONOLIR_MEDIA_BASE_URL
RUN npm run build

FROM node:24-slim
WORKDIR /srv
ARG PONOLIR_API_URL=http://127.0.0.1:8000
ARG PONOLIR_MEDIA_BASE_URL=http://localhost:8000/local-media
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000 \
    PONOLIR_API_URL=$PONOLIR_API_URL PONOLIR_MEDIA_BASE_URL=$PONOLIR_MEDIA_BASE_URL
COPY --from=build --chown=node:node /srv/.next/standalone ./
COPY --from=build --chown=node:node /srv/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
