#!/bin/sh
# Build the ipk and publish it for the TV's self-update: ./webos/build.sh (needs: npm i -g @webos-tools/cli)
set -e
cd "$(dirname "$0")"
V=$(node -p "require('./app/appinfo.json').version")
rm -f dist/*.ipk
ares-package --no-minify app service -o dist >/dev/null
F=md.grin.lghome_${V}_all.ipk
H=$(sha256sum dist/$F | cut -d' ' -f1)
printf '{"version":"%s","file":"%s","sha256":"%s"}\n' "$V" "$F" "$H" > dist/latest.json
cat dist/latest.json
