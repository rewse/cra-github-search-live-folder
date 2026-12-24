#!/bin/bash
# Tests scripts/set_version.sh and scripts/bump_version.sh without touching a
# real remote: pushes go to local bare repositories.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$(mktemp -d /tmp/release-scripts.XXXXXX)"
trap 'rm -rf "$WORK"' EXIT
FAILURES=0

fail() {
  echo "FAIL: $*" >&2
  FAILURES=$((FAILURES + 1))
}

# expect <exit code> <stderr substring or empty> -- <command...>
expect() {
  local want_code="$1" want_err="$2"
  shift 3
  local err code
  err="$("$@" 2>&1 >/dev/null)"
  code=$?
  if [[ "$code" -ne "$want_code" ]]; then
    fail "$* exited $code, want $want_code ($err)"
  elif [[ -n "$want_err" && "$err" != *"$want_err"* ]]; then
    fail "$* stderr '$err' lacks '$want_err'"
  fi
}

# version_of <dir>: the version in plugin/manifest.json.
version_of() {
  (cd "$1" && node -p 'require("./plugin/manifest.json").version')
}

# set_version.sh runs in a scratch package at the placeholder version.
PKG="$WORK/pkg"
mkdir -p "$PKG/scripts" "$PKG/plugin"
cp "$ROOT/scripts/set_version.sh" "$PKG/scripts/"
cat >"$PKG/plugin/manifest.json" <<'JSON'
{
  "id": "scratch",
  "version": "0.0.0",
  "sessionOrigins": ["https://example.com"]
}
JSON
SET="$PKG/scripts/set_version.sh"
expect 2 "Usage" -- "$SET"
expect 2 "Usage" -- "$SET" v1.2.4 extra
for bad in 1.2.4 v1.2 v1.2.4-rc1 v1.2.010 v01.2.4; do
  expect 1 "invalid release tag" -- "$SET" "$bad"
done
[[ "$(version_of "$PKG")" == "0.0.0" ]] \
  || fail "set_version.sh changed the version for an invalid tag"
expect 0 "" -- "$SET" v1.2.4
expect 0 "" -- "$SET" v1.2.4
[[ "$(version_of "$PKG")" == "1.2.4" ]] \
  || fail "set_version.sh did not set 1.2.4 ($(version_of "$PKG"))"
# Only the version changes: the other keys keep their values and order.
[[ "$(node -p 'Object.keys(require(process.argv[1])).join(",")' "$PKG/plugin/manifest.json")" == "id,version,sessionOrigins" ]] \
  || fail "set_version.sh reordered plugin/manifest.json"
[[ "$(tail -c 1 "$PKG/plugin/manifest.json" | od -An -c | tr -d ' ')" == '\n' ]] \
  || fail "set_version.sh dropped the final newline of plugin/manifest.json"

# release.yml runs the plugin tests after set_version.sh, so they must pass on
# a manifest that carries a release version.
RELEASED="$WORK/released"
mkdir -p "$RELEASED"
cp -R "$ROOT/plugin" "$ROOT/scripts" "$ROOT/tests" "$RELEASED/"
"$RELEASED/scripts/set_version.sh" v1.2.4 >/dev/null \
  || fail "set_version.sh failed on the real manifest"
(cd "$RELEASED" && node --test >/dev/null 2>&1) \
  || fail "node --test fails after set_version.sh v1.2.4"
rm -rf "$RELEASED/dist"

# bump_version.sh runs in scratch clones whose origin is a local bare
# repository.
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com
export GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1

# make_clone <name>: a clone pushed to its own bare origin, with no tags.
make_clone() {
  local repo="$WORK/$1"
  git init --quiet --bare --initial-branch=main "$repo.git"
  git init --quiet --initial-branch=main "$repo"
  mkdir -p "$repo/scripts"
  cp "$ROOT/scripts/bump_version.sh" "$repo/scripts/"
  echo '{"version": "0.0.0"}' >"$repo/package.json"
  git -C "$repo" add .
  git -C "$repo" commit --quiet -m "chore: initial"
  git -C "$repo" remote add origin "$repo.git"
  git -C "$repo" push --quiet origin main
}

make_clone untagged
expect 1 "No release tag found" -- "$WORK/untagged/scripts/bump_version.sh" patch
[[ -z "$(git -C "$WORK/untagged" tag --list)" ]] \
  || fail "bump_version.sh tagged a repository without a release tag"

make_clone repo
REPO="$WORK/repo"
git -C "$REPO" tag v0.1.0
git -C "$REPO" push --quiet origin v0.1.0
# Leave HEAD unreleased, as after work merged since the last release.
git -C "$REPO" commit --quiet --allow-empty -m "feat: work"
git -C "$REPO" push --quiet origin main
BUMP="$REPO/scripts/bump_version.sh"
HEAD_COMMIT="$(git -C "$REPO" rev-parse HEAD)"

expect 2 "Usage" -- "$BUMP" huge
expect 2 "Usage" -- "$BUMP" patch --force

expect 0 "" -- "$BUMP" minor
[[ "$(git -C "$REPO" rev-parse "v0.2.0^{commit}")" == "$HEAD_COMMIT" ]] \
  || fail "bump_version.sh minor did not tag HEAD as v0.2.0"
[[ "$(git -C "$REPO" rev-list --count HEAD)" == 2 ]] \
  || fail "bump_version.sh minor created a commit"
[[ -z "$(git -C "$REPO" status --porcelain)" ]] \
  || fail "bump_version.sh minor changed the working tree"
[[ -z "$(git -C "$REPO" ls-remote --tags origin refs/tags/v0.2.0)" ]] \
  || fail "bump_version.sh minor pushed without --push"
git -C "$REPO" tag -d v0.2.0 >/dev/null

# A release tag only on origin still sets the next version, and a
# zero-padded tag does not, which bash would read as octal (v0.3.9).
git -C "$REPO" push --quiet origin HEAD~1:refs/tags/v0.3.0 \
  HEAD~1:refs/tags/v0.3.010
expect 0 "" -- "$BUMP" patch
git -C "$REPO" rev-parse --quiet --verify refs/tags/v0.3.1 >/dev/null \
  || fail "bump_version.sh patch ignored the tag v0.3.0 on origin"
[[ -z "$(git -C "$REPO" tag --list v0.3.9 v0.3.11)" ]] \
  || fail "bump_version.sh patch counted the zero-padded tag v0.3.010"
git -C "$REPO" tag -d v0.3.1 >/dev/null

# Other tags do not count either, and --push sends only the new tag, even
# with push.followTags and another annotated tag.
git -C "$REPO" push --quiet origin HEAD~1:refs/tags/v9.9.9-rc1 \
  HEAD~1:refs/tags/8.0.0 HEAD~1:refs/tags/v01.0.0
git -C "$REPO" tag local-only
git -C "$REPO" tag --annotate --message draft draft
git -C "$REPO" config push.followTags true
expect 0 "" -- "$BUMP" major --push
[[ "$(git -C "$REPO.git" rev-parse "v1.0.0^{commit}")" == "$HEAD_COMMIT" ]] \
  || fail "bump_version.sh major --push did not push v1.0.0"
[[ "$(git -C "$REPO.git" rev-parse main)" == "$HEAD_COMMIT" ]] \
  || fail "bump_version.sh major --push moved main on origin"
[[ -z "$(git -C "$REPO" ls-remote --tags origin refs/tags/local-only refs/tags/draft)" ]] \
  || fail "bump_version.sh major --push pushed another tag"

# HEAD is released now, so another tag on it is refused.
expect 1 "HEAD is already released as v1.0.0" -- "$BUMP" patch
git -C "$REPO" rev-parse --quiet --verify refs/tags/v1.0.1 >/dev/null \
  && fail "bump_version.sh tagged a released HEAD"
git -C "$REPO" commit --quiet --allow-empty -m "feat: more work"
git -C "$REPO" push --quiet origin main

# An annotated release tag on origin marks HEAD as released too.
git -C "$REPO" tag --annotate --message v1.0.5 v1.0.5
git -C "$REPO" push --quiet origin v1.0.5
git -C "$REPO" tag -d v1.0.5 >/dev/null
expect 1 "HEAD is already released as v1.0.5" -- "$BUMP" patch
git -C "$REPO" commit --quiet --allow-empty -m "feat: even more work"
git -C "$REPO" push --quiet origin main

git -C "$REPO" tag v1.0.6
expect 1 "Tag v1.0.6 already exists locally" -- "$BUMP" patch
git -C "$REPO" tag -d v1.0.6 >/dev/null

git -C "$REPO" commit --quiet --allow-empty -m "chore: unpushed"
expect 1 "not in sync" -- "$BUMP" patch
git -C "$REPO" reset --quiet --keep HEAD~1

: >"$REPO/untracked"
expect 1 "uncommitted or untracked" -- "$BUMP" patch
rm "$REPO/untracked"

git -C "$REPO" switch --quiet -c feature
expect 1 "Releases must be made from main" -- "$BUMP" patch
git -C "$REPO" switch --quiet main

git -C "$REPO" rev-parse --quiet --verify refs/tags/v1.0.6 >/dev/null \
  && fail "a refused bump_version.sh run left the tag v1.0.6"

# git-cliff must treat the same tags as releases as the scripts do.
CLIFF_PATTERN="$(sed -n "s/^tag_pattern = '\(.*\)'\$/\1/p" "$ROOT/cliff.toml")"
[[ -n "$CLIFF_PATTERN" ]] || fail "cliff.toml has no single-quoted tag_pattern"
for good in v0.0.1 v1.2.3 v10.20.30; do
  [[ "$good" =~ $CLIFF_PATTERN ]] || fail "cliff.toml tag_pattern rejects $good"
done
for bad in v1.2.010 v01.2.3 v1.2.3-rc1 1.2.3 xv1.2.3 v1.2; do
  [[ "$bad" =~ $CLIFF_PATTERN ]] && fail "cliff.toml tag_pattern accepts $bad"
done

if [[ "$FAILURES" -gt 0 ]]; then
  echo "$FAILURES failure(s)" >&2
  exit 1
fi
echo "PASS"
