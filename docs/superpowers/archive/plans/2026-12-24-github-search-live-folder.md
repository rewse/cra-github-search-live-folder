# GitHub Search Live Folder 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** GitHub の検索 URL に一致する Issue と PR を並べる Cra の Live Folder プラグインを作り、タグの push で ZIP を GitHub Release に添付する仕組みを整える。

**Architecture:** `plugin/main.js` は Cra プラグイン API v1 の 1 ファイルで、`describe`、`refresh`、`signIn`、`pageChanged` を返す。`refresh` は `cra.session.fetch` で `https://github.com/issues?q=<query>&page=N` の JSON を読む。テストは `node:vm` の新しいコンテキスト（`URL` のない素の ECMAScript 環境で、JavaScriptCore に近い）で `main.js` を読み、`cra.session.fetch` を差し替える。リリースは `rewse/textlint-rule-ja-space-around-phrase` の `bump_version.sh` / `set_version.sh` / `release.yml` を、版の書き込み先を `plugin/manifest.json` に変えて移植する。

**Tech Stack:** JavaScript（依存なし）、Node.js 24 の `node --test`、bash、`zip`、GitHub Actions、git-cliff、pre-commit（actionlint、check-jsonschema、shellcheck、zizmor）。

**Spec:** `docs/superpowers/archive/specs/2026-12-24-github-search-live-folder-design.md`

## Global Constraints

- リポジトリは public の `rewse/cra-github-search-live-folder`。ライセンス MIT（`Copyright (c) 2026 Shibata, Tatsunori`）。README、AGENTS.md、コードコメント、コミットメッセージは英語。
- npm の依存を持たない。`package.json` と `package-lock.json` を置かない。
- プラグイン ID は `rewse.github-search`、`apiVersion: 1`、`entry: "main.js"`、`sessionOrigins: ["https://github.com"]`。`sessionSetting`、`legacySource`、`legacyCommand` は置かない。
- `plugin/manifest.json` の `version` はリポジトリ上では常に `0.0.0`。
- 取得の上限は 100 件（25 件 × 4 ページ）。
- リクエストヘッダーは `Accept: application/json`、`X-Requested-With: XMLHttpRequest`、`GitHub-Verified-Fetch: true`。
- クエリに `is:open` などを足さない。足すのは `/pulls` と `type=pullrequests` の `is:pr`、`type=issues` の `is:issue` だけで、`q` に `is:pr` も `is:issue` もないときに限る。
- テストのフィクスチャに実在のリポジトリ名、ユーザー名、ID を入れない（`octo-org/widgets`、`octocat` などを使う）。
- ワークフローの `uses:` はフルのバージョンタグ（`actions/checkout@v7.0.1`、`actions/setup-node@v7.2.0`、`astral-sh/setup-uv@v10.4.2`、`gitleaks/gitleaks-action@v3.0.0`、`orhun/git-cliff-action@v4.9.1`、`rewse/actions/...@v2.3.5`）で書き、`gh actions-lock` で固定する。
- シェルスクリプト名はアンダースコア区切り（`bump_version.sh`、`set_version.sh`、`package_plugin.sh`）。

## Review Focus

- GitHub の検索 URL を Cra のダイアログに貼ると、`+` と `%3A` を含んだ形で届く。`q` が正しくデコードされ、`is:open label:"good first issue"` のような引用符付きの条件も壊れないこと。Task 2 のテストで固定する。
- 2 ページ目以降の取得に失敗したら、1 ページ目だけの不完全なフォルダーを返さず例外にすること。Task 3 のテストで固定する。
- `permalink` が `github.com` 以外（Enterprise の URL など）や想定外の形のとき、その行を捨てて残りを返すこと。Task 3 のテストで固定する。
- 結果が 0 件のクエリでは、空のフォルダーを正常に返す（例外にしない）こと。GitHub は解釈できないクエリにも 200 と空の `results` を返すので、0 件と失敗は区別できない。Task 3 のテストで固定する。
- `main.js` が `URL` や `URLSearchParams` に頼らないこと。Task 1 のハーネスがそれらのない環境で読むことで固定する。

