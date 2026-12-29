#!/bin/sh
set -eu
id "$SSH_USERNAME" >/dev/null 2>&1 || useradd --create-home --shell /bin/bash "$SSH_USERNAME"
printf '%s:%s\n' "$SSH_USERNAME" "$SSH_PASSWORD" | chpasswd
unset SSH_PASSWORD

cd /etc/ssh
[ -e old_rsa ] || ssh-keygen -q -t rsa -b 1024 -N '' -f old_rsa
[ -e old_dsa ] || ssh-keygen -q -t dsa -N '' -f old_dsa

serve() { /usr/sbin/sshd -D -e -f /dev/null -o UsePAM=yes -o PidFile=none -p "$@" & }

# 2201: an old switch. Everything it has is old.
serve 2201 -h /etc/ssh/old_rsa -o HostKeyAlgorithms=ssh-rsa -o KexAlgorithms=diffie-hellman-group1-sha1 -o Ciphers=3des-cbc -o MACs=hmac-sha1
# 2202: only a DSA host key.
serve 2202 -h /etc/ssh/old_dsa -o HostKeyAlgorithms=ssh-dss
# 2203: only the newest key exchange, which ssh2 does not have.
serve 2203 -h /etc/ssh/ssh_host_ed25519_key -o KexAlgorithms=sntrup761x25519-sha512@openssh.com
# 2204: only a MAC that ssh2 does not have.
serve 2204 -h /etc/ssh/ssh_host_ed25519_key -o Ciphers=aes128-ctr -o MACs=umac-64@openssh.com
wait
