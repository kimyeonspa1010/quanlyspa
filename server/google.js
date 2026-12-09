// Đồng bộ dữ liệu lên Google Drive bằng tài khoản Gmail của spa.
// - Đăng nhập Google một lần (OAuth, loại "Ứng dụng máy tính"), app giữ quyền truy cập.
// - App tự tải bản dữ liệu mới nhất lên thư mục "Quan ly Spa" trên Google Drive, và giữ 30 bản theo ngày.
// - Trên máy khác: cài app, đăng nhập cùng Gmail, chọn bản trên Drive để khôi phục.
// Chỉ dùng quyền "drive.file": app chỉ thấy các file do chính app tạo ra, không đọc được file khác trong Drive.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { db, DATA_DIR, RESTORE_FILE, now, getSetting, setSetting } = require('./db');
const BUILTIN = require('./google-builtin');

// Client ID / secret: ưu tiên cái chủ spa tự nhập ở Thiết lập, nếu không có thì dùng bộ cài sẵn
const clientId = () => getSetting('gd_client_id') || BUILTIN.client_id;
const clientSecret = () => getSetting('gd_client_secret') || (clientId() === BUILTIN.client_id ? BUILTIN.client_secret : '');
const builtinReady = () => !!(BUILTIN.client_id && BUILTIN.client_secret);
const emailAllowed = (e) => !BUILTIN.allowed_emails.length || BUILTIN.allowed_emails.map((x) => x.toLowerCase()).includes(String(e || '').toLowerCase());

const PORT = Number(process.env.PORT) || 3000;
const SCOPES = 'openid email https://www.googleapis.com/auth/drive.file';
const FOLDER_NAME = 'Quan ly Spa';
const LATEST_NAME = 'spa-moi-nhat.db';
const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
// Địa chỉ quay về sau khi đăng nhập: trang gốc của app trên chính máy này (kiểu "loopback" Google cho phép với ứng dụng máy tính)
const redirectUri = () => `http://127.0.0.1:${PORT}/`;
const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

class GoogleError extends Error { constructor(msg) { super(msg); this.status = 400; } }
const pending = new Map(); // state -> code_verifier
let access = { token: '', exp: 0 };
let lastSyncedChanges = -1;
let syncing = null;

function status() {
  return {
    configured: !!(clientId() && clientSecret()),
    builtin: builtinReady() && [BUILTIN.client_id, ''].includes(getSetting('gd_client_id')),
    allowed_emails: BUILTIN.allowed_emails,
    connected: !!getSetting('gd_refresh_token'),
    email: getSetting('gd_email'),
    client_id: getSetting('gd_client_id'),
    auto: getSetting('gd_auto', '1') === '1',
    last_sync: getSetting('gd_last_sync'),
    last_error: getSetting('gd_last_error'),
    redirect_uri: redirectUri(),
  };
}

function saveConfig(b) {
  if (b.client_id !== undefined) setSetting('gd_client_id', String(b.client_id).trim());
  if (b.client_secret) setSetting('gd_client_secret', String(b.client_secret).trim());
  if (b.auto !== undefined) setSetting('gd_auto', b.auto ? '1' : '0');
  return status();
}

function authUrl() {
  const id = clientId();
  if (!id || !clientSecret()) throw new GoogleError('Chưa nhập Client ID và Client secret của Google');
  const state = b64url(crypto.randomBytes(16));
  const verifier = b64url(crypto.randomBytes(48));
  pending.set(state, verifier);
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const p = new URLSearchParams({ client_id: id, redirect_uri: redirectUri(), response_type: 'code', scope: SCOPES, access_type: 'offline',
    prompt: 'consent', state, code_challenge: challenge, code_challenge_method: 'S256' });
  if (BUILTIN.allowed_emails.length === 1) p.set('login_hint', BUILTIN.allowed_emails[0]);
  return { url: 'https://accounts.google.com/o/oauth2/v2/auth?' + p };
}

async function tokenRequest(params) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret(), ...params }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.error === 'invalid_grant') { setSetting('gd_refresh_token', ''); throw new GoogleError('Quyền truy cập Google đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập Google lại.'); }
    throw new GoogleError('Google từ chối: ' + (data.error_description || data.error || res.status));
  }
  return data;
}