---

### Task 1: リポジトリの土台とプラグインの骨組み

**Files:**
- Create: `LICENSE`、`.gitignore`（`.DS_Store`、`/dist`）
- Create: `plugin/manifest.json`、`plugin/main.js`、`plugin/icon.svg`
- Create: `test/harness.js`、`test/describe.test.js`

**Interfaces:**
- Produces: `test/harness.js` の `loadPlugin(fetch?: (url: string, options: object) => {status: number, url: string, body: string}) => {plugin: object, requests: Array<{url: string, options: object}>}`。`node:vm` の `runInNewContext` で `"(function () {\n" + source + "\n})()"` を評価し、コンテキストには `cra`（`Object.freeze({session: Object.freeze({fetch})})`）だけを渡す。`fetch` を省略すると呼ばれた時点で例外を投げる。
- Produces: `main.js` が返すオブジェクト `{describe, refresh, signIn, pageChanged}`。この Task では `refresh` は `throw new Error("unexpectedPage")` でよい。

- [ ] **Step 1: `git init` 済みのリポジトリに `LICENSE`（MIT）と `.gitignore` を置く**

- [ ] **Step 2: 失敗するテストを書く（`test/describe.test.js`）**

```js
test("describe returns the folder presentation", () => {
  const {plugin} = loadPlugin();
  const p = plugin.describe({});
  assert.equal(p.folderTitle, "GitHub Search");
  assert.equal(p.menuTitle, "GitHub Search");
  assert.equal(p.icon, "icon.svg");
  assert.deepEqual(p.filters, []);
  assert.equal(p.setup.key, "search");
  assert.equal(p.setup.allowQuery, true);
  assert.match(p.setup.placeholder, /^https:\/\/github\.com\/issues\?q=/);
  assert.deepEqual(Object.keys(p.statusMessages).sort(), ["network", "notSignedIn", "rateLimited", "unexpectedPage"]);
  assert.equal(p.signInSwitch.item, "Required");
});
test("manifest matches the plugin API", () => {
  const m = JSON.parse(fs.readFileSync("plugin/manifest.json", "utf8"));
  assert.deepEqual(m, {id: "rewse.github-search", name: "GitHub Search", version: "0.0.0", apiVersion: 1, entry: "main.js",
    sessionOrigins: ["https://github.com"], command: m.command});
  assert.equal(m.command.title, "New GitHub Search Live Folder");
  assert.ok(m.command.triggers.includes("github"));
});
test("the script does not rely on URL or URLSearchParams", () => {
  const source = fs.readFileSync("plugin/main.js", "utf8");
  assert.doesNotMatch(source, /\bURL(SearchParams)?\s*\(/);
});
```

- [ ] **Step 3: `node --test` を実行して失敗を確かめる**

Run: `node --test`
Expected: FAIL（`plugin/main.js` が存在しない）

- [ ] **Step 4: `test/harness.js`、`plugin/manifest.json`、`plugin/main.js` の `describe`、`plugin/icon.svg` を書く**

`describe()` の値:
- `setup`: `title: "Add a GitHub Search Live Folder"`、`message: "Search issues or pull requests on github.com, then paste the address of the results page."`、`placeholder: "https://github.com/issues?q=is%3Aopen+assignee%3A%40me"`、`defaultValue: ""`、`invalidTitle: "That isn’t a GitHub search address"`、`invalidMessage: "Paste the address of a github.com search, like https://github.com/issues?q=is%3Aopen."`
- `groups: {title: "Repositories", description: "This list is generated based on the current search results."}`
- `signInSwitch`: 内蔵 GitHub プラグインと同じ値（`title: "Single Sign-On"`、`item: "Required"`、`note: "SSO ensures all of your organizations’ results appear"`）。
- `statusMessages`: `notSignedIn: "Not signed in to GitHub"`、`rateLimited: "GitHub rate limit exceeded"`、`unexpectedPage: "Failed to update: paste a github.com search address into a new folder"`、`network: "Failed to update: GitHub can’t be reached"`。
- `command.description: "Add a folder that fills itself with the issues and pull requests a GitHub search finds."`、`triggers: ["github", "issues", "live folder", "pull requests", "search"]`。
- アイコンは 16×16 の単色 SVG（テンプレート描画されるので `fill="currentColor"` か黒一色）。GitHub のマークは使わず、虫眼鏡と Issue の丸を組み合わせた独自の絵柄にする。

