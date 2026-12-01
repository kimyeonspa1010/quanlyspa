// Thông tin Google cài sẵn cho app nội bộ của Kim Yeon Beauty, để chỉ cần bấm "Đăng nhập Google".
// - Client ID là công khai, ghi thẳng ở đây.
// - Client secret KHÔNG để trong mã nguồn (kho GitHub công khai): khi đóng gói bản cài, GitHub Actions
//   lấy từ mục Secrets của kho (tên GOOGLE_CLIENT_SECRET) và ghi vào file google-builtin.json bên cạnh.
// - ALLOWED_EMAILS: chỉ các Gmail này được đăng nhập (để trống = ai cũng được).
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const base = {
  client_id: '485946619103-8cfmhskh3i3n154n9crk9v6s5kh39gb6.apps.googleusercontent.com',
  client_secret: '',
  allowed_emails: ['kimyeonspa1010@gmail.com'],
};
try {
  const extra = JSON.parse(fs.readFileSync(path.join(__dirname, 'google-builtin.json'), 'utf8'));
  for (const k of Object.keys(base)) if (extra[k]) base[k] = extra[k];
} catch { /* chưa có file: dùng mặc định */ }
if (process.env.GOOGLE_CLIENT_SECRET) base.client_secret = process.env.GOOGLE_CLIENT_SECRET;
module.exports = base;
