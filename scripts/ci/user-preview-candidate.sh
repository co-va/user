#!/usr/bin/env bash
set -euo pipefail

: "${HEAD_SHA:?exact User candidate SHA required}"
: "${CORE_PREVIEW_SHA:?verified Core integration revision required}"
test "$(git ls-remote origin refs/heads/staging | cut -f1)" = "$HEAD_SHA"
fixture="$(mktemp -d "$RUNNER_TEMP/user-preview-candidate.XXXXXX")"
cleanup() {
  docker rm -f user-preview-candidate user-preview-tls >/dev/null 2>&1 || true
  if test -f "$fixture/core/docker-compose.staging.yml"; then
    (cd "$fixture/core" && docker compose -f docker-compose.staging.yml down -v) >/dev/null 2>&1 || true
  fi
  rm -rf "$fixture"
}
trap cleanup EXIT

git init -q "$fixture/core"
git -C "$fixture/core" fetch --no-tags --depth=1 https://github.com/co-va/core.git "$CORE_PREVIEW_SHA"
git -C "$fixture/core" checkout --detach -q FETCH_HEAD
test "$(git -C "$fixture/core" rev-parse HEAD)" = "$CORE_PREVIEW_SHA"
(cd "$fixture/core" && docker compose -f docker-compose.staging.yml up -d --build db backend)
for i in $(seq 1 60); do
  if curl -fsS http://localhost:3000/health >/dev/null; then break; fi
  sleep 2
done
curl -fsS http://localhost:3000/health

# Use the actual image built and checked by the preceding CI step.
docker run -d --name user-preview-candidate -p 127.0.0.1:3100:3000 user-immutable-assets
mkdir -p "$fixture/tls"
openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
  -keyout "$fixture/tls/key.pem" -out "$fixture/tls/cert.pem" \
  -subj '/CN=user-volokovykh.msk1.amvera.tech' \
  -addext 'subjectAltName=DNS:user-volokovykh.msk1.amvera.tech,DNS:api.va-tools.ru'
cat > "$fixture/gateway.conf" <<'NGINX'
server {
  listen 127.0.0.1:443 ssl default_server;
  server_name _;
  ssl_certificate /etc/nginx/tls/cert.pem;
  ssl_certificate_key /etc/nginx/tls/key.pem;
  return 421;
}
server {
  listen 127.0.0.1:443 ssl;
  server_name user-volokovykh.msk1.amvera.tech;
  ssl_certificate /etc/nginx/tls/cert.pem;
  ssl_certificate_key /etc/nginx/tls/key.pem;
  location / {
    proxy_set_header Host $host;
    proxy_pass http://127.0.0.1:3100;
  }
}
server {
  listen 127.0.0.1:443 ssl;
  server_name api.va-tools.ru;
  ssl_certificate /etc/nginx/tls/cert.pem;
  ssl_certificate_key /etc/nginx/tls/key.pem;
  location / {
    proxy_set_header Host $host;
    proxy_pass http://127.0.0.1:3000;
  }
}
NGINX
docker run -d --network host --name user-preview-tls \
  -v "$fixture/tls:/etc/nginx/tls:ro" \
  -v "$fixture/gateway.conf:/etc/nginx/conf.d/default.conf:ro" nginx:1.27-alpine
preview=user-volokovykh.msk1.amvera.tech
api=api.va-tools.ru
base="https://$preview"
local_fetch() {
  curl --noproxy '*' --cacert "$fixture/tls/cert.pem" \
    --resolve "$preview:443:127.0.0.1" --resolve "$api:443:127.0.0.1" \
    --retry 5 --retry-all-errors --retry-delay 4 --connect-timeout 8 --max-time 25 -sS "$@"
}
for f in index.html core/environment.js user/main.js ui/v2/v2.css manifest.webmanifest user-icon.svg apple-touch-icon.png; do
  url="/$f"; if [ "$f" = index.html ]; then url=/; fi
  local_fetch --fail -D "$fixture/headers" "$base$url" -o "$fixture/actual"
  grep -qi '^x-co-va-preview: staging' "$fixture/headers"
  if [ "$f" = apple-touch-icon.png ]; then grep -qi '^content-type:.*image/png' "$fixture/headers"; fi
  git show "$HEAD_SHA:$f" > "$fixture/expected"
  cmp "$fixture/expected" "$fixture/actual"
done
# The separate production image must also ship the identical, real PNG.
curl -fsS --retry 5 --retry-all-errors -D "$fixture/production-icon.headers" \
  -H 'Host: user.va-tools.ru' http://127.0.0.1:3100/apple-touch-icon.png -o "$fixture/production-icon"
grep -qi '^content-type:.*image/png' "$fixture/production-icon.headers"
cmp "$fixture/production-icon" apple-touch-icon.png
test "$(local_fetch -o /dev/null -w '%{http_code}' -X PUT "$base/api/account/me")" = 405
status="$(local_fetch -D "$fixture/cors" -o /dev/null -w '%{http_code}' \
  -X OPTIONS "https://$api/account/me" -H "Origin: $base" \
  -H 'Access-Control-Request-Method: PUT' -H 'Access-Control-Request-Headers: authorization,content-type')"
test "$status" = 200 -o "$status" = 204
grep -Fqi "access-control-allow-origin: $base" "$fixture/cors"
for route in 'PUT /account/me' 'PUT /account/events/ci-denied-id' 'PUT /account/notes/ci-denied-id' 'POST /account/contacts/ci-denied-id/records'; do
  method="${route%% *}"; path="${route#* }"
  status="$(local_fetch -o /dev/null -w '%{http_code}' -X "$method" "https://$api$path" \
    -H 'Authorization: Bearer ci-invalid-user-token' -H "Origin: $base" -H 'Content-Type: application/json' -d '{}')"
  case "$status" in 401|403) ;; *) echo "Unexpected candidate Core status: $method $path -> $status"; exit 1 ;; esac
done
USER_RUNTIME_BASE="$base/" USER_RUNTIME_ISOLATED=1 node scripts/ci/user-runtime-smoke.mjs
test "$(git ls-remote origin refs/heads/staging | cut -f1)" = "$HEAD_SHA"
echo "PASS exact candidate assets, true isolated Core CORS/write auth and full browser, no production account access"
