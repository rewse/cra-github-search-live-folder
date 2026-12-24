#!/bin/bash
# Writes a release tag's version into plugin/manifest.json, so the packaged
# plugin carries it.
#
# Usage: scripts/set_version.sh <tag>
#
# The repository keeps the version at a placeholder, and release.yml runs
# this before packaging. The tag must be vX.Y.Z.

set -euo pipefail

readonly MANIFEST="plugin/manifest.json"
readonly TAG_PATTERN='^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'

if [[ $# -ne 1 ]]; then
  echo "Usage: $0 <tag>" >&2
  exit 2
fi
readonly tag="$1"
if ! [[ "$tag" =~ $TAG_PATTERN ]]; then
  echo "error: invalid release tag '$tag'" >&2
  exit 1
fi
readonly version="${tag#v}"

cd "$(dirname "$0")/.."

# Assigning to an existing key keeps the key order.
node -e '
const fs = require("fs");
const [file, version] = process.argv.slice(1);
const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
manifest.version = version;
fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
' "$MANIFEST" "$version"

written="$(node -p 'require(process.argv[1]).version' "$PWD/$MANIFEST")"
if [[ "$written" != "$version" ]]; then
  echo "error: $MANIFEST has version '$written', want '$version'" >&2
  exit 1
fi
echo "Set $MANIFEST to $version"
