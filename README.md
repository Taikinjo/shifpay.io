# シフペイ（Shifpay）

**シフト勤務と収支をひとつのカレンダーで管理できるモバイルアプリ**

[日本語](#概要) | [English](#english)

## スクリーンショット

| カレンダー | 収支管理 | 収支の予定 |
| :---: | :---: | :---: |
| <img src="docs/screenshots/calendar.jpg" width="260" alt="カレンダー画面"> | <img src="docs/screenshots/finances-summary.jpg" width="260" alt="収支管理画面"> | <img src="docs/screenshots/finances-list.jpg" width="260" alt="収支の予定一覧"> |

| 概要（勤務・収支の集計） | 勤務設定（休憩時間） | 言語・テーマ設定 |
| :---: | :---: | :---: |
| <img src="docs/screenshots/overview.jpg" width="260" alt="概要画面"> | <img src="docs/screenshots/settings-work.jpg" width="260" alt="勤務設定画面"> | <img src="docs/screenshots/settings-language.jpg" width="260" alt="言語・テーマ設定画面"> |

---

## 概要

シフペイは、アルバイトやシフト制で働く人のためのスケジュール・家計管理アプリです。
勤務シフト、給料日、支払い予定、メモを1つのカレンダーにまとめ、
「今月どれだけ働き、いくら入って、いくら出ていくのか」をひと目で確認できます。

React Native（Expo）と TypeScript で開発し、Android 向けのスタンドアロン APK のビルドまで行っています。

## 主な機能

| 画面 | 内容 |
| --- | --- |
| **カレンダー** | シフト・収入・支出・メモを月表示で管理。日付をタップして予定の追加・編集・削除 |
| **概要** | 週・月ごとの勤務日数、勤務時間、収入、支出、残高を集計して表示 |
| **収支** | 月ごとの収入・支出の一覧と残高。繰り返し予定の個別編集にも対応 |
| **設定** | 言語、テーマ、通貨、休憩時間のデフォルト、リマインダー通知の設定 |

- **シフト管理**：開始・終了時刻、休憩時間（有給／無給）を登録し、実働時間を自動計算。日をまたぐ夜勤にも対応
- **期間まとめ登録**：期間と曜日を選ぶだけで、複数のシフトを一括登録
- **繰り返し予定**：毎週・隔週・毎月の繰り返しに対応。「この予定のみ」「繰り返し全体」を選んで編集可能
- **リマインダー通知**：シフトや支払いの前に通知。カテゴリごとにオン／オフと通知タイミングを設定可能
- **日本語／英語対応**：アプリ全体の表示と通知文を切り替え可能
- **ライト／ダークテーマ**（端末の設定に合わせることも可能）
- **8通貨に対応**：円（JPY）、米ドル、ユーロなど
- **オフライン動作**：データは端末内に保存され、サーバーやアカウント登録は不要

## 技術スタック

| 分類 | 使用技術 |
| --- | --- |
| フレームワーク | React Native 0.88 / Expo SDK 58 |
| 言語 | TypeScript（strict モード） |
| 画面遷移 | Expo Router（ファイルベースルーティング） |
| データ保存 | AsyncStorage |
| 通知 | expo-notifications（ローカル通知） |
| ビルド | EAS Build |

## 開発で工夫した点

- **繰り返し予定の例外処理**
  繰り返し予定の中の1回だけを変更・削除できるよう、元の予定から該当日を除外し、変更内容を別の予定として保存する仕組みを実装しました。
  開始日を後ろにずらした場合は、過去の分を残したまま新しい繰り返しとして分割します。
  31日に設定した毎月の予定は、31日がない月では月末日に表示されます。

- **日本語入力への配慮**
  日本語キーボードで入力された全角数字（例：１２３０）や桁区切りのカンマを自動で変換し、金額として正しく扱えるようにしました。

- **通知スケジュールの整合性**
  予定を編集・削除するたびに通知をすべて組み直すことで、古い通知が残らないようにしています。
  連続して変更しても処理が重ならないよう順番に実行し、iOS の通知数の上限（64件）も超えないようにしています。

- **データ消失の防止**
  保存データが読み込めない場合はバックアップを残してエラーを表示し、空のデータで上書きされないようにしています。

## 動作環境・起動方法

必要なもの：Node.js、npm

```bash
npm install
npx expo start
```

起動後、Expo の開発用ビルドや Android エミュレーター、iOS シミュレーターでアプリを開けます。

型チェック：

```bash
npx tsc --noEmit
```

## ディレクトリ構成

```
src/
├── app/            画面（カレンダー、概要、収支、設定）
├── components/     共通コンポーネント（シフト編集画面など）
├── notifications/  リマインダー通知のスケジュール処理
├── storage/        データ保存、繰り返し予定、通貨、各種設定
├── constants/      テーマ定義
└── hooks/          カスタムフック
```

---

<a id="english"></a>

## English

**Shifpay** is a mobile app for shift workers that brings work shifts, paydays, bills and notes together in one calendar, so you can see at a glance how much you worked, earned and spent each week or month.

Built with React Native (Expo) and TypeScript, with a standalone Android APK built using EAS Build.

**Key features**

- Calendar for shifts, income, bills and notes
- Shift hours calculated automatically, including paid/unpaid breaks and overnight shifts
- Bulk-add shifts over a date range on chosen weekdays
- Weekly, biweekly and monthly recurring events, editable one occurrence at a time or as a whole series
- Weekly and monthly summaries of days worked, hours, income, expenses and balance
- Local reminder notifications, configurable per category
- Japanese and English UI, light and dark themes, 8 currencies
- Works fully offline; data is stored on the device

**Getting started**

```bash
npm install
npx expo start
```
