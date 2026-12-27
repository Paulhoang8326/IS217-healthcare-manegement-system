#!/usr/bin/env bash
set -euo pipefail
cd /app/backend
: "${DB_HOST:?Dedicated demo MySQL host required}"
: "${DB_DATABASE:?Dedicated demo database required}"
: "${DB_USERNAME:?Dedicated demo account required}"
: "${DB_PASSWORD:?Dedicated demo DB password required}"
: "${HMS_DEMO_DB_TOKEN:?Dedicated demo database token required}"
: "${HMS_DEMO_PASSWORD:?Private demo login password required}"
: "${APP_KEY:?Render-generated app key required}"
: "${JWT_SECRET:?JWT secret required}"
: "${SEPAY_WEBHOOK_SECRET:?Unique webhook secret required}"
[[ "${DB_CONNECTION:-}" == mysql && "${HMS_RENDER_DEMO:-}" == 1 ]]
[[ "${PORT:-10000}" == 10000 ]]
[[ "${#HMS_DEMO_PASSWORD}" -ge 16 ]]
[[ -z "${DB_URL:-}" && -z "${DB_SOCKET:-}" ]]
export APP_KEY="base64:${APP_KEY#base64:}"
export APP_URL="${APP_URL:-${RENDER_EXTERNAL_URL:-}}"
: "${APP_URL:?Set APP_URL or use Render external URL}"
export FRONTEND_URL="${FRONTEND_URL:-$APP_URL}"
export HMS_BASE_URL=http://127.0.0.1:10000
export MYSQL_ATTR_SSL_CA="${MYSQL_ATTR_SSL_CA:-/etc/ssl/certs/ca-certificates.crt}"
[[ -r "$MYSQL_ATTR_SSL_CA" ]]
# Fail closed before migrations unless the DB is empty or bound to this deployment.
php /app/render/init-demo.php guard
php artisan migrate --force --no-interaction
php /app/render/init-demo.php seed
php /app/render/init-demo.php shifts
if [[ "${RENDER_SERVICE_ID:-}" == srv-dcodm1cipgvc73f55ik0 ]]; then
    php /app/render/init-demo.php probe
fi
php artisan config:cache
php artisan route:cache
chown -R www-data:www-data storage bootstrap/cache
nginx -t
php-fpm -t
exec supervisord -c /etc/supervisor/conf.d/hms.conf
