# 行の副題（Subtitle）の選択 設計

## 目的

フォルダーの各行に出るグレーの文字（副題）は、今は Issue や PR の作成者で固定されている。複数のリポジトリにまたがる検索では、どのリポジトリの項目かを見たいことが多い。副題に何を出すかをフォルダーごとに選べるようにし、既定をリポジトリ名にする。

## ゴール

- フォルダーのメニューに「Subtitle」サブメニューを出し、次の 7 つから 1 つを選べる。選び直すとすぐ更新され、既存のタブの副題も書き換わる。
- 選択はフォルダーごとに保存される。

| id | 表示名 | 例（Issue `octo-org/widgets#123`、作成者 `octocat`） |
|---|---|---|
| `author` | Author | `octocat` |
| `repository` | Repository（既定） | `octo-org/widgets` |
| `number` | Number | `#123` |
| `author-repository` | Author + Repository | `octocat · octo-org/widgets` |
| `repository-number` | Repository + Number | `octo-org/widgets#123` |
| `author-repository-number` | Author + Repository + Number | `octocat · octo-org/widgets#123` |
| `none` | None | （表示なし） |

## 非ゴール

- 副題の書式を自由に入力する機能。
- フォルダー作成ダイアログでの選択（入力欄は 1 つで、検索 URL に使っている）。

## 制約

- プラグイン API v1 の `optionGroups`（ラジオ形式のサブメニュー、値は `settings[group.id]`）を使う。Cra は選び直すと `settings` を書き換えて即座に refresh し（`SidebarMenus.swift`）、既存タブの副題を新しいスナップショットの `subtitle` で上書きする（`SidebarStore.applyPluginResults`）。
- `settings.subtitle` がない、または未知の値なら `repository` として扱う。Cra はまだ選ばれていないグループでは `enabledByDefault` の選択肢にチェックを付ける。

## アプローチ

1. **`optionGroups` の Subtitle サブメニュー（採用）。** 作成後も変えられ、Cra 側の変更が要らない。
2. 検索 URL に独自のパラメーターを足す（`&subtitle=repository`）。作成後に変えられず、GitHub の URL を汚す。
3. 作成時の 2 つ目の入力欄。プラグイン API が 1 欄しか持たない。

ユーザーは 1 を選んだ。

## 設計

- `describe().optionGroups` に `{id: "subtitle", title: "Subtitle", choices: [...]}` を足す。choices は上の表の順で、`repository` だけ `enabledByDefault: true`。
- `parseItem` が組み立てる副題: 作成者（`author.displayLogin`、なければ `author.login`）、リポジトリ（`owner/repo`）、番号（`#N`）を選択に応じてつなぐ。作成者とその後ろは ` · `、リポジトリと番号は区切りなし（`owner/repo#N`）。
- 作成者が分からない結果では、作成者を含む選択肢は残りの部分だけを出す（Author 単独なら副題なし、Author + Repository なら `owner/repo`）。
- `none` と、作成者が分からない Author は `subtitle: null` を返す。
- 既定が変わるので、既存のフォルダーは次の更新から作成者ではなくリポジトリ名を表示する。公開前なので影響はユーザー自身のフォルダーだけ。
- Cra はフォルダーの設定が前回の取得時と違う更新を「条件の変更」とみなし、結果に無いタブを猶予なしで閉じる（`SidebarStore.applyPluginResults` の `filtersChanged`）。Subtitle は表示だけの設定なので、切り替えでタブが閉じないようにする。`refresh` は今回使った Subtitle を `state.subtitle` に保存し、前回の値と違うときだけ、その更新で `input.groups`（今フォルダーにある全リポジトリ）を `preservedGroups` に入れる。Cra は `preservedGroups` のリポジトリのタブを閉じず、「消えた」印も付けないので、次の更新からいつもの猶予に戻る。代わりに、切り替えの時点で結果から外れていたタブは、印が付くのが次の更新まで遅れる。`state.subtitle` が無い（このプラグインの版で初めての更新）ときは、`settings.subtitle` が入っていれば変わったとみなす。比べるのは `settings.subtitle` の生の値（無ければ空文字）で、Cra が比べる値と同じにする。
- README の「Make a folder」節に Subtitle メニューの説明を足す。

## 実装者に任せること

- 副題を組み立てる関数の名前と置き場所。
