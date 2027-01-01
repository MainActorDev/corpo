#!/bin/sh
# Usage: sh build.sh   Needs the packages of web/ (pnpm install) and Node 24. Writes ../index.html.
set -e
here=$(cd "$(dirname "$0")" && pwd)
node "$here/../../../web/node_modules/vite/bin/vite.js" build --configLoader native --config "$here/vite.config.mjs" --logLevel warn
