# GitHub Search Live Folder 設計

## 目的

Cra 内蔵の GitHub Live Folder は「Created by Me」「Review Requests」「Team Review Requests」の 3 つの固定条件で PR だけを並べる。Arc も同じ 3 条件で、自由な検索クエリも Issue も扱えなかった。既存のサードパーティー製プラグイン（barad1tos/cra-github-issues-live-folder）も `user:@me` の Issue という固定条件である。自分で書いた GitHub の検索クエリに一致する Issue と PR を Cra のサイドバーに並べるフォルダーを、インストール可能なプラグインとして作る。

## ゴール

- フォルダー作成時に GitHub で検索したページの URL を入力すると、その検索に一致する Issue と PR がフォルダーに並ぶ。
- 内蔵 GitHub プラグインと同じく、Space のプロファイルの GitHub ログインで読む。トークンも API キーも使わない。
- Cra 本体には手を入れず、Settings ▸ Plugins ▸ Add Plugin… で入れられる ZIP として配布する。

## 非ゴール

- 作成後にクエリを編集する機能。プラグイン API の setup は作成時の 1 欄だけなので、条件を変えるときはフォルダーを作り直す。
- Cra 本体（crabrowser/cra）への機能追加や上流への PR。
- GitHub Enterprise Server（github.com 以外）。
- PR のホバーカードのチェック表示（`checks()`）。

## アンチゴール

- 取得失敗を空のフォルダーとして返すこと。失敗は例外にして、既存のタブを残す。
- クエリにない条件をプラグインが勝手に足すこと（たとえば `is:open` の自動付与）。

## 制約

- プラグイン API v1（Cra の `docs/live-folder-plugins.md`）。JavaScriptCore のサンドボックスで動き、外部とは `cra.session.fetch`（GET のみ、1 回の呼び出しで 30 秒・200 リクエストまで）でしか通信できない。
- setup はサーバーアドレス欄 1 つで、`allowQuery: true` ならクエリ付き URL を受け付ける。素のクエリ文字列は URL ではないので、そのままでは通らない（後述）。
- `sessionOrigins` は `https://github.com` に固定する。

## GitHub の応答（2026-12-24 に Cra のサインイン済みセッションで確認）

内蔵プラグインと同じヘッダー（`Accept: application/json`、`X-Requested-With: XMLHttpRequest`、`GitHub-Verified-Fetch: true`）で `https://github.com/issues?q=<query>` を GET すると JSON が返る。

- `payload.issuesDashboardSurfaceContentRoute.results` に Issue と PR が混ざって入る。各要素は `itemType`（`issue` / `pull_request`）、`number`、`title`、`permalink`（`/issues/N` または `/pull/N`）、`repoNameWithOwner`、`author.displayLogin`、`state`（`OPEN` / `CLOSED` / `MERGED`）、`createdAt`、`updatedAt`、`labels[{name, color}]`、`commentCount` を持つ。PR はさらに `isDraft`、`headSha`、`taskListItemCount`、`completeTaskListItemCount` を持つ。
- 1 ページ 25 件。`&page=N` で次のページを取れ、`pageInfo` は `{currentPage, totalPages, totalCount}`。
- `is:open` などの状態指定がないクエリは閉じた Issue やマージ済み PR も返す（`repo:crabrowser/cra` だけで 2,397 件）。
- `sort:` などの修飾子はクエリ内でそのまま効く。
- 解釈できないクエリや存在しないリポジトリでも 200 と空の `results`、`error: null` が返る。

未確認: サインアウト時と SSO 待ちの組織があるときの応答。内蔵プラグインの判定（`/login` へのリダイレクト、`"logged_in":false`、`/orgs/<org>/sso`）をそのまま使う。

## アプローチ

1. **独立したプラグインを別リポジトリで作る（採用）。** Cra に手を入れずに今すぐ使え、上流の判断を待たない。作成後にクエリを変えられないのは API の制約として受け入れる。
2. Cra の内蔵 GitHub プラグインを拡張して上流に PR を出す。Arc になかった機能なので CONTRIBUTING.md により Discussions の Ideas で賛同を集めるところから始まり、採用も時期も読めない。
3. Cra 本体の setup を拡張して作成後の編集や自由入力欄を足す。2 と同じ理由に加え、変更範囲が Swift 側に広がる。

ユーザーは 1 を選んだ。

## 設計

### 入力

フォルダー作成ダイアログ（`describe().setup`、`allowQuery: true`）の 1 欄に GitHub の検索 URL を入れる。

- 受け付ける URL: `https://github.com/issues?q=...`、`https://github.com/pulls?q=...`、`https://github.com/search?q=...&type=issues`（または `pullrequests`）。プラグインは `q` を取り出す。`/pulls` と `type=pullrequests` は PR だけ、`type=issues` は Issue だけを表すページなので、`q` に `is:pr` も `is:issue` もなければそれぞれ `is:pr` / `is:issue` を足し、URL の意味を保つ。`/issues` の `q` はそのまま使う。
- 実行環境は素の JavaScriptCore で `URL` も `URLSearchParams` もないので、`q` は正規表現と `decodeURIComponent`（`+` は空白）で取り出す。
素のクエリ（`is:open assignee:@me`）は入力できない。Cra の `LiveFolderPluginConfiguration.normalizedAddress` は `://` のない入力に `https://` を付けて URL として解釈するので、`is:open` はホスト `is`・不正なポートとなり、空白を含む入力も URL にならず、どちらもプラグインに届く前にダイアログで弾かれる。そのためダイアログの説明文とプレースホルダーで、GitHub で検索したページの URL を貼るよう案内する。

