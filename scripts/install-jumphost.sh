#!/usr/bin/env bash
# Installs the jump host with Docker on Debian or Ubuntu, and asks how people will reach it. Also for a new version,
# and to change the address later: run it again. Secrets that are there stay.
#
#   sudo ./scripts/install-jumphost.sh
#
# Without questions: MODE=ip|proxy ADDRESS=10.0.0.5 PORT=10002 (with proxy also BIND=127.0.0.1).
# NO_START=1 only writes the settings. More: docs/guide/gateway.md
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../services/gateway" && pwd)"
ENV_FILE="${ENV_FILE:-$DIR/.env}"
DEFAULT_PORT=10002
# Without the test servers of the compose file.
SERVICES=(db app gateway guacd runner browser caddy)

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
stop() { printf '\n\033[1;31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }
saved() { if [[ -f "$ENV_FILE" ]]; then sed -n "s/^$1=//p" "$ENV_FILE" | tail -1; fi; }
# Replaces the line of a setting, or adds it.
put() {
  local rest
  rest="$(grep -v "^$1=" "$ENV_FILE" || true)"
  printf '%s\n%s=%s\n' "$rest" "$1" "$2" > "$ENV_FILE"
}
# ask NAME "Question" "default": what is set already is not asked.
ask() {
  local answer
  [[ -n "${!1:-}" ]] && return
  [[ -t 0 ]] || stop "set $1 to run without questions."
  read -rp "$2${3:+ [$3]}: " answer
  printf -v "$1" '%s' "${answer:-${3:-}}"
}
own_address() { ip -4 route get 1.1.1.1 2> /dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p'; }

# Installing Docker needs root; who may use a Docker that is there already does not.
[[ -n "${NO_START:-}" || $EUID -eq 0 ]] || docker info > /dev/null 2>&1 || stop "run it with sudo."

step "How will people reach the jump host?"
cat <<'TEXT'
  1) By the IP address of this server: https://<IP>:<port>
     The certificate is made here, so the browser warns once.
  2) Behind a load balancer or reverse proxy, on a domain or subdomain: https://jump.example.com
     The load balancer holds the certificate and speaks plain HTTP to this server.
A path such as example.com/jump is not supported: give the jump host a name of its own.
TEXT
if [[ -z "${MODE:-}" ]]; then
  ask CHOICE "1 or 2" 1
  case "$CHOICE" in 1) MODE=ip ;; 2) MODE=proxy ;; *) stop "choose 1 or 2." ;; esac
fi
[[ "$MODE" == ip || "$MODE" == proxy ]] || stop "MODE is ip or proxy."

