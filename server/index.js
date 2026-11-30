// Khởi động app: node server/index.js  (hoặc bấm đúp file KHOI-DONG.bat trên Windows)
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { routes, userFromToken, HttpError, autoBackup } = require('./api');
const google = require('./google');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

const compiled = routes.map(([method, pattern, fn, role]) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  return { method, re, keys, fn, role };
});

function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > 80 * 1024 * 1024) { reject(new HttpError(413, 'File quá lớn')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new HttpError(400, 'Dữ liệu gửi lên không hợp lệ')); }
    });
    req.on('error', reject);
  });
}

async function handleApi(req, res, url) {
  for (const r of compiled) {
    if (r.method !== req.method) continue;
    const m = url.pathname.match(r.re);
    if (!m) continue;
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    const user = userFromToken((req.headers.authorization || '').replace('Bearer ', ''));
    if (r.role !== 'public' && !user) return send(res, 401, { error: 'Phiên đăng nhập đã hết, vui lòng đăng nhập lại' });
    if (r.role === 'chu' && user.vai_tro !== 'chu') return send(res, 403, { error: 'Chỉ chủ spa được dùng chức năng này' });
    const body = req.method === 'POST' ? await readBody(req) : {};
    req.query = url.searchParams;
    const result = await r.fn(req, user, params, body);
    send(res, 200, result);
    if (result && result.shutdown) setTimeout(() => { console.log('Đã tắt app theo yêu cầu.'); process.exit(0); }, 300);
    if (result && result.restart) setTimeout(() => { console.log('Khởi động lại để dùng dữ liệu vừa khôi phục…'); process.exit(3); }, 400);
    return;
  }
  send(res, 404, { error: 'Không có chức năng này' });
}

function serveStatic(res, url) {
  let file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname)));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUBLIC, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

// Trang Google chuyển về sau khi đăng nhập Gmail
async function googleCallback(res, url) {
  let title, msg;
  try { const email = await google.callback(url); title = 'Đã kết nối Google Drive'; msg = `Tài khoản <b>${email}</b> đã được kết nối. App đang đồng bộ dữ liệu lần đầu.`; }
  catch (e) { title = 'Chưa kết nối được Google'; msg = String(e.message).replace(/</g, '&lt;'); }
  const back = `http://localhost:${PORT}/#/thiet-lap`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font-family:Segoe UI,system-ui,sans-serif;background:#F3F5F7;display:grid;place-items:center;min-height:90vh">
    <div style="background:#fff;border:1px solid #DCE1E7;border-radius:14px;padding:28px;max-width:440px;text-align:center"><h2 style="margin-top:0">${title}</h2><p>${msg}</p>
    <a href="${back}" style="display:inline-block;background:#0F766E;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600">Quay lại app</a></div></body>`);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/' && url.searchParams.has('state') && (url.searchParams.has('code') || url.searchParams.has('error'))) return await googleCallback(res, url);
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else serveStatic(res, url);
  } catch (e) {
    if (!(e instanceof HttpError) && !(e instanceof google.GoogleError)) console.error(e);
    send(res, e.status || 500, { error: e.status ? e.message : 'Lỗi hệ thống: ' + e.message });
  }
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.log(`\n  App đã đang chạy (cổng ${PORT} đang được dùng). Mở trình duyệt: http://localhost:${PORT}\n`);
    process.exit(0);
  }
  throw e;
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  console.log('\n  App quản lý Spa đang chạy');
  console.log(`  - Trên máy này:      http://localhost:${PORT}`);
  for (const ip of ips) console.log(`  - Từ máy khác (wifi): http://${ip}:${PORT}`);
  console.log('\n  Giữ cửa sổ này mở trong lúc dùng app. Đóng cửa sổ = tắt app.\n');
  autoBackup();
  setInterval(autoBackup, 60 * 60 * 1000);
  google.startAutoSync();
  require('./queue').start(compiled);
});
