# テスト

Playwright で `index.html` を開き、画面と保存内容を確認します。既定では、利用者と同じく `file://` で開きます。

## 準備

Node.js 20 以降と git が必要です。

```sh
cd tests
npm install
npx playwright install chromium
```

旧版(1.0、1.1.0、1.2.0、1.2.1、1.3.0、1.4.0、1.5.0、1.5.1)は git の履歴から取り出します。浅い clone では、先に `git fetch --unshallow` を実行してください。

## 実行

`tests` フォルダーで実行します。

| したいこと | コマンド |
| --- | --- |
| 全件 | `node run.js` |
| 一部だけ | `node run.js links footer` |
| http(127.0.0.1)で開く | `node run.js --http` |
| 順に1本ずつ(既定は同時に4本ずつ) | `node run.js --jobs 1` |
| 成功した項目も表示 | `node run.js --verbose` |
| 名前の一覧 | `node run.js --list` |
| 4組に分けた1組目だけ | `node run.js --shard 1/4`(`--list` を付けると、その組の一覧を表示) |

別のファイルを確認するときは、環境変数 `TODO_FILE` に指定します。

```sh
TODO_FILE=/path/to/index.html node run.js
```

`storage-and-categories`、`features-and-old-tabs`、`update-from-old` は、直接実行するときに限り、環境変数 `ONLY` で名前にその文字を含む節だけに絞れます。`run.js` では無視し、常にすべての節を実行します。

```sh
ONLY=JSON node cases/features-and-old-tabs.js
```

全件は既定(4本ずつ)で約12分(4コアの場合)が目安です(実行環境によって変わります)。同時に実行すると負荷が上がり、保存や待ち時間のタイミングに関する問題が現れやすくなります。もう一度実行して成功しても、負荷のせいと決めつけず、原因を確かめてください。

画像と一時ファイルは OS の一時フォルダーに作り、終了時に消します。

どのブランチへのプッシュでも、GitHub Actions(`.github/workflows/test.yml`)が Linux の Chromium で、全件を4組に分けて同時に実行します(各組で `node run.js --jobs 3 --shard 番号/4`)。組は、`update-from-old` のように複数回実行するものを先に、残りを名前の順に、1組目から順に配って作ります。fork からの Pull Request では、Pull Request の作成と更新のときに実行します。

## 結果

- 終了コードは、すべて成功なら 0、失敗や途中で止まったものがあれば 1、使い方や環境に問題があれば 2 です。
- 直していないと分かっている失敗は「既知の失敗」として分けて数え、終了コードに含めません。対象は `lib/support.js` の `KNOWN` に、Issue の番号と一緒に書きます。成功するようになると、その旨を表示します。
- ときどきだけ失敗するものは、`KNOWN` の項目に `flaky: true` を付けます。成功しても「直っています」とは表示しません。

## 内容

| 名前(`cases/`) | 確認すること |
| --- | --- |
| `add-dialog` | 「TODO を追加」の入力画面の開閉、フォーカス、入力と下書きの保持、背景の操作、狭い画面と低い画面 |
| `add-memo` | 追加の入力画面のメモ(保存と表示、空白だけ、Enter、下書き、JSON、360px 幅とコントラスト、旧版 1.3.0 との同時使用と更新) |
| `default-due` | 期限の初期値(翌日)、日付の変わり目、下書き |
| `drafts-undo-favicon` | 2つのタブの下書き(復元しただけの編集フォームが閉じることを含む)、「元に戻す」、画面下の通知(離したことが届かないとき、読み上げ用の要素、閉じた保存失敗の通知をまた出す条件、IndexedDB を使えないときの案内)、Favicon |
| `features-and-old-tabs` | 期限、n キー、状態、状態の印の掃除、リンク、JSON と、旧版のタブとの同時使用 |
| `footer` | 著作権表示、版番号、コミット番号、リポジトリへのリンク |
| `header-counts` | ヘッダの件数(未完了・完了・期限切れ)、件数を押す絞り込みとラジオの連動、キーボード操作、再読み込み、日付の変わり目、360px と 1000px・ライト/ダークでの表示(999件を含む)、旧版のタブでの期限切れの絞り込み値 |
| `links` | タイトルとメモの URL のリンク化 |
| `rows-and-sort` | 行のカテゴリでの絞り込み、タイトルとカテゴリ名を押して編集、長い URL の短い表示、並び順の初期値と旧版で保存した並び順 |
| `shortcut-and-delete-button` | n キーと、削除ボタン(アイコン)の大きさ、名前、色 |
| `status-button` | 状態ボタンの操作、表示、続けて押したときの動き(待ち時間の上限を含む)、件数、空白だけのメモ、旧版からの更新 |
| `storage-and-categories` | カテゴリ、複数のタブ、大量のデータ、保存先の消失と故障、別のタブの統合や更新確認に待たされる間の変更、遅れて開く IndexedDB、片方のデータベースだけの故障、繰り返しの開き直し |
| `todos-and-categories` | 一覧、編集、カテゴリ、JSON、保存データの統合、長いタイトルの表示、表示の全般 |
| `update-check` | 新しい版の確認(初回の案内、1日1回、オフ、通信先と CSP、失敗や不正な応答、5秒の打ち切り、1KB の上限、オフライン、別のタブと旧版 1.4.0 との同時使用、同時に開いた2つのタブで通信と案内が1回、Locks API がないとき、保存先の片方または両方が使えないとき、JSON に入らないこと、360px と 1000px・ライト/ダーク、キーボード操作、`version.json` と `APP_VERSION` の一致) |
| `update-from-old` | 1.0、1.1.0、1.2.0、1.2.1、1.3.0、1.4.0、1.5.0、1.5.1 からの更新、自動書き出し(IndexedDB が遅い場合と使えない場合を含む)、通知(版ごとに1回ずつ実行) |

`lib/` は共通の処理です。新しい版の確認は、本物の GitHub に通信しないよう、`update-check` 以外では `lib/support.js` の `quiet` で `version.json` の取得を今の版を返すモックにし、初回の案内だけを画面から除きます。`update-check` は route で応答を差し替えます。`fixtures/` は、履歴にない最初の版が localStorage に保存した内容です。

版番号とコミット番号は `index.html` から読むため、公開のたびに直す必要はありません。公開した版を更新元に加えるときは、`lib/support.js` の `OLD_COMMITS` にコミットを足し、使う確認(`update-from-old` は `run.js` の `VARIANTS`)に版を加えます。