if [[ "$MODE" == ip ]]; then
  ask ADDRESS "IP address of this server, as people type it" "$(own_address)"
  [[ "$ADDRESS" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || stop "'$ADDRESS' is not an IPv4 address."
else
  ask ADDRESS "Domain that people type, such as jump.example.com"
  ADDRESS="${ADDRESS#http*://}"
  ADDRESS="${ADDRESS%/}"
  [[ "$ADDRESS" != */* ]] || stop "a path is not supported: use a subdomain, such as jump.example.com."
  [[ "$ADDRESS" =~ ^[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || stop "'$ADDRESS' is not a domain."
fi

ask PORT "TCP port on this server (Enter: $DEFAULT_PORT, or your own such as 443 or 8443)" "${OLD_PORT:-$DEFAULT_PORT}"
[[ "$PORT" =~ ^[0-9]+$ ]] && ((PORT >= 1 && PORT <= 65535)) || stop "'$PORT' is not a port from 1 to 65535."
if [[ -z "${NO_START:-}" && "$PORT" != "$(saved PORT)" ]] && ss -ltnH "sport = :$PORT" 2> /dev/null | grep -q .; then
  stop "port $PORT is in use. Choose another one."
fi

if [[ "$MODE" == ip ]]; then
  URL="https://$ADDRESS:$PORT"
  # A browser leaves out the port of HTTPS.
  URL="${URL%:443}"
  # No proxy in front: believe no X-Forwarded header (192.0.2.1 is an address for documentation, nobody has it).
  SITE="$URL" BIND=0.0.0.0 SNI="$ADDRESS" TRUSTED=192.0.2.1/32
else
  ask BIND "Address this server listens on: 127.0.0.1 when the load balancer runs here, else the private IP of this server" 127.0.0.1
  URL="https://$ADDRESS" SITE="http://:$PORT" SNI=localhost TRUSTED=private_ranges
fi

step "Settings: $ENV_FILE"
if [[ ! -f "$ENV_FILE" ]]; then
  # A database without its password cannot be opened again.
  if command -v docker > /dev/null && docker volume inspect "${COMPOSE_PROJECT_NAME:-jumphost-m0}_db-data" > /dev/null 2>&1; then
    stop "a database of an earlier install is there, but no settings file. Put the old .env back."
  fi
  (
    umask 077
    cat > "$ENV_FILE" <<TEXT
# Made by scripts/install-jumphost.sh. Keep a copy somewhere else: without VAULT_KEY no saved password can be read.
POSTGRES_PASSWORD=$(openssl rand -hex 32)
BETTER_AUTH_SECRET=$(openssl rand -base64 32)
VAULT_KEY=$(openssl rand -base64 32)
GATEWAY_SECRET=whsec_$(openssl rand -base64 32)
RUNNER_SECRET=whsec_$(openssl rand -base64 32)
TEXT
  )
  echo "New, with new secrets."
else
  echo "Secrets stay; only the address is set."
fi
put BIND_ADDRESS "$BIND"
put PORT "$PORT"
put PUBLIC_URL "$URL"
put SITE_ADDRESS "$SITE"
put DEFAULT_SNI "$SNI"
put TRUSTED_PROXIES "$TRUSTED"
[[ -z "${NO_START:-}" ]] || exit 0

step "Docker"
if ! docker compose version > /dev/null 2>&1 || ! docker buildx version > /dev/null 2>&1; then
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -yq docker.io docker-compose docker-buildx openssl iproute2
fi
docker compose version

# Before a new version changes the database of an earlier install.
if [[ -n "$(docker compose -f "$DIR/compose.yaml" --env-file "$ENV_FILE" ps -q --status running db 2> /dev/null)" ]]; then
  step "Backup first"
  ENV_FILE="$ENV_FILE" "$(dirname "$DIR")/../scripts/backup-jumphost.sh"
fi

step "Build and start (the first time about 10 minutes)"
cd "$DIR"
docker compose --env-file "$ENV_FILE" up -d --build "${SERVICES[@]}"
docker compose --env-file "$ENV_FILE" restart caddy

step "Check"
# Through the port, as a browser does. -k: the certificate of this server is its own.
check=(curl -fsSk -o /dev/null --max-time 5)
if [[ "$MODE" == ip ]]; then check+=(--connect-to "::127.0.0.1:$PORT" "$URL/login"); else check+=("http://$BIND:$PORT/login"); fi
for _ in $(seq 60); do
  if "${check[@]}" 2> /dev/null; then break; fi
  sleep 3
done
"${check[@]}" || stop "the jump host does not answer. See: cd $DIR && docker compose logs --tail 50"

printf '\nReady: %s\nOpen it at once: the first visitor makes the super admin account.\n' "$URL"
if [[ "$MODE" == ip ]]; then
  echo "Allow TCP $PORT in the firewall, from the people who use it only."
else
  cat <<TEXT
Point the load balancer at http://$BIND:$PORT with WebSocket on. For Nginx:

  location / {
      proxy_pass http://$BIND:$PORT;
      proxy_http_version 1.1;
      proxy_set_header Host \$host;
      proxy_set_header Upgrade \$http_upgrade;
      proxy_set_header Connection "upgrade";
      proxy_set_header X-Forwarded-Proto https;
      proxy_set_header X-Forwarded-For \$remote_addr;
      proxy_set_header X-Forwarded-For \$remote_addr;
      client_max_body_size 2g;
      proxy_request_buffering off;
      proxy_read_timeout 1h;
  }
TEXT
fi
