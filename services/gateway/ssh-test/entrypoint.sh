#!/bin/sh
set -eu
id "$SSH_USERNAME" >/dev/null 2>&1 || useradd --create-home --shell /bin/bash "$SSH_USERNAME"
printf '%s:%s\n' "$SSH_USERNAME" "$SSH_PASSWORD" | chpasswd
unset SSH_PASSWORD
exec /usr/sbin/sshd -D -e -o PermitRootLogin=no -o PrintLastLog=no
