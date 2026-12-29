FROM node:22-bookworm-slim AS frontend
WORKDIR /src
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ARG VITE_GOOGLE_CLIENT_ID=""
RUN node --experimental-strip-types --test tests/sepayQr.test.mjs && npm run build

FROM node:22-bookworm-slim AS agent
WORKDIR /src
COPY ai-service/package*.json ./
RUN npm ci
COPY ai-service/ ./
RUN npm run build && npm prune --omit=dev

FROM php:8.4-fpm-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl git unzip nginx supervisor libicu-dev libzip-dev libpng-dev libjpeg-dev libfreetype6-dev \
    && docker-php-ext-configure gd --with-freetype --with-jpeg \
    && docker-php-ext-install -j"$(nproc)" intl zip gd pdo_mysql opcache \
    && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
COPY --from=agent /usr/local/bin/node /usr/local/bin/node
WORKDIR /app/backend
COPY backend/ ./
RUN composer install --no-dev --no-interaction --prefer-dist --optimize-autoloader --no-progress \
    && composer check-platform-reqs --no-dev \
    && mkdir -p storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs bootstrap/cache \
    && chown -R www-data:www-data storage bootstrap/cache
COPY --from=frontend /src/dist /app/frontend
COPY --from=agent /src/dist /app/agent/dist
COPY --from=agent /src/node_modules /app/agent/node_modules
COPY --from=agent /src/package.json /app/agent/package.json
COPY deploy/render/nginx.conf /etc/nginx/sites-enabled/default
COPY deploy/render/supervisord.conf /etc/supervisor/conf.d/hms.conf
COPY deploy/render/php.ini /usr/local/etc/php/conf.d/99-hms.ini
COPY deploy/render/fpm.conf /usr/local/etc/php-fpm.d/zz-hms.conf
COPY deploy/render/start.sh deploy/render/init-demo.php /app/render/
# Synthetic account in SePay Test Mode only
ENV SEPAY_MODE=sandbox SEPAY_BANK=MB SEPAY_ACCOUNT_NUMBER=0000000001
EXPOSE 10000
CMD ["bash", "/app/render/start.sh"]