// Google chuyển về đây sau khi đăng nhập
async function callback(url) {
  const err = url.searchParams.get('error');
  if (err) throw new GoogleError(err === 'access_denied' ? 'Bạn đã từ chối cấp quyền' : 'Google báo lỗi: ' + err);
  const state = url.searchParams.get('state');
  const verifier = pending.get(state);
  if (!verifier) throw new GoogleError('Phiên đăng nhập không hợp lệ hoặc đã quá hạn. Hãy bấm "Đăng nhập Google" lại.');
  pending.delete(state);
  const t = await tokenRequest({ code: url.searchParams.get('code'), code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirectUri() });
  if (t.scope && !t.scope.includes('auth/drive.file')) {
    throw new GoogleError('Bạn chưa tích ô cho phép Google Drive ở màn hình Google hỏi quyền. Hãy bấm "Đăng nhập Google" lại và tích ô Google Drive (hoặc "Chọn tất cả").');
  }
  if (!t.refresh_token) throw new GoogleError('Google không trả về quyền dùng lâu dài. Hãy vào myaccount.google.com/permissions gỡ app rồi đăng nhập lại.');
  const me = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + t.access_token } }).then((r) => r.json()).catch(() => ({}));
  if (!emailAllowed(me.email)) {
    fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(t.refresh_token), { method: 'POST' }).catch(() => {});
    throw new GoogleError(`Tài khoản ${me.email || 'này'} không được phép. App này chỉ dùng Gmail ${BUILTIN.allowed_emails.join(', ')}.`);
  }
  setSetting('gd_refresh_token', t.refresh_token);
  access = { token: t.access_token, exp: Date.now() + (t.expires_in - 60) * 1000 };
  setSetting('gd_email', me.email || '');
  setSetting('gd_folder_id', ''); setSetting('gd_latest_id', '');
  setSetting('gd_last_error', '');
  syncNow().catch(() => {});
  return me.email;
}

async function accessToken() {
  if (access.token && Date.now() < access.exp) return access.token;
  const rt = getSetting('gd_refresh_token');
  if (!rt) throw new GoogleError('Chưa đăng nhập Google');
  const t = await tokenRequest({ refresh_token: rt, grant_type: 'refresh_token' });
  access = { token: t.access_token, exp: Date.now() + (t.expires_in - 60) * 1000 };
  return access.token;
}

async function gfetch(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + (await accessToken()) } });
  if (!res.ok && !opts.allowFail) {
    const body = await res.text().catch(() => '');
    let msg = body; try { msg = JSON.parse(body).error.message; } catch {}
    if (res.status === 403 && /has not been used|disabled/i.test(msg)) msg = 'Chưa bật "Google Drive API" trong Google Cloud Console (xem hướng dẫn bước 2).';
    if (res.status === 403 && /insufficient authentication scopes/i.test(msg)) msg = 'App chưa được cấp quyền Google Drive. Bấm "Ngắt kết nối", rồi "Đăng nhập Google" lại và nhớ tích ô Google Drive ở màn hình Google hỏi quyền.';
    throw new GoogleError(`Google Drive báo lỗi (${res.status}): ${msg}`);
  }
  return res;
}