- [ ] **Step 5: `node --test` を実行して通ることを確かめる**

Expected: PASS（3 件）

- [ ] **Step 6: コミット**

```bash
git add LICENSE .gitignore plugin test
git commit -m "feat: add the GitHub search live folder plugin skeleton"
```

### Task 2: 検索 URL からクエリを取り出す

**Files:**
- Modify: `plugin/main.js`
- Create: `test/query.test.js`

**Interfaces:**
- Produces: `main.js` 内の `searchQuery(address: string) => string | null`。テストから呼べるよう、返すオブジェクトに `_searchQuery: searchQuery` を含める（Cra は未知のメソッドを呼ばないので害はない）。

- [ ] **Step 1: 失敗するテストを書く**

```js
const cases = [
  ["https://github.com/issues?q=is%3Aopen+assignee%3A%40me", "is:open assignee:@me"],
  ["https://github.com/issues?q=is%3Aopen%20label%3A%22good%20first%20issue%22", 'is:open label:"good first issue"'],
  ["https://github.com/issues?page=2&q=repo%3Aocto-org%2Fwidgets", "repo:octo-org/widgets"],
  ["https://github.com/pulls?q=is%3Aopen+author%3A%40me", "is:open author:@me is:pr"],
  ["https://github.com/pulls?q=is%3Apr+is%3Aopen", "is:pr is:open"],
  ["https://github.com/search?q=repo%3Aocto-org%2Fwidgets&type=issues", "repo:octo-org/widgets is:issue"],
  ["https://github.com/search?type=pullrequests&q=org%3Aocto-org", "org:octo-org is:pr"],
  ["https://github.com/search?q=is%3Aissue+org%3Aocto-org&type=pullrequests", "is:issue org:octo-org"],
  ["https://www.github.com/issues?q=is%3Aopen", "is:open"],
];
for (const [address, query] of cases) test("searchQuery " + address, () => assert.equal(_searchQuery(address), query));
for (const address of ["https://gitlab.com/issues?q=is%3Aopen", "https://github.com/issues", "https://github.com/issues?q=+",
  "https://github.com/octo-org/widgets/issues?q=is%3Aopen", "https://github.com/search?q=widgets&type=code",
  "https://github.com/issues?q=%E0%A4%A"])
  test("searchQuery rejects " + address, () => assert.equal(_searchQuery(address), null));
```

リポジトリ内の Issue 一覧（`/<owner>/<repo>/issues?q=`）はこの版では扱わない（null）。`type` がない `/search` も null。

- [ ] **Step 2: `node --test test/query.test.js` で失敗を確かめる**

Expected: FAIL（`_searchQuery is not a function`）

- [ ] **Step 3: `searchQuery` を実装する**

ホストは `github.com` か `www.github.com`（大文字小文字を区別しない）、パスは `/issues`、`/pulls`、`/search` のいずれか。クエリ文字列を `&` で分け、`q` と `type` を `decodeURIComponent(value.replace(/\+/g, " "))` でデコードする（`URIError` は null）。`q` は前後の空白を除いて空なら null。`is:pr` / `is:issue` の有無は `/(^|\s)is:(pr|issue)(\s|$)/i` で判定する。

- [ ] **Step 4: `node --test` で通ることを確かめる**