Cra のダイアログを通った値でも、ホストが github.com でない、または `q` が空なら、`refresh` は `unexpectedPage` で失敗し、`statusMessages` で「GitHub の検索 URL を入れてフォルダーを作り直す」よう伝える。

### 取得

- `https://github.com/issues?q=<query>&page=N` を `page=1` から順に読み、100 件（4 ページ）または `totalPages` に達したら止める。上限はプラグイン側の固定値とする（実装者の判断で定数にする）。
- クエリはそのまま渡す。`is:issue` も `is:pr` もなければ両方が並び、`is:open` がなければ閉じたものも並ぶ。
- JSON でない応答、`payload.issuesDashboardSurfaceContentRoute` がない応答は `unexpectedPage`、サインイン・レート制限・ネットワークの判定は内蔵プラグインの `read()` と同じ規則で例外にする。

### 表示

- フォルダー名の初期値は「GitHub Search」。スナップショットの `folderTitle` にクエリを返し、ユーザーが名前を変えていなければクエリがフォルダー名になる。
- 各行: タイトル、作者のログインを subtitle、`repoNameWithOwner` を group（リポジトリごとの除外サブメニューに使う）。`details` には draft、コメント数、ラベル、タスク数を入れる。PR は `headSha` を `revision` に入れる。
- 並び順は GitHub が返した順（クエリの `sort:` に従う）。
- アイコンは GitHub のマークに検索の印を重ねた SVG。
- `pageChanged`: github.com のページに移ったら `checkSignIn: true`。Issue や PR を作成した直後（`/issues/new` や `/compare` からの遷移）は 5 秒後と 45 秒後に再取得する。

### サインイン

`signIn()` は `https://github.com/login?return_to=<検索 URL>` を返す。SSO は内蔵プラグインと同じく `signInSwitch` と SSO 組織のアクションで扱う。

### 配布とテスト

- リポジトリ: `~/git/cra-github-search-live-folder`、GitHub では public の `rewse/cra-github-search-live-folder`。ライセンスは他の `rewse/*` と同じ MIT。README と AGENTS.md は英語。
- `plugin/` に `manifest.json`、`main.js`、`icon.svg` を置き、`scripts/package_plugin.sh` が `plugin/` の 3 ファイルだけを `dist/cra-github-search-live-folder.zip` に詰める。
- 言語は内蔵プラグインと同じ素の JavaScript（ビルドなし）。npm の依存は持たない（`package.json` も `package-lock.json` も置かない）。
- テストは Node.js 24 の組み込みテストランナー（`node --test`）で `main.js` を `new Function("cra", source)` として読み、`cra.session.fetch` を差し替えて、ページ送り、Issue と PR の混在、状態の解釈、URL からの `q` 抽出、各エラー判定を確かめる。応答のフィクスチャは上で確認した形を元に作り、実データは入れない。`package_plugin.sh` の ZIP の中身もテストする。
- 最後に Cra に ZIP を入れ、実際のクエリでフォルダーが埋まることを手で確かめる。

### リリース

`rewse/textlint-rule-ja-space-around-phrase` と `rewse/continuum-github` の仕組みに揃える。

- `make release-patch` / `release-minor` / `release-major` が `scripts/bump_version.sh` を `--push` 付きで実行する。きれいな `main` が origin と一致していることを確かめ、origin 上の最新の `vX.Y.Z` タグから次の版を計算し、`HEAD` にタグを付けてタグだけを push する。リリース用のコミットは作らない。
- `plugin/manifest.json` の `version` はプレースホルダーの `0.0.0` のままにする。`release.yml`（タグ `v*` の push で起動）が `scripts/set_version.sh` でタグの版を書き込み、テストを実行し、ZIP を作り、ZIP 内の `manifest.json` の版がタグと一致することを確かめてから、git-cliff のリリースノート付きで GitHub Release を作り、ZIP を添付する。
- `scripts/tests/test_release_scripts.sh` が両スクリプトをローカルの bare リポジトリで試し、`test.yml` で実行する。
- 利用者は Releases の最新版から ZIP をダウンロードし、Settings ▸ Plugins ▸ Add Plugin… で入れる。Cra にプラグインの自動更新はなく、同じ ID のパッケージは「A plugin with this ID is already installed」で入れ直せない（`LiveFolderPluginStore.install`）。更新時は Settings ▸ Plugins で Remove… してから新しい ZIP を Add Plugin… で入れる、と README に書く。Remove… しても既存のフォルダーとタブは残る。

### リポジトリの設定

`github-config` スキルの「New repository setup」に従う。

- ワークフロー: `gitleaks.yml`、`lint.yml`（pre-commit: actionlint、check-jsonschema、zizmor、shellcheck）、`pullfrog.yml`、`release.yml`、`test.yml`、`trufflehog.yml`。npm のロックファイルがないので `dependency-scan.yml` は置かない。`uses:` はフルのバージョンタグで書き、`gh actions-lock` で `actions.lock` に固定する。アクションの版は参照リポジトリのうち新しい方に揃える。
- `.github/dependabot.yml` は `github-actions` と `pre-commit` の 2 つ。
- GitHub 側: squash のみ・auto-merge 許可、Dependabot alerts と security updates、Pullfrog の App とシークレット、`rewse/actions` の `pullfrog/configure.sh` への追加と pre-push フック、ルールセット `Protect main` と `Protect release tags`。これらは外部への書き込みなので、ユーザーの承認を得てから行う。

## 実装者に任せること

- 取得件数の上限値、アイコンの絵柄、ZIP 作成スクリプトの書き方。
- 内蔵プラグインから流用する関数（`entities`、`plain`、SSO 判定など）の選び方。
