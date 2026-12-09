#!/bin/bash
# Ghép website + bản web xem từ xa vào thư mục _site (GitHub Pages dùng thư mục này).
set -e
cd "$(dirname "$0")/.."
rm -rf _site
cp -R site _site
mkdir -p _site/app/views
cp public/core.js public/xlsx-export.js public/qr.js public/app.css public/icon.svg _site/app/
cp public/views/pos.js public/views/quick.js public/views/customers.js public/views/invoices.js public/views/items.js public/views/cashbook.js public/views/reports.js public/views/staff.js public/views/export.js public/views/appointments.js _site/app/views/
cp server/queries.js server/actions.js _site/app/
echo "Đã tạo _site"
# Cài sẵn Client ID (loại Web) cho bản web nếu kho có biến GOOGLE_WEB_CLIENT_ID (Settings > Secrets and variables > Actions > Variables)
if [ -n "$GOOGLE_WEB_CLIENT_ID" ]; then
  sed -i "s|window.SPA_WEB_CLIENT_ID = '';|window.SPA_WEB_CLIENT_ID = '$GOOGLE_WEB_CLIENT_ID';|" _site/app/config.js
  echo "Da cai san Client ID cho ban web"
fi