- [ ] **Step 5: コミット** — `feat: read the query from a GitHub search address`

### Task 3: `refresh` で結果を読む

**Files:**
- Modify: `plugin/main.js`
- Create: `test/fixtures.js`、`test/refresh.test.js`

**Interfaces:**
- Consumes: `searchQuery`（Task 2）、`loadPlugin`（Task 1）。
- Produces: `test/fixtures.js` の `issue(overrides?: object) => object`、`pullRequest(overrides?: object) => object`（2026-12-24 に確認した結果要素の形。`issue` は `itemType: "issue"`、`permalink: "https://github.com/octo-org/widgets/issues/<number>"`、`state: "OPEN"` など。`pullRequest` は `isDraft`、`headSha`（40 桁の 16 進）、`taskListItemCount`、`completeTaskListItemCount` を足す）、`page(results: object[], {currentPage, totalPages}) => string`（`{"meta":{"title":"Issues"},"payload":{"issuesDashboardSurfaceContentRoute":{"results":…,"pageInfo":{currentPage,totalPages,totalCount},"error":null,"queryWarning":null}}}` の JSON 文字列）、`respond(body: string, {status = 200, url = "https://github.com/issues?q=x"}?) => {status, url, body}`。
- Produces: `refresh(input: {settings: {search: string}, filters: string[], state: object, groups: string[]}) => {items, actions, actionMessage, warning, preservedGroups, folderTitle}`。

- [ ] **Step 1: 失敗するテストを書く（`test/refresh.test.js`）**

入力は `{settings: {search: "https://github.com/issues?q=is%3Aopen"}, filters: [], state: {}, groups: []}` を基本にする。

```js
test("maps issues and pull requests to items in GitHub's order", () => {
  // page 1 of 1: issue #7 then PR #9 (draft, 2 labels, 1/3 tasks, 4 comments)
  const out = refreshWith([page([issue({number: 7}), pullRequest({number: 9, isDraft: true, commentCount: 4,
    labels: [{name: "bug", color: "d73a4a"}, {name: " "}], taskListItemCount: 3, completeTaskListItemCount: 1})], {currentPage: 1, totalPages: 1})]);
  assert.deepEqual(out.items.map(i => i.url), ["https://github.com/octo-org/widgets/issues/7", "https://github.com/octo-org/widgets/pull/9"]);
  const pr = out.items[1];
  assert.equal(pr.id, pr.url); assert.equal(pr.subtitle, "octocat"); assert.equal(pr.group, "octo-org/widgets");
  assert.equal(pr.revision, "0123456789abcdef0123456789abcdef01234567");
  assert.deepEqual(pr.details, {draft: true, commentCount: 4, labels: [{name: "bug", color: "d73a4a"}], tasks: {done: 1, total: 3}});
  assert.equal(typeof pr.createdAt, "number"); assert.equal(typeof pr.updatedAt, "number");
  assert.equal(out.items[0].revision, undefined);
  assert.equal(out.folderTitle, "is:open");
  assert.deepEqual(out.actions, []);
});
test("requests each page with the session headers and stops at totalPages", () => {
  // 2 pages: assert requests[0].url === "https://github.com/issues?q=is%3Aopen&page=1", requests[1] ends with "&page=2",
  // requests.length === 2, and requests[0].options.headers deep-equals the three headers in Global Constraints.
});
test("stops after 100 items", () => {
  // every page has 25 results and totalPages: 9 → requests.length === 4, items.length === 100.
});
test("an empty result is an empty folder", () => {
  // results: [], totalPages: 0 → items deep-equal [], one request.
});
test("drops results whose permalink is not a github.com issue or pull request", () => {
  // permalinks "https://ghe.example.com/a/b/issues/1", "https://github.com/octo-org/widgets/discussions/2", and a valid issue → only the valid one.
});
test("a duplicate across pages appears once", () => {});
test("a failure on a later page fails the refresh", () => {
  // page 1 ok with totalPages 2, page 2 status 500 → assert.throws(..., {message: "unexpectedPage"}).
});
for (const [name, response, code] of [
  ["redirect to login", respond("<html>", {url: "https://github.com/login?return_to=%2Fissues"}), "notSignedIn"],
  ["signed-out JSON", respond('{"logged_in":false}'), "notSignedIn"],
  ["401", respond("", {status: 401}), "notSignedIn"],
  ["429", respond("", {status: 429}), "rateLimited"],
  ["403 rate limit", respond("API rate limit exceeded", {status: 403}), "rateLimited"],
  ["status 0", respond("", {status: 0}), "network"],
  ["HTML page", respond("<!DOCTYPE html><html></html>"), "unexpectedPage"],
  ["JSON without the route", respond('{"payload":{}}'), "unexpectedPage"],
]) test("refresh fails with " + code + " on " + name, () => assert.throws(() => refreshWith([response]), {message: code}));
test("an unusable address fails without a request", () => {
  // settings.search "https://gitlab.com/x" → throws unexpectedPage and requests.length === 0.
});
test("SSO organisations become sign-in actions", () => {
  // body contains "protected_org_logins":["octo-org"] → actions deep-equal [{title: "Sign In to octo-org with SSO…",
  // url: "https://github.com/orgs/octo-org/sso"}], warning "Login with SSO to unlock this folder",
  // preservedGroups keeps "octo-org/widgets" from input.groups ["octo-org/widgets", "other/repo"].
  // With settings.signInRequired "false" the same body gives actions [] and warning null.
});
```

