# syntax=docker/dockerfile:1

FROM node:26-trixie-slim AS build
WORKDIR /app
ENV CI=true

# The footer shows the version according to git, so the build needs git and the repository.
RUN apt-get update \
  && apt-get install -y --no-install-recommends git \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

COPY . .
RUN npm run check
RUN npm run build

FROM nginx/nginx-unprivileged:stable-alpine-slim

LABEL org.opencontainers.image.title="WorkTime" \
      org.opencontainers.image.description="See how much of your working time pays for taxes, rent, savings and everything else." \
      org.opencontainers.image.licenses="MIT"

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY deploy/legal-missing.html /usr/share/nginx/errors/legal-missing.html
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
