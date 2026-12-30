#!/bin/sh
set -eu
# The share C$, as a Windows gives it to an administrator. smbd needs root; the desktop does not.
printf '[global]\nserver min protocol = SMB2\nload printers = no\ndisable spoolss = yes\n[C$]\npath = /srv/c\nread only = no\n' > /etc/samba/smb.conf
printf '%s\n%s\n' "$RDP_PASSWORD" "$RDP_PASSWORD" | smbpasswd -s -a "$RDP_USERNAME" >/dev/null
smbd -D
export RDP_USERNAME RDP_PASSWORD
exec setpriv --reuid=demo --regid=demo --init-groups env HOME=/home/demo sh /desktop.sh
