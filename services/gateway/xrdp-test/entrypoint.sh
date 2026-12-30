#!/bin/sh
# xrdp in front of a VNC desktop, so that nothing has to run as root. It offers TLS, not NLA: rdp-test has NLA.
set -eu
export HOME=/tmp LANG=C.UTF-8
rm -f /tmp/.X1-lock /tmp/.X11-unix/X1
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj /CN=xrdp-test -keyout /tmp/key.pem -out /tmp/cert.pem 2>/dev/null
# VNC reads only the first 8 characters of a password.
printf '%s' "$RDP_PASSWORD" | tigervncpasswd -f > /tmp/vncpass
unset RDP_PASSWORD
cat > /tmp/xrdp.ini <<INI
[Globals]
port=3389
security_layer=tls
certificate=/tmp/cert.pem
key_file=/tmp/key.pem
ssl_protocols=TLSv1.2, TLSv1.3
autorun=desktop
max_bpp=32
use_fastpath=both
allow_channels=true
[Channels]
rdpdr=true
cliprdr=true
drdynvc=true
[Logging]
EnableConsole=true
ConsoleLevel=INFO
EnableSyslog=false
LogFile=/tmp/xrdp.log
[desktop]
name=desktop
lib=libvnc.so
ip=127.0.0.1
port=5901
username=na
password=ask
INI
Xtigervnc :1 -localhost -SecurityTypes VncAuth -PasswordFile /tmp/vncpass -geometry 1024x768 -depth 24 &
sleep 1
DISPLAY=:1 xterm -u8 -geometry 100x30 -fa Monospace -fs 14 &
exec xrdp --nodaemon --config /tmp/xrdp.ini
