#!/usr/bin/env bash
set -euo pipefail

# Only the .tech -> .dev router migration can require a candidate before
# main is deployed. Every later release uses the actual live staging host.
if [ "$GITHUB_REF" = refs/heads/main ]; then
  # The deployment can start after the main push. Wait for the new router.
  for attempt in $(seq 1 24); do
    if curl -fsS --connect-timeout 5 --max-time 10 -D - -o /dev/null \
        https://user-volokovykh.msk1.amvera.dev/ | grep -qi '^x-co-va-preview: staging'; then
      exit 0
    fi
    sleep 10
  done
  echo 'Deployed User staging gateway is not ready'
  exit 1
fi

git fetch --no-tags --depth=1 origin main
old_config="$(git show FETCH_HEAD:nginx.conf)"
if grep -Fq 'server_name ~^.+\.amvera\.tech$;' <<< "$old_config" &&
   grep -Fq 'server_name ~^.+\.amvera\.dev$;' nginx.conf; then
  docker image inspect user-immutable-assets >/dev/null 2>&1 ||
    docker build --progress=plain -t user-immutable-assets .
  docker run -d --rm -p 127.0.0.1:18080:3000 user-immutable-assets
  for attempt in $(seq 1 12); do
    if curl -fsS --max-time 15 -D - -o /dev/null \
        -H 'Host: user-volokovykh.msk1.amvera.dev' http://127.0.0.1:18080/ |
        grep -qi '^x-co-va-preview: staging'; then
      echo 'USER_RUNTIME_CANDIDATE_PORT=18080' >> "$GITHUB_ENV"
      echo 'Domain migration: testing the new nginx candidate, not the previous deployment'
      exit 0
    fi
    sleep 3
  done
  echo 'New User staging gateway is not ready'
  exit 1
fi
