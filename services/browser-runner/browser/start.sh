#!/bin/sh
# Starts the screen, then Chromium in it. Settings come from the runner.
# SCREEN is WIDTHxHEIGHT. START_URL may be empty. All traffic goes through PROXY: the network has no other way out.
set -eu
: "${VNC_PASSWORD:?}" "${SCREEN:=1280x800}" "${PROXY:?}"
export DISPLAY=:0 HOME=/home/browser

# Left over after a restart of the server.
rm -f /tmp/.X0-lock /tmp/.X11-unix/X0 "$HOME"/profile/Singleton*

printf '%s' "$VNC_PASSWORD" | vncpasswd -f > /tmp/vnc-password
Xvnc :0 -geometry "$SCREEN" -depth 24 -rfbport 5900 -rfbauth /tmp/vnc-password -SecurityTypes VncAuth -AlwaysShared -localhost=0 -nolisten tcp &
while [ ! -e /tmp/.X11-unix/X0 ]; do sleep 0.1; done

# A person may close the last window: then a new one comes.
while true; do
  chromium --user-data-dir="$HOME/profile" --no-first-run --no-default-browser-check --password-store=basic \
    --window-position=0,0 --window-size="${SCREEN%x*},${SCREEN#*x}" --restore-last-session \
    --proxy-server="$PROXY" --proxy-bypass-list='<-loopback>' \
    ${START_URL:+"$START_URL"} || true
  sleep 1
done