コメントだけのテストは、上の最初のテストと同じ書き方で、コメントの値を assert にする。

- [ ] **Step 2: `node --test test/refresh.test.js` で失敗を確かめる**

Expected: FAIL（`refresh` が `unexpectedPage` を投げる）

- [ ] **Step 3: `refresh` を実装する**

応答の判定は内蔵 GitHub プラグインの `read()` と同じ順序（Cra リポジトリの `resources/live-folder-plugins/github/main.js`）。`response.url` のパスが `/login`、`/session*`、`/orgs/*/sso`、`/enterprises/*/sso` なら `notSignedIn`（`/enterprises/<name>/sso` は `state.enterprise` に保存し、`Object.assign(new Error(code), {state})` で投げる）。JSON の `payload.issuesDashboardSurfaceContentRoute.results` が配列でなければ `unexpectedPage`。SSO 組織の抽出（`protected_org_logins`、`sso_organizations`、`/orgs/<org>/sso`）とアクションの組み立ても内蔵プラグインに倣う。`title` は `entities` で実体参照を戻す。

- [ ] **Step 4: `node --test` で通ることを確かめる**

- [ ] **Step 5: コミット** — `feat: fill the folder from GitHub's issue search`

### Task 4: サインインとページ遷移

**Files:**
- Modify: `plugin/main.js`
- Create: `test/session.test.js`

**Interfaces:**
- Produces: `signIn(input: {settings, state}) => {title, url, warning, emptyText, failureText, failureURL, instanceLabel}`、`pageChanged(input: {url, previousURL, settings, state}) => {state, refreshAfter, checkSignIn}`。

- [ ] **Step 1: 失敗するテストを書く**

