# Licorice EN Downloader v0.2.1 — upstream baseline notes (archived)

[English](#english) | [日本語](#日本語)

## English

These notes describe the upstream v0.2.1 desktop baseline before this fork added X4 Classic and selectable Global channels. They are retained as historical release notes, not as instructions to download a current fork build. This repository does not currently publish its own Windows portable ZIP.

### What's fixed

- **Downloads no longer fail when the API leaves optional fields empty.** If the update API returned `null` for the changelog, upload time or checksum, v0.2.0 rejected the whole release info and could not download. These fields are now treated as absent. Required fields and file verification are as strict as before.
- **Touchpad scrolling.** Small scroll steps from precision touchpads were ignored, so the main window did not scroll. They now add up.
- **`settings.json` with a BOM.** A settings file saved as UTF-8 with a BOM (for example by older Notepad) was treated as broken and reset. It is now read normally.

The English UI from v0.2.0 is unchanged.

### Current fork distribution

The upstream v0.2.1 ZIP is not a substitute for this fork: it does not contain X4 Classic support or the channel-specific API selection. Do not use the upstream binary when you need those features. Build the current source using the [repository README](README.md). Check this fork's [Releases](https://github.com/evoll/licorice-en-downloader/releases) for a future fork-specific portable ZIP.

- [Manual (English)](https://evoll.github.io/licorice-en-downloader/manual/en/)
- [Rescue OS (release article, in Japanese)](https://note.com/ample_zephyr2723/n/necd67d1bccb3)
- [Bugs and requests](https://github.com/evoll/licorice-en-downloader/issues)

No firmware, device backups or personal settings are included in source or release archives.

### Status and limits

68 regression tests pass in both English and Japanese. Fetching, decrypting, verifying and saving the official EN firmware 26112001 were confirmed with this build.

**Installing, booting and choosing a language with the produced BIN on a real device have not been tested, so this is a development build.** Check the documentation of your Rescue OS and make sure you can back up and restore the device before installing. The app never writes to the device or changes its region. The supported Windows range is still being checked, and the EXE is unsigned.

## 日本語

この記録は、X4 ClassicとGlobalチャンネル選択を追加する前の上流v0.2.1デスクトップ版の履歴です。現在のフォーク用配布手順ではありません。本リポジトリ独自のWindowsポータブルZIPは現在公開していません。

### 修正点

- **APIが任意項目を空で返しても取得できるように。** 更新APIが更新内容・配布日時・チェックサムに `null` を返すと、v0.2.0では配布情報全体を不正と判定し、取得できませんでした。これらは項目なしとして扱います。必須項目とファイルの検証は従来どおり厳密です。
- **タッチパッドでのスクロール。** 高精度タッチパッドの細かいスクロールが無視され、本文がスクロールしませんでした。細かい量を累積して動くようにしました。
- **BOM付きの `settings.json`。** 古いメモ帳などでBOM付きUTF-8として保存した設定ファイルを壊れた設定として扱い、初期化していました。通常どおり読み込みます。

v0.2.0の英語表示はそのままです。

### 現在のフォークの配布

上流v0.2.1のZIPには、本フォークのX4 Classic対応とチャンネル別API選択が含まれないため代用しないでください。現在のソースからのビルド手順は[README](README.ja.md)を確認してください。専用ポータブルZIPの公開後は、本リポジトリの[Releases](https://github.com/evoll/licorice-en-downloader/releases)から取得できます。

- [操作マニュアル](https://evoll.github.io/licorice-en-downloader/manual/)
- [Rescue OSの入手先](https://note.com/ample_zephyr2723/n/necd67d1bccb3)
- [不具合・要望](https://github.com/evoll/licorice-en-downloader/issues)

FW本体・端末バックアップ・個人設定はソースや配布アーカイブに同梱しません。

### 確認済み・制約

回帰テスト68件が日本語・英語の両方で成功しています。このビルドで、公式EN版26112001の取得・復号・検証・保存を確認しました。

**出力BINの実機導入・起動・言語選択は未検証のため、開発版として公開します。** 対応するRescue OSの説明を確認し、端末のバックアップ・復元方法を確認してから導入してください。本アプリは端末の書き込みやリージョン変更を実行しません。正式なWindows対応範囲は確認中で、EXEは未署名です。
