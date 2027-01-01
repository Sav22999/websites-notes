#!/bin/bash
# Makes www.notefox.eu answer from this machine, with a certificate which only this machine trusts: the app which is tried is the one given to
# people, without a setting for the tests. update-server.sh <folder with update.json and the packages>
set -euo pipefail
[ -n "${CI:-}" ] || { echo "only on a CI machine: it changes the certificates and the names of this computer" >&2; exit 1; }
folder=$(cd "$1" && pwd)
here=$(cd "$(dirname "$0")" && pwd)
cd "$folder"
echo good > mode
: > requests.txt
export MSYS_NO_PATHCONV=1
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -keyout ca.key -out ca.crt -subj "/CN=Notefox trial" \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" 2> /dev/null
openssl req -newkey rsa:2048 -nodes -keyout server.key -out server.csr -subj "/CN=www.notefox.eu" 2> /dev/null
printf 'subjectAltName=DNS:www.notefox.eu\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n' > extensions
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 30 -extfile extensions -out server.crt 2> /dev/null
case "$(uname -s)" in
  Linux)
    sudo cp ca.crt /usr/local/share/ca-certificates/notefox-trial.crt
    sudo update-ca-certificates > /dev/null
    hosts=/etc/hosts; admin="sudo -E" ;;
  Darwin)
    sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain ca.crt
    hosts=/etc/hosts; admin="sudo -E" ;;
  *)
    certutil -addstore -f Root ca.crt > /dev/null
    hosts=/c/Windows/System32/drivers/etc/hosts; admin="" ;;
esac
printf '\n127.0.0.1 www.notefox.eu\n' | $admin tee -a "$hosts" > /dev/null
script="$here/update-server.mjs"
if [ "$(uname -s)" != Linux ] && [ "$(uname -s)" != Darwin ]; then script=$(cygpath -w "$script"); folder=$(cygpath -w "$folder"); fi
$admin "$(command -v node)" "$script" "$folder" > server.txt 2>&1 &
# curl of Windows also wants to know if the certificate was revoked, and nobody can answer for this one
check="curl -fsS --cacert ca.crt"
[ -n "$admin" ] || check="$check --ssl-no-revoke"
for _ in $(seq 30); do
  if $check https://www.notefox.eu/apps/update.json > /dev/null 2>&1; then cat server.txt; exit 0; fi
  sleep 1
done
echo "error: the server does not answer" >&2
$check https://www.notefox.eu/apps/update.json >&2 || true
cat server.txt >&2
exit 1