```js
test("signIn returns to the search", () => {
  const s = plugin.signIn({settings: {search: "https://github.com/issues?q=is%3Aopen"}, state: {}});
  assert.equal(s.title, "Sign In to GitHub…");
  assert.equal(s.url, "https://github.com/login?return_to=" + encodeURIComponent("/issues?q=is%3Aopen"));
  assert.equal(s.failureURL, "https://github.com/issues?q=is%3Aopen");
  assert.equal(s.instanceLabel, "GitHub");
  assert.equal(s.emptyText, "Issues and pull requests that match this search will show up here");
});
test("signIn goes to the enterprise SSO page when one is known", () => {
  // state {enterprise: "octo-ent"} → url "https://github.com/enterprises/octo-ent/sso".
});
test("pageChanged refreshes after creating an issue or a pull request", () => {
  // url ".../octo-org/widgets/issues/12", previousURL ".../octo-org/widgets/issues/new" → refreshAfter [5, 45]
  // url ".../octo-org/widgets/pull/13", previousURL ".../octo-org/widgets/compare/main...topic" → [5, 45]
  // url ".../octo-org/widgets/issues/12", previousURL ".../octo-org/widgets/issues" → []
  // every github.com url → checkSignIn true; state passes through; an /enterprises/<e>/sso url sets state.enterprise.
});
```

- [ ] **Step 2: 失敗を確かめる** — Expected: FAIL（`plugin.signIn is not a function`）

- [ ] **Step 3: `signIn` と `pageChanged` を実装する**（`failureText: "We’re having trouble connecting to GitHub; click here to open the search."`、`warning: "Sign back in to GitHub."`）

- [ ] **Step 4: `node --test` で通ることを確かめる**

- [ ] **Step 5: コミット** — `feat: sign in and refresh after creating issues or pull requests`

### Task 5: ZIP の作成

**Files:**
- Create: `scripts/package_plugin.sh`、`test/package.test.js`

**Interfaces:**
- Produces: `scripts/package_plugin.sh` は引数なしで `dist/cra-github-search-live-folder.zip` を作り直し、その パスを標準出力に出す。中身は ZIP のルートに `icon.svg`、`main.js`、`manifest.json` の 3 つだけ（`zip -X -j`）。

- [ ] **Step 1: 失敗するテストを書く**

```js
test("the package holds exactly the plugin files at its root", () => {
  execFileSync("scripts/package_plugin.sh");
  const names = execFileSync("unzip", ["-Z1", "dist/cra-github-search-live-folder.zip"], {encoding: "utf8"}).trim().split("\n").sort();
  assert.deepEqual(names, ["icon.svg", "main.js", "manifest.json"]);
  const manifest = execFileSync("unzip", ["-p", "dist/cra-github-search-live-folder.zip", "manifest.json"], {encoding: "utf8"});
  assert.equal(JSON.parse(manifest).id, "rewse.github-search");
});
```

- [ ] **Step 2: 失敗を確かめる** — Expected: FAIL（`ENOENT`）

- [ ] **Step 3: `scripts/package_plugin.sh` を書く**（`set -euo pipefail`、リポジトリのルートへ `cd`、古い ZIP を消してから作る）

- [ ] **Step 4: `node --test` で通ることを確かめる**

- [ ] **Step 5: コミット** — `build: package the plugin as a ZIP`

### Task 6: リリースのスクリプト

**Files:**
- Create: `scripts/bump_version.sh`、`scripts/set_version.sh`、`scripts/tests/test_release_scripts.sh`、`cliff.toml`、`Makefile`

**Interfaces:**
- Produces: `scripts/set_version.sh <tag>` は `vX.Y.Z` 以外を `invalid release tag` で拒み（終了コード 1、引数の数が違えば 2）、`plugin/manifest.json` の `version` を書き換えて読み戻して確かめる。書き換えは `node -e` で JSON を読み、2 スペースのインデントと末尾の改行で書き戻す。
- Produces: `scripts/bump_version.sh {major|minor|patch} [--push]` と `make release-patch|release-minor|release-major`。

- [ ] **Step 1: `scripts/tests/test_release_scripts.sh` を書く**

`rewse/textlint-rule-ja-space-around-phrase` の同名ファイルを写し、`set_version.sh` の部分だけ変える。スクラッチのパッケージは `plugin/manifest.json`（`{"id": "scratch", "version": "0.0.0"}`）を持ち、`version_of` は `node -p 'require("./plugin/manifest.json").version'`。期待値は `0.0.0`（不正なタグの後）と `1.2.4`（正しいタグを 2 回）。`bump_version.sh` と `cliff.toml` の部分はそのまま。

