# NENE WEEKLY REPORT

NEXTNEVER1の活動を、姉のNENEが日本語と英語で分析する週刊レポート。公開用HTMLはGitHub Actionsで生成し、GitHub Pagesに配信します。

## 初回の導入

1. 配布ZIPの `repository/` **の中身**を、既存の `NEXTNEVER1/nene-weekly-report` のルートにコピーします。`.github/` と `.gitignore` も含めてください。
2. GitHubのリポジトリで **Settings → Pages → Build and deployment → Source → GitHub Actions** を選びます。
3. コピーしたファイルを `main` にコミットします。先にコミットした場合は **Actions → Build and publish weekly reports → Run workflow** で起動できます。実行結果の `deploy` に公開先URLが出ます。

最初の導入にはリポジトリへの書き込み権限とPages設定の権限が必要です。公開リポジトリのGitHub Pagesと標準ランナーを使います。記事QRコードの生成には無償のPythonパッケージ `qrcode` を使用します。APIキーや有料APIは不要です。

同梱の `preview/index.html` は、第1号をビルドした出力です。ZIPを展開して開くと、トップ、一覧、本文を確認できます。Xの埋め込み表示にはネット接続と元投稿へのアクセスが必要です。

## 毎週の更新

1. 日本語分析と対応する全文英訳、元のX投稿URLを入れたJSONを **1ファイル**用意します。日付は対象週の開始日を `YYYY-MM-DD` で指定します。
2. GitHub上で `data/` を開き、 **Add file → Upload files** から `YYYY-MM-DD.json` を `main` にコミットします。
3. GitHub Actionsが各号の本文、レポート一覧、トップの最新号と集計を再生成して公開します。最新号には開始日が最も新しい号を表示します。

対象投稿は掲載順に並べ、対象週の分だけを入れます。従来どおり `@` を含む本文は選定時に除外してください。週次の作業は、原稿入りJSONの用意とアップロードです。Actionsは投稿収集、執筆、翻訳を行いません。

### JSONの項目

| 項目 | 入力内容 |
| --- | --- |
| `date` | 対象週の開始日。ファイル名と一致させる |
| `issue` | 重複しない号数。第2号は `2` |
| `summary` | トップに表示する短い日本語の紹介文 |
| `summary_en` | トップ・一覧・記事に掲載する号の英語概要 |
| `seo_topic` | 任意。検索結果や共有時のタイトルに追加する、その号の主な話題 |
| `posts` | 掲載順の投稿配列 |
| `posts[].url` | `https://x.com/NEXTNEVER1/status/投稿ID`。twitter.comでも可 |
| `posts[].ja` | 日本語分析の段落配列。空白を除き、全段落で1,000～3,000字 |
| `posts[].en` | 日本語と同じ順序、同じ段落数の全文英訳 |
| `x_sources` | 任意。Xの投稿IDをキーに、投稿原文 `text` と確認済みの画像URL `images`、動画URL `videos` の配列を持つオブジェクト。登録した投稿は公開時の自動取得より優先します |
| `posts[].sources` | 任意の出典配列。各項目に `url`、`ja`、`en` |

### 動画を掲載する

Xの投稿画像にbilibiliの動画QRがあれば、公開時に読み取って、動画のBV番号から直接リンクを作ります。確認済みのBV番号は号のJSONに `"bilibili_videos": {"X投稿ID": ["BV番号"]}` と保存できます。

YouTube版は号のJSONに `"youtube_videos": {"X投稿ID": "YouTube動画ID"}` を追加します。動画IDの代わりに正式な動画タイトルを指定すると、公開時に `@nextnever` の最近の投稿から完全一致する1件を探します。古い動画や同名の動画には動画IDを指定してください。公開ページではYouTubeの再生ボタンと直接リンクを表示します。


入力例は `data/2026-11-23.json` にあります。この初号だけは、完成済みの先頭6投稿を `data/frozen-001.json` からHTMLのまま読み込み、同号のJSONにある17投稿と結合します。次号からはその号の全投稿を1つのJSONに入れます。公開リポジトリの `index.html` と `reports/` は既存の配信元を移行するため残しています。PagesをActions配信に切り替えたあとは、`templates/` と `data/` が公開版の生成元になります。

## 手元での確認

リポジトリのルートで `python3 -m pip install -r requirements.txt` を実行してから、`python3 scripts/build.py` を実行し、`_site/index.html` を開きます。字数、日英の段落数、URL、日付、号数にエラーがある場合は、ビルドが公開前に停止します。

## YouTube Archive

`data/youtube-videos.json` に公開アップロードを新しい順で保存します。`id` はYouTubeの動画ID、`title` は公開タイトル、`duration` は秒数です。通常動画とShortsの両方を含みます。掲載順と公開範囲は [@nextneverのアップロード一覧](https://www.youtube.com/playlist?list=UULLMRG3sxeZyaufEsEw1ItA) を参照してください。

公開する通常動画の英語タイトルは、動画IDをキーにして `data/youtube-titles-en.json` に登録します。ウルトラ怪獣シリーズの英語表記は Ultra Monster Series です。

`data/youtube-reviews.json` は動画IDごとのNENEの解説です。各記事の `sections` に小見出しを1〜2つ置き、それぞれに `ja_heading`、`en_heading`、対応する段落配列 `ja` と `en` を入れます。導入を置く場合は `intro.ja` と `intro.en` を使います。各動画は `youtube/#動画ID` で直接参照できます。

解説では、動画の題材になったキャラクターの作品内での役割、商品の仕様や造形、イベントの背景などをNENEの言葉で紹介します。

## 個別記事とSEO

週報の各投稿には X の投稿IDを使用した恒久的な個別URL（`reports/post-ID.html`）が生成されます。従来の号別ページとそのアンカーも利用できます。検索結果、ピックアップ、記事のリンクコピー・QRコードは個別URLを参照します。YouTube Archive の既存の `youtube/VIDEO_ID.html` は変更せず、解説があるページに Article と VideoObject の構造化データを設定します。

ビルド時にすべての記事を sitemap.xml と sitemap.txt に登録します。Google Search Console には公開サイトのプロパティで sitemap.xml を送信してください。検索エンジンの登録・順位は保証されません。
