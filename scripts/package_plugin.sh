#!/bin/bash
# Packs the plugin into the ZIP that Cra's Settings > Plugins > Add Plugin...
# installs, with the files at the archive root, and prints the archive's path.
#
# Usage: scripts/package_plugin.sh

set -euo pipefail

readonly FILES=(plugin/icon.svg plugin/main.js plugin/manifest.json)

cd "$(dirname "$0")/.."
readonly archive="$PWD/dist/cra-github-search-live-folder.zip"

mkdir -p dist
rm -f "$archive"
# -X drops extra file attributes and -j the plugin/ prefix.
zip --quiet -X -j "$archive" "${FILES[@]}"
echo "$archive"
