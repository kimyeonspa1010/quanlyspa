#!/bin/bash
# Mở app Quản lý Spa trên macOS: chạy máy chủ nền rồi mở trình duyệt.
RES="$(cd "$(dirname "$0")/../Resources" && pwd)"
export SPA_DATA_DIR="$HOME/Library/Application Support/QuanLySpa/data"
mkdir -p "$SPA_DATA_DIR" "$HOME/Library/Logs"
LOG="$HOME/Library/Logs/QuanLySpa.log"
URL="http://localhost:3000"

# App đang chạy rồi thì chỉ mở trình duyệt
if curl -s -o /dev/null --max-time 2 "$URL/api/bootstrap"; then open "$URL"; exit 0; fi

(sleep 2; open "$URL") &
while true; do
  "$RES/node" --disable-warning=ExperimentalWarning "$RES/app/server/index.js" >>"$LOG" 2>&1
  code=$?
  # Mã 3 = khởi động lại sau khi khôi phục dữ liệu từ Google Drive
  [ "$code" -eq 3 ] || break
done
