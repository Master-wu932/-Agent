#!/bin/sh
set -eu
cd "$(dirname "$0")"

rm -rf dist
mkdir -p dist
cp -R src data run.sh package.json dist/
chmod 755 dist/run.sh