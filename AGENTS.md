# AGENTS.md

## Product

A Cra live folder plugin (API v1) that lists the issues and pull requests of a GitHub search. Cra's plugin API is documented in `docs/live-folder-plugins.md` of [VictorKildahl/cra](https://github.com/VictorKildahl/cra); its bundled GitHub plugin, `resources/live-folder-plugins/github/main.js`, is the model for the session handling here.

## Layout

- `plugin/` is exactly what the ZIP holds: `manifest.json`, `main.js` and `icon.svg`. `scripts/package_plugin.sh` packs them at the archive root into `dist/cra-github-search-live-folder.zip`.
- `plugin/main.js` is the body of a function that Cra's sandboxed JavaScriptCore host runs; it ends with `return {describe, refresh, signIn, pageChanged, ...}`. The host has no `URL`, `URLSearchParams`, DOM, timers or modules, every method is synchronous, and `cra.session.fetch` (GET only) is the only I/O.
- The folder's one setting, `settings.search`, is the github.com address the user pasted. Cra's dialog accepts only URLs, so a bare query can't be entered. `searchQuery()` reads `q` from `/issues`, `/issues/search` (the address GitHub shows for `/issues?q=`), `/pulls`, `/<owner>/<repo>/issues`, `/<owner>/<repo>/pulls` and `/search?type=issues|pullrequests`. It appends `repo:<owner>/<repo>` for a repository's page when the query has no `repo:`, and `is:pr` or `is:issue` when the page implies one and the query has neither. GitHub's `title` field is plain text (`titleHtml` is the escaped copy), so titles are only whitespace-normalized.

## GitHub's answer

`refresh` reads `https://github.com/issues?q=<query>&page=N` with `Accept: application/json`, `X-Requested-With: XMLHttpRequest` and `GitHub-Verified-Fetch: true`. The answer's `payload.issuesDashboardSurfaceContentRoute` has `results` (issues and pull requests mixed, 25 per page, each with `itemType`, `number`, `title`, `permalink`, `repoNameWithOwner`, `author.displayLogin`, `state`, `createdAt`, `updatedAt`, `labels`, `commentCount`, and for pull requests `isDraft`, `headSha` and task counts) and `pageInfo.totalPages`. An unparseable query or an unknown repository still answers 200 with empty `results`, so an empty folder is a valid result. A failure on any page fails the whole refresh, so Cra keeps the folder as it was.

## Tests

`node --test` runs `tests/*.test.js`. `tests/harness.js` loads `plugin/main.js` in a `node:vm` context that, like JavaScriptCore, has no `URL`, and replaces `cra.session.fetch`. `tests/fixtures.js` builds made-up answers in GitHub's shape. Objects from the vm context fail `deepEqual` against test-realm objects; compare a spread or a JSON copy. Fixtures use example names (`octo-org/widgets`, `octocat`), never real accounts, repositories or IDs.

## Release

Run `make release-patch` (or `release-minor` / `release-major`), which runs `scripts/bump_version.sh --push`: it requires a clean `main` in sync with origin, computes the next version from the latest `vX.Y.Z` tag on origin (a tag with leading zeros does not count), refuses a `HEAD` that origin already released, tags `HEAD`, and pushes only the tag. Run it only when asked. No release commit exists: `version` in `plugin/manifest.json` stays at the placeholder `0.0.0`. The tag starts `.github/workflows/release.yml`, which writes the tag's version with `scripts/set_version.sh` (rejecting a tag other than `vX.Y.Z`), runs the tests, packages the ZIP, checks the packaged version against the tag, and creates the GitHub Release with git-cliff notes and the ZIP attached. `scripts/tests/test_release_scripts.sh` tests both scripts and runs in `test.yml`. Do not rename `release.yml`. Only the repository admin role can create, update or delete `v*` tags.

The first release has no earlier tag for `bump_version.sh` to count from; create it with `git tag v1.0.0 && git push --no-follow-tags origin refs/tags/v1.0.0`.

## Validation

Before pushing, run `node --test`, `bash scripts/tests/test_release_scripts.sh` and `UV_EXCLUDE_NEWER='4 days' uvx --with pre-commit-uv==4.3.0 pre-commit@4.6.2 run --all-files`. Stage new files first, because `--all-files` skips untracked files. After changing a workflow's `uses:`, run `gh actions-lock` and commit `.github/workflows/actions.lock`.
