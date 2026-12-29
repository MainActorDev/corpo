#!/bin/sh
# Usage: MODULES=<a node_modules folder with vue, vite, tailwindcss 4, reka-ui> BUILD=<scratch folder> sh build.sh
set -e
here=$(cd "$(dirname "$0")" && pwd)
: "${MODULES:?set MODULES}" "${BUILD:?set BUILD}"
mkdir -p "$BUILD"
ln -sfn "$MODULES" "$BUILD/node_modules"
rsync -a --delete "$here/" "$BUILD/src/"
for v in a b; do
  (cd "$BUILD" && VARIANT=$v node node_modules/vite/bin/vite.js build --configLoader native --config src/vite.config.mjs --logLevel warn)
done
mkdir -p "$here/../a-channel" "$here/../b-workbench"
cp "$BUILD/out/a/index.html" "$here/../a-channel/index.html"
cp "$BUILD/out/b/index.html" "$here/../b-workbench/index.html"
