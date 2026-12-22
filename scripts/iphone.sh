#!/usr/bin/env bash
set -euo pipefail

# Keep other repositories' Portless proxies and trust settings untouched.
export PORTLESS_STATE_DIR="$PWD/.portless" PORTLESS_PORT=1356 PORTLESS_SYNC_HOSTS=0
export PORTLESS_HTTPS=0 PORTLESS_LAN=1
if [[ "${1:-}" != "serve" ]]; then
  trap 'portless proxy stop' EXIT
  portless letterdesk bash scripts/iphone.sh serve
  exit
fi
[[ "$PORTLESS_URL" == "http://letterdesk.local:1356" ]] || exit 1
secret() { openssl rand -hex 32; }
admin=$(secret)
runtime=$(secret)
container=$(docker run --rm -d -e POSTGRES_PASSWORD="$admin" -p 127.0.0.1::5432 postgres:17-alpine)
cleanup() {
  if [[ -n "${web:-}" ]]; then kill "$web" 2>/dev/null || true; fi
  docker stop -t 2 "$container" >/dev/null
}
trap cleanup EXIT
for attempt in {1..60}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 0.5
done
db=$(docker port "$container" 5432/tcp)
export LETTERDESK_DATABASE_URL="postgres://letterdesk_runtime:$runtime@$db/postgres"
(
  cd apps/web
  export DATABASE_URL="postgres://postgres:$admin@$db/postgres"
  pnpm db:migrate
  pnpm db:setup-runtime
  OWNER_EMAIL=iphone@example.org OWNER_NAME=iPhone OWNER_PASSWORD=local-inbox-only WORKSPACE_NAME=Local pnpm db:provision
)
docker exec -i "$container" psql -v ON_ERROR_STOP=1 -U postgres <<'SQL'
UPDATE auth_user SET email_verified=true WHERE email='iphone@example.org';
INSERT INTO workspace_messages (tenant_id,thread,sender,recipient,subject,body,status)
SELECT tenant_id,gen_random_uuid(),'mira@example.org','iphone@example.org',
  'Saturday workshop','Hi! Do you have two places left for Saturday?','received'
FROM membership;
INSERT INTO workspace_messages (tenant_id,thread,sender,recipient,subject,body,status,created_at)
SELECT tenant_id,gen_random_uuid(),sender,'iphone@example.org',subject,body,'received',now()-age
FROM membership CROSS JOIN (VALUES
 ('leo@example.org','Gift voucher','Is there a printable version of the voucher?',interval '2 hours'),
 ('sara@example.org','Private group booking','Thanks for confirming our group booking!',interval '3 days')
) AS sample(sender,subject,body,age);
INSERT INTO workspace_settlements(tenant_id,thread,received_digest)
SELECT tenant_id,thread,encode(sha256(convert_to(id::text,'UTF8')),'hex')
FROM workspace_messages WHERE sender='sara@example.org';
SQL
(
  cd apps/web
  export BETTER_AUTH_URL="$PORTLESS_URL" BETTER_AUTH_SECRET="$(secret)" VAULT_KEY="$(secret)"
  export DATABASE_URL="" RESEND_API_KEY="" LETTERDESK_EVE_SECRET="" BLOB_READ_WRITE_TOKEN=""
  exec node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port "$PORT"
) &
web=$!
echo 'Local test account: iphone@example.org / local-inbox-only'
unset PORT HOST LETTERDESK_DATABASE_URL
EXPO_PUBLIC_LETTERDESK_LOCAL=1 pnpm --filter @letterdesk/mobile start