async function ensureFolder() {
  const saved = getSetting('gd_folder_id');
  if (saved) {
    const r = await gfetch(`${DRIVE}/files/${saved}?fields=id,trashed`, { allowFail: true });
    if (r.ok && !(await r.json()).trashed) return saved;
  }
  const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const found = await (await gfetch(`${DRIVE}/files?q=${q}&fields=files(id)&spaces=drive`)).json();
  let id = found.files && found.files[0] && found.files[0].id;
  if (!id) {
    id = (await (await gfetch(`${DRIVE}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }) })).json()).id;
  }
  setSetting('gd_folder_id', id);
  return id;
}

// Tải file lên (kiểu "resumable", không giới hạn 5 MB). Có fileId thì ghi đè file cũ.
async function upload(name, buffer, folderId, fileId) {
  const meta = fileId ? {} : { name, parents: [folderId] };
  const start = await gfetch(`${UPLOAD}/files${fileId ? '/' + fileId : ''}?uploadType=resumable&fields=id`, {
    method: fileId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'application/octet-stream', 'X-Upload-Content-Length': String(buffer.length) },
    body: JSON.stringify(meta),
  });
  const loc = start.headers.get('location');
  const res = await fetch(loc, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: buffer });
  if (!res.ok) throw new GoogleError('Tải lên Google Drive thất bại: ' + res.status);
  return (await res.json()).id;
}

function snapshot() {
  const tmp = path.join(DATA_DIR, 'dong-bo-tam.db');
  if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  db.exec(`VACUUM INTO '${tmp.replaceAll("'", "''")}'`);
  const buf = fs.readFileSync(tmp);
  fs.unlinkSync(tmp);
  return buf;
}

async function doSync() {
  const folder = await ensureFolder();
  const buf = snapshot();
  let latest = getSetting('gd_latest_id');
  try { latest = await upload(LATEST_NAME, buf, folder, latest || null); }
  catch (e) { if (!latest) throw e; latest = await upload(LATEST_NAME, buf, folder, null); } // file cũ bị xoá trên Drive
  setSetting('gd_latest_id', latest);
  const today = now().slice(0, 10);
  if (getSetting('gd_daily_date') !== today) {
    await upload(`spa-${today}.db`, buf, folder, null);
    setSetting('gd_daily_date', today);
    const list = await listBackups();
    for (const f of list.filter((x) => x.name !== LATEST_NAME).slice(30)) await gfetch(`${DRIVE}/files/${f.id}`, { method: 'DELETE', allowFail: true });
  }
  setSetting('gd_last_sync', now());
  setSetting('gd_last_error', '');
  lastSyncedChanges = db.prepare('SELECT total_changes() n').get().n;
  return { ok: true, last_sync: getSetting('gd_last_sync'), size: buf.length };
}

function syncNow() {
  if (!syncing) syncing = doSync().catch((e) => { if (getSetting('gd_refresh_token')) setSetting('gd_last_error', `${now()}: ${e.message}`); throw e; }).finally(() => { syncing = null; });
  return syncing;
}

async function listBackups() {
  const folder = await ensureFolder();
  const q = encodeURIComponent(`'${folder}' in parents and trashed=false`);
  const r = await (await gfetch(`${DRIVE}/files?q=${q}&orderBy=modifiedTime desc&pageSize=100&fields=files(id,name,size,modifiedTime)`)).json();
  return (r.files || []).sort((a, b) => (a.name === LATEST_NAME ? -1 : b.name === LATEST_NAME ? 1 : b.name.localeCompare(a.name)));
}

async function restore(id) {
  const res = await gfetch(`${DRIVE}/files/${encodeURIComponent(id)}?alt=media`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.subarray(0, 15).toString('latin1') !== 'SQLite format 3') throw new GoogleError('File tải về không phải dữ liệu của app');
  fs.writeFileSync(RESTORE_FILE, buf);
  return { ok: true, restart: true };
}

async function disconnect() {
  const rt = getSetting('gd_refresh_token');
  if (rt) await fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(rt), { method: 'POST' }).catch(() => {});
  for (const k of ['gd_refresh_token', 'gd_email', 'gd_folder_id', 'gd_latest_id', 'gd_daily_date', 'gd_last_error']) setSetting(k, '');
  access = { token: '', exp: 0 };
  return status();
}

// Tự đồng bộ 15 phút một lần khi dữ liệu có thay đổi
// Luôn đồng bộ: 30 giây sau khi mở app, rồi cứ 5 phút kiểm tra; có thay đổi (hoặc chưa có bản theo ngày) thì đẩy lên Drive.
// Lỗi mạng thì lần kiểm tra sau tự thử lại. Đăng nhập Google được nhớ (refresh token) nên tắt máy mở lại vẫn chạy.
function startAutoSync() {
  const tick = () => {
    if (!getSetting('gd_refresh_token') || getSetting('gd_auto', '1') !== '1') return;
    const changes = db.prepare('SELECT total_changes() n').get().n;
    const failed = !!getSetting('gd_last_error');
    if (!failed && changes === lastSyncedChanges && getSetting('gd_daily_date') === now().slice(0, 10)) return;
    syncNow().then(() => console.log('Đã đồng bộ Google Drive lúc', now())).catch((e) => console.log('Lỗi đồng bộ Google Drive:', e.message));
  };
  setTimeout(tick, 30 * 1000);
  setInterval(tick, 5 * 60 * 1000);
}

// ---------- Phiếu chờ từ bản web ----------
// Bản web lưu mỗi thao tác thành file "cho-xu-ly-….json" trong thư mục "Quan ly Spa".
// Máy quầy đọc theo thứ tự, chạy từng phiếu, đồng bộ lại dữ liệu (kèm danh sách phiếu đã xử lý), rồi xoá file phiếu.
const OP_PREFIX = 'cho-xu-ly-';
let polling = false;
async function pollQueue(apply) {
  if (polling || !getSetting('gd_refresh_token')) return 0;
  polling = true;
  try {
    const folder = await ensureFolder();
    const search = encodeURIComponent(`'${folder}' in parents and name contains '${OP_PREFIX}' and trashed=false`);
    const r = await (await gfetch(`${DRIVE}/files?q=${search}&pageSize=200&fields=files(id,name)`)).json();
    const files = (r.files || []).filter((f) => f.name.startsWith(OP_PREFIX)).sort((a, b) => a.name.localeCompare(b.name));
    if (!files.length) return 0;
    for (const f of files) {
      let op;
      try { op = await (await gfetch(`${DRIVE}/files/${f.id}?alt=media`)).json(); }
      catch (e) { op = { id: f.name, bad: 'Không đọc được phiếu: ' + e.message }; }
      apply(op);
    }
    await syncNow();
    for (const f of files) await gfetch(`${DRIVE}/files/${f.id}`, { method: 'DELETE', allowFail: true });
    return files.length;
  } finally { polling = false; }
}

module.exports = { pollQueue, status, saveConfig, authUrl, callback, syncNow, listBackups, restore, disconnect, startAutoSync, GoogleError };
