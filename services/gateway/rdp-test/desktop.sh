#!/bin/sh
set -eu
rm -f /tmp/.X1-lock
Xvfb :1 -screen 0 1024x768x24 &
sleep 1
export DISPLAY=:1
# Types back what is typed, so a test can see that keys arrive.
LANG=C.UTF-8 xterm -u8 -geometry 100x30 -fa Monospace -fs 14 &
sleep 1
HASH=$(winpr-hash3 -u "$RDP_USERNAME" -p "$RDP_PASSWORD")
unset RDP_PASSWORD
echo "$RDP_USERNAME:::$HASH:::" > /tmp/sam
exec freerdp-shadow-cli3 /port:3389 /sec:nla /sam-file:/tmp/sam +auth +may-interact +may-view
