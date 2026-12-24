# 行の副題（Subtitle）の選択 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** フォルダーのメニューで行の副題を 7 通りから選べるようにし、既定をリポジトリ名にする。

**Architecture:** `describe()` に `optionGroups` の `subtitle` グループを足し、`refresh` が `input.settings.subtitle` を読んで `parseItem` に渡す。副題は作成者、`owner/repo`、`#N` を選択に応じてつなぐ。

**Tech Stack:** JavaScript（依存なし）、Node.js 24 の `node --test`。

**Spec:** `docs/superpowers/archive/specs/2026-12-24-subtitle-option-design.md`

## Global Constraints

- 選択肢の id と表示名と順序: `author` Author、`repository` Repository、`number` Number、`author-repository` Author + Repository、`repository-number` Repository + Number、`author-repository-number` Author + Repository + Number、`none` None。`enabledByDefault: true` は `repository` だけ。
- 区切り: 作成者の後ろは ` · `（前後に空白、U+00B7）。リポジトリと番号は区切りなし。
- `settings.subtitle` が無い、または未知の値なら `repository`。

## Review Focus

- 作成者が分からない結果（`author` が null や `displayLogin` が無い）で、作成者を含む選択肢が ` · ` だけ残したり先頭に区切りを出したりしないこと。Task 1 のテストで固定する。
- `settings.subtitle` が未知の値（古いフォルダーや手で書き換えた `sidebar.json`）でも refresh が失敗しないこと。Task 1 のテストで固定する。

---

### Task 1: Subtitle の選択

**Files:**
- Modify: `plugin/main.js`、`README.md`
- Modify: `tests/describe.test.js`、`tests/refresh.test.js`

**Interfaces:**
- Consumes: `refreshWith(responses, input)`、`issue(overrides)`、`pullRequest(overrides)`（`tests/refresh.test.js`、`tests/fixtures.js`）。
- Produces: `describe().optionGroups` の `subtitle` グループ。

- [ ] **Step 1: 失敗するテストを書く**

`tests/describe.test.js`:

```js
test("describe offers the subtitle choices with Repository by default", () => {
  const groups = JSON.parse(JSON.stringify(loadPlugin().plugin.describe({}).optionGroups));
  assert.deepEqual(groups, [{id: "subtitle", title: "Subtitle", choices: [
    {id: "author", title: "Author"},
    {id: "repository", title: "Repository", enabledByDefault: true},
    {id: "number", title: "Number"},
    {id: "author-repository", title: "Author + Repository"},
    {id: "repository-number", title: "Repository + Number"},
    {id: "author-repository-number", title: "Author + Repository + Number"},
    {id: "none", title: "None"},
  ]}]);
});
```

`tests/refresh.test.js`（`issue({number: 123})` と作成者なしの `issue({number: 124, author: null})` の 2 件で、各選択肢の `subtitle` を比べる）:

```js
for (const [choice, known, unknown] of [
  ["author", "octocat", null],
  ["repository", "octo-org/widgets", "octo-org/widgets"],
  ["number", "#123", "#124"],
  ["author-repository", "octocat · octo-org/widgets", "octo-org/widgets"],
  ["repository-number", "octo-org/widgets#123", "octo-org/widgets#124"],
  ["author-repository-number", "octocat · octo-org/widgets#123", "octo-org/widgets#124"],
  ["none", null, null],
  [undefined, "octo-org/widgets", "octo-org/widgets"],
  ["bogus", "octo-org/widgets", "octo-org/widgets"],
]) {
  test("subtitle " + choice, () => {
    const {out} = refreshWith([respond(page([issue({number: 123}), issue({number: 124, author: null})]))],
        {settings: {search: SEARCH, ...(choice === undefined ? {} : {subtitle: choice})}});
    assert.deepEqual(out.items.map((i) => i.subtitle), [known, unknown]);
  });
}
```

既存の「maps issues and pull requests…」テストの `assert.equal(pr.subtitle, "octocat")` は、既定が変わるので `"octo-org/widgets"` にする。

- [ ] **Step 2: `node --test` で失敗を確かめる**

Expected: FAIL（`optionGroups` が undefined、副題が作成者のまま）

- [ ] **Step 3: 実装する**

`presentation.optionGroups` を足し、`refresh` で `input.settings?.subtitle` を正規化して `parseItem(result, subtitle)` に渡す。副題の組み立ては「作成者」「リポジトリ（と番号）」の 2 つの部分を作り、空でないものを ` · ` でつなぐ。

- [ ] **Step 4: `node --test` で通ることを確かめる**

- [ ] **Step 5: README を更新する**

「Make a folder」節の「Its rows are grouped by repository…」の後に、行の副題は既定でリポジトリ名で、フォルダーのメニューの **Subtitle** で作成者、番号、それらの組み合わせ、None に切り替えられる、と書く。

- [ ] **Step 6: pre-commit を実行してコミットする** — `feat: choose each folder's row subtitle`