- [ ] **Step 2: 実行して失敗を確かめる**

Run: `bash scripts/tests/test_release_scripts.sh`
Expected: FAIL（スクリプトがない）

- [ ] **Step 3: スクリプトと設定を置く**

`bump_version.sh` は参照リポジトリのものをそのまま。`cliff.toml` は `rewse/continuum-github` の版（Breaking Changes の節つき）で、`Full Changelog` の URL を `https://github.com/rewse/cra-github-search-live-folder/compare/...` にする。`Makefile` は `rewse/continuum-github` と同じ。

- [ ] **Step 4: 実行して `PASS` を確かめる**

- [ ] **Step 5: コミット** — `build: add tag-driven release scripts`

### Task 7: ワークフローとリポジトリ設定ファイル

**Files:**
- Create: `.github/workflows/gitleaks.yml`、`lint.yml`、`pullfrog.yml`、`release.yml`、`test.yml`、`trufflehog.yml`、`actions.lock`
- Create: `.github/dependabot.yml`、`.pre-commit-config.yaml`

**Interfaces:**
- Consumes: `scripts/set_version.sh`、`scripts/package_plugin.sh`、`scripts/tests/test_release_scripts.sh`、`node --test`。

- [ ] **Step 1: 参照リポジトリから写して書き換える**

- `gitleaks.yml`、`trufflehog.yml`、`lint.yml`: `rewse/textlint-rule-ja-space-around-phrase` と同じ内容で、cron の分を変える（gitleaks `"53 19 * * 3"`、trufflehog `"49 19 * * 0"`）。`rewse/actions` の他のリポジトリの cron と重ならないことを `rg -n "cron:" ~/git/*/.github/workflows` で確かめる。
- `test.yml`: checkout → setup-node（`node-version: '24'`、`check-latest: true`）→ `node --test` → `bash scripts/tests/test_release_scripts.sh`。npm を使わないので Safe Chain は入れない。ジョブ名 `Test`。
- `release.yml`: タグ `v*` で起動、`contents: write`。checkout（`fetch-depth: 0`）→ setup-node → `scripts/set_version.sh "$TAG_NAME"` → `node --test` → `scripts/package_plugin.sh` → `test "$(unzip -p dist/cra-github-search-live-folder.zip manifest.json | node -p 'JSON.parse(require("fs").readFileSync(0)).version')" = "${TAG_NAME#v}"` → git-cliff（`--latest --strip header`）→ `gh release create "$TAG_NAME" --title "$TAG_NAME" --notes "$RELEASE_NOTES" --verify-tag` → `gh release upload "$TAG_NAME" dist/cra-github-search-live-folder.zip --clobber`。
- `pullfrog.yml`: 参照リポジトリと同じで、Safe Chain の手順を除く（npm を使わない）。setup-uv と setup-node は pre-push フックの pre-commit とテストのために残す。
- `dependabot.yml`: `github-actions`（`rewse/*` を cooldown から除外）と `pre-commit` の 2 つ。
- `.pre-commit-config.yaml`: actionlint、check-jsonschema（`check-dependabot`、`check-github-workflows`）、shellcheck、zizmor。`rev` は `rewse/continuum-github` と `rewse/textlint-rule-ja-space-around-phrase` の新しい方。

- [ ] **Step 2: `gh actions-lock` を実行して `actions.lock` を作る**

Expected: 6 つのワークフローがすべて固定され、`gh actions-lock --no-fix` が成功する。

- [ ] **Step 3: pre-commit を実行する**

Run: `git add -A && UV_EXCLUDE_NEWER='4 days' uvx --with pre-commit-uv==4.3.0 pre-commit@4.6.2 run --all-files`
Expected: すべて Passed

- [ ] **Step 4: コミット** — `ci: add test, lint, release, and secret scan workflows`

