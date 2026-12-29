#!/bin/sh
# Usage: MODULES=<node_modules with vue, vue-router, vite, tailwindcss 4, reka-ui> BUILD=<scratch folder> sh build.sh
set -e
here=$(cd "$(dirname "$0")" && pwd)
: "${MODULES:?set MODULES}" "${BUILD:?set BUILD}"
mkdir -p "$BUILD"
ln -sfn "$MODULES" "$BUILD/node_modules"
rsync -a --delete "$here/" "$BUILD/src/"
(cd "$BUILD" && node node_modules/vite/bin/vite.js build --configLoader native --config src/vite.config.mjs --logLevel error)
cp "$BUILD/out/index.html" "$here/../index.html"
