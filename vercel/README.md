# Vercel Git連携用ソース（2026-12-30）

taturatu/web-os リポジトリのルートに vercel/ として置く。
- vercel/stage/ … Vercelプロジェクト stage（入口のみ、build.sh が dist を作る）
- vercel/hub/ … Vercelプロジェクト tatu777-hub（index.html + middleware.js）
中身は現在本番に出ているものと同一（2026-12-29時点）。
stage の本体デプロイは禁止（転送量90%到達のため入口のみ維持）。