### Task 8: README と AGENTS.md

**Files:**
- Create: `README.md`、`AGENTS.md`

- [ ] **Step 1: `README.md` を英語で書く**

内容: 何をするか（GitHub の検索に一致する Issue と PR をサイドバーに並べる）、Install（Releases の最新版の ZIP → Settings ▸ Plugins ▸ Add Plugin…）、Use（github.com で検索 → ページの URL をコピー → コマンドバーの New GitHub Search Live Folder に貼る。`/pulls` と `type=pullrequests` は PR だけ、`type=issues` は Issue だけ、`is:open` を書かなければ閉じたものも並ぶ、最大 100 件）、Update（Remove… してから Add Plugin…、フォルダーは残る）、Limitations（クエリは作成後に変えられない、github.com のみ）、Development（`node --test`、`scripts/package_plugin.sh`）。書いたら `~/.agents/skills/humanizer/SKILL.md` に沿って見直す。

- [ ] **Step 2: `AGENTS.md` を英語で書く**

内容: 構成（`plugin/` が ZIP の中身、テストは `node:vm` で JavaScriptCore に近い環境を作る）、GitHub の応答の形（spec の確認結果の要約）、Release（`rewse/textlint-rule-ja-space-around-phrase` の AGENTS.md の Release 節に倣い、版の書き込み先を `plugin/manifest.json` にする。最初のリリースだけは `bump_version.sh` が使えないので `git tag v1.0.0 && git push --no-follow-tags origin refs/tags/v1.0.0` で作る）、Validation（`node --test`、`bash scripts/tests/test_release_scripts.sh`、pre-commit）。公開リポジトリなので、他人の環境の名前や ID を書かない。

- [ ] **Step 3: pre-commit を実行して Passed を確かめる**

- [ ] **Step 4: コミット** — `docs: add README and agent notes`

### Task 9: Cra での動作確認（ユーザーと一緒に行う）

- [ ] **Step 1: `scripts/package_plugin.sh` で ZIP を作り、ユーザーに Settings ▸ Plugins ▸ Add Plugin… で入れてもらう**

- [ ] **Step 2: コマンドバーの New GitHub Search Live Folder に `https://github.com/issues?q=is%3Aopen+involves%3A%40me` を貼ってもらい、`cra tabs_list` で Issue と PR のタブがフォルダーに並ぶことを確かめる**

- [ ] **Step 3: `https://github.com/pulls?q=is%3Aopen+author%3A%40me` でも作り、PR だけが並ぶことを確かめる。確かめたら両方のフォルダーを消してもらう**

### Task 10: GitHub への公開と初回リリース（各手順の前にユーザーの承認を得る）

- [ ] **Step 1: spec と plan を `docs/superpowers/archive/` に移してコミットする**（`docs: archive the GitHub search live folder spec and plan`）
- [ ] **Step 2: `gh repo create rewse/cra-github-search-live-folder --public --source . --push` でリポジトリを作り `main` を push する**
- [ ] **Step 3: `github-config` スキルの New repository setup の 1〜4 を行う**（squash のみと auto-merge、Dependabot alerts と security updates、Pullfrog の App とシークレット `AWS_BEARER_TOKEN_BEDROCK`、`rewse/actions` の `pullfrog/configure.sh` の `public` 一覧と `pullfrog/pre-push/cra-github-search-live-folder.sh`）
- [ ] **Step 4: ルールセット `Protect main`（必須チェック `Test` と `pre-commit`）と `Protect release tags` を作る**
- [ ] **Step 5: `rewse/actions` の `pullfrog/configure.sh cra-github-search-live-folder` を実行し、Pullfrog コンソールで bot の PR のレビューを有効にしてもらう**
- [ ] **Step 6: ユーザーに `v1.0.0` のタグを push してもらい、`release.yml` が成功して Release に ZIP が付いたことを `gh release view v1.0.0 --repo rewse/cra-github-search-live-folder` で確かめる**
