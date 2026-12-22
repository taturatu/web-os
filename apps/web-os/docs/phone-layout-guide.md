# スマホレイアウト開発ガイド（恒常ルール）

2026-11-25 本人確定の恒常ルール：**Web OS の全アプリは、最初から深いスマホレイアウトを持つこと。**
PC 版の縮小・詰め込みは不可。スマホの流儀（1カラムの情報順序、十分なタップ領域、読みやすい文字、
片手で届く主要ボタン）で設計する。新規アプリ（YouTube 等のサービスラッパー含む）も例外なし。

## 仕組み

- スマホシェル（PhoneShell）はアプリ描画エリアに `.phone-app` クラスと
  `PhoneLayoutProvider` を付ける。デスクトップシェルには付かないので、
  `.phone-app` 配下の CSS と `usePhoneLayout()` の分岐は PC 表示に一切影響しない。
- 判定フック：`src/lib/phoneLayout.tsx` の `usePhoneLayout()`
  （PhoneShell 配下では常に true、それ以外では幅 ≤480px に追随）。

## 共通基盤で自動的に効くもの（index.css）

新規アプリでも何もしなくても以下が適用される：

- 横はみ出しの遮断（`.phone-app { overflow-x: clip }`）、img/video/canvas/iframe/svg の `max-width: 100%`
- `pre` は自身の中で横スクロール
- input / select は最小高さ 44px・フォント 16px（フォーカス時の自動ズーム防止も兼ねる）
- textarea はフォント 16px、range は最小高さ 36px、checkbox / radio は 22px 以上
- button は最小高さ 40px（後述の `tap-dense` で解除可）
- `text-[10px]` / `text-[11px]` は 12px に底上げ

## 著者が使う道具

| 道具 | 用途 |
|---|---|
| `usePhoneLayout()` | 2ペイン→1カラム、表→カード、ボタン配置替え等の構造切替 |
| `phone-stack` クラス | 横並び flex を縦積みに（子は全幅化）。サイドバー＋本文の定番対策 |
| `phone-scroll-x` クラス | 表・盤面など広い要素を要素内スクロールに |
| `phone-hide` クラス | PC 用の補助ペインをスマホで隠す |
| `phone-wrap` クラス | ツールバーの行を折り返す |
| `tap-dense` クラス | 盤面グリッド等の本質的に密なボタン群に付け、最小高さ 40px を解除する（五目並べ・周期表など物理的に大きくできないもの専用） |

## 新規アプリのチェックリスト（390px で確認）

1. 横はみ出しがない（アプリ領域の scrollWidth ≤ クライアント幅）
2. 主要操作が全てタップで成立する（hover / ダブルクリック / 右クリック / ドラッグ前提にしない）
3. 主要ボタン・入力欄が 40px 以上、文字が読める大きさ（最小でも 12px）
4. 2ペイン構成は縦積みか、ビュー切替式になっている
5. 表はカード化するか `phone-scroll-x` で要素内スクロール
6. canvas ゲームは盤面が幅に収まり、タップ操作で遊べる（キー操作のみにしない）
7. デスクトップ表示（1366px）が従来どおり壊れていない

## 検証方法

```bash
# 全アプリ走査（390px、はみ出し・小ボタン・空白を検出）
node ~/workspace/web-os-test/scripts/phone-apps-audit.mjs https://web-os-8z3.pages.dev/ phone-audit-check
```

合格ライン：overflow（sw − cw）> 8px のアプリが 0 件。
監査で測れない「設計水準」は主要画面のスクリーンショット目視で確認する。
