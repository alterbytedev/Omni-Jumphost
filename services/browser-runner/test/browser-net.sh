#!/bin/sh
# Task 1: Chromium keeps its sandbox, reaches any address, and never the jump host. Makes and removes its own
# containers and networks. Needs Docker, and the internet for one address.
set -eu
cd "$(dirname "$0")/.."
p=jhcheck
cleanup() { docker rm -f $p-browser $p-gate $p-web >/dev/null 2>&1 || true; docker network rm $p-in $p-vnc $p-out >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup
docker build -q -t jumphost-browser browser >/dev/null
docker build -q -t jumphost-browser-runner . >/dev/null
docker network create --internal $p-in >/dev/null
docker network create --internal $p-vnc >/dev/null
docker network create $p-out >/dev/null
docker run -d --name $p-gate --network $p-out --user node --cap-drop ALL -e VNC_NAME=vnc-x jumphost-browser-runner \
  sh -c 'sleep 2; exec node gate.mjs' >/dev/null
docker network connect --alias gate $p-in $p-gate
docker network connect --alias vnc-x $p-vnc $p-gate
docker run -d --name $p-browser --network $p-in --network-alias browser --cap-drop ALL --security-opt no-new-privileges \
  --security-opt seccomp=seccomp.json --shm-size 256m -e VNC_PASSWORD=checkpass -e PROXY=http://gate:3128 jumphost-browser >/dev/null
sleep 8

fails=0
say() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got $2, wanted $3"; fails=1; fi; }
has() { docker exec $p-browser sh -c "$1" >/dev/null 2>&1 && echo yes || echo no; }
say "Chromium runs" "$(has 'pgrep -f "chromium.*profile" || grep -lq chromium /proc/[0-9]*/cmdline')" yes
say "without --no-sandbox" "$(has 'cat /proc/[0-9]*/cmdline | tr "\0" "\n" | grep -qx -- "--no[-]sandbox"')" no
say "with a renderer in a user namespace of its own" "$(docker exec $p-browser sh -c 'own=$(readlink /proc/self/ns/user); for d in /proc/[0-9]*; do grep -qa -- --type=renderer $d/cmdline 2>/dev/null || continue; [ "$(readlink $d/ns/user 2>/dev/null)" != "$own" ] && { echo yes; exit; }; done; echo no')" yes

# Through the proxy, as Chromium goes. bash speaks HTTP by itself: the image has no curl.
code() { docker exec $p-browser bash -c "exec 3<>/dev/tcp/gate/3128; printf 'GET $1 HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n' >&3; head -n1 <&3 | cut -d' ' -f2" 2>/dev/null || echo none; }
say "a site on the internet" "$(code http://example.com/)" 200
say "another one" "$(code http://deb.debian.org/debian/)" 200
say "loopback is refused" "$(code http://127.0.0.1:3128/)" 403
say "metadata is refused" "$(code http://169.254.169.254/)" 403
say "a Docker network of the gate is refused" "$(code http://$(docker inspect -f "{{(index .NetworkSettings.Networks \"$p-vnc\").IPAddress}}" $p-gate):5900/)" 403
say "no way around the gate" "$(has 'timeout 5 bash -c "</dev/tcp/1.1.1.1/443"')" no
say "the screen listens" "$(docker run --rm --network $p-vnc jumphost-browser bash -c 'timeout 5 head -c 3 </dev/tcp/vnc-x/5900' 2>/dev/null || echo no)" RFB
exit $fails
