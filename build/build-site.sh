#!/bin/bash
# Ghép website + bản web xem từ xa vào thư mục _site (GitHub Pages dùng thư mục này).
set -e
cd "$(dirname "$0")/.."
rm -rf _site
cp -R site _site
mkdir -p _site/app/views
cp public/core.js public/xlsx-export.js public/app.css public/icon.svg _site/app/
cp public/views/pos.js public/views/quick.js public/views/customers.js public/views/invoices.js public/views/items.js public/views/cashbook.js public/views/reports.js public/views/staff.js public/views/export.js _site/app/views/
cp server/queries.js server/actions.js _site/app/
echo "Đã tạo _site"
