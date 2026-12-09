// Các chức năng của app (API). Mỗi hàm nhận (req, user, params, body) và trả về dữ liệu JSON.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { db, DB_FILE, DATA_DIR, now, tx, getSetting, setSetting, nextCode } = require('./db');
const { importFiles } = require('./import-kiotviet');
const google = require('./google');
const makeQueries = require('./queries');
const makeActions = require('./actions');

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg) => { throw new HttpError(400, msg); };
const int = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : 0; };
const q = (sql, ...a) => db.prepare(sql).all(...a);
const one = (sql, ...a) => db.prepare(sql).get(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
const Q = makeQueries({ q, one, notFound: (msg) => new HttpError(404, msg) });
const A = makeActions({ q, one, run, tx, now, nextCode, Q, fail: (status, msg) => new HttpError(status, msg) });
const { saveCustomer, payDebt, createInvoice, cancelInvoice, refundCard, saveItem, addVoucher, saveStaff, saveRules, saveAppointment } = A;

// ---------- Đăng nhập ----------
const sessions = new Map();
function login(_req, _u, _p, b) {
  const pin = String(b.pin || '').trim();
  if (!pin) bad('Nhập mã PIN');
  const u = one("SELECT id, ten, vai_tro FROM nhan_vien WHERE ma_pin=? AND dang_lam=1 AND vai_tro IN ('chu','thu_ngan')", pin);
  if (!u) throw new HttpError(401, 'Mã PIN không đúng');
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, { ...u });
  return { token, user: u };
}
function userFromToken(token) { return token ? sessions.get(token) : null; }

// ---------- Dữ liệu dùng chung ----------
// ---------- Đọc dữ liệu (truy vấn nằm trong queries.js) ----------
function bootstrap() {
  return {
    ...Q.bootstrap(),
    // Địa chỉ để máy thứ hai mở app qua wifi
    lan: Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => `http://${i.address}:${process.env.PORT || 3000}`),
    version: require('../package.json').version,
  };
}
const listItems = () => Q.listItems();
const listCustomers = (req) => Q.listCustomers(req.query);
const getCustomer = (_r, _u, p) => Q.getCustomer(p.id);
const getInvoice = (_r, _u, p) => Q.getInvoice(p.id);
const listInvoices = (req) => Q.listInvoices(req.query);
const cashbook = (req) => Q.cashbook(req.query);
const report = (req) => Q.report(req.query);
const staffReport = (req) => Q.staffReport(req.query);
const staffDetail = (req, _u, p) => Q.staffDetail(p.id, req.query);
const getRules = () => Q.getRules();
const analytics = (req) => Q.analytics(req.query);
const exportRows = (req) => Q.exportRows(req.query);
const exportKiotviet = (req) => Q.kiotvietRows(req.query);
const listAppointments = (req) => Q.listAppointments(req.query);
const getAppointment = (_r, _u, p) => Q.getAppointment(p.id);

// ---------- Thiết lập, nhập dữ liệu, sao lưu ----------
const SETTING_KEYS = ['ten_spa', 'dia_chi', 'sdt', 'loi_cam_on', 'ngan_hang', 'so_tai_khoan', 'chu_tai_khoan', 'in_qr_bill', 'thu_muc_sao_luu'];
function saveSettings(_r, _u, _p, b) {
  for (const k of SETTING_KEYS) if (k in b) setSetting(k, String(b[k] ?? '').trim());
  return bootstrap().settings;
}
function doImport(_r, _u, _p, b) {
  const files = (b.files || []).map((f) => ({ name: f.name, buffer: Buffer.from(f.data, 'base64') }));
  if (!files.length) bad('Chưa chọn file');
  return { results: importFiles(files) };
}
function backupNow() {
  const stamp = now().replace(/[: ]/g, '-').slice(0, 16);
  const dirs = [path.join(DATA_DIR, 'sao-luu')];
  const extra = getSetting('thu_muc_sao_luu');
  if (extra) dirs.push(extra);
  const done = [], errors = [];
  for (const dir of dirs) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `spa-${stamp}.db`);
      if (fs.existsSync(file)) fs.unlinkSync(file);
      db.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
      done.push(file);
      const old = fs.readdirSync(dir).filter((f) => /^spa-.*\.db$/.test(f)).sort();
      for (const f of old.slice(0, Math.max(0, old.length - 30))) fs.unlinkSync(path.join(dir, f)); // giữ 30 bản gần nhất
    } catch (e) { errors.push(`${dir}: ${e.message}`); }
  }
  setSetting('sao_luu_cuoi', now());
  return { done, errors };
}
function autoBackup() {
  const last = getSetting('sao_luu_cuoi');
  if (!last || last.slice(0, 10) !== now().slice(0, 10)) {
    const r = backupNow();
    console.log('Sao lưu tự động:', r.done.join(', ') || r.errors.join('; '));
  }
}

// Bảng định tuyến: [phương thức, đường dẫn, hàm, quyền ('all' = mọi người đã đăng nhập, 'chu' = chỉ chủ spa)]
const routes = [
  ['POST', '/api/login', login, 'public'],
  ['GET', '/api/bootstrap', bootstrap, 'all'],
  ['GET', '/api/customers', listCustomers, 'all'],
  ['POST', '/api/customers', saveCustomer, 'all'],
  ['GET', '/api/appointments', listAppointments, 'all'],
  ['GET', '/api/appointments/:id', getAppointment, 'all'],
  ['POST', '/api/appointments', saveAppointment, 'all'],
  ['GET', '/api/customers/:id', getCustomer, 'all'],
  ['POST', '/api/customers/:id/pay-debt', payDebt, 'all'],
  ['POST', '/api/invoices', createInvoice, 'all'],
  ['GET', '/api/invoices', listInvoices, 'all'],
  ['GET', '/api/invoices/:id', getInvoice, 'all'],
  ['POST', '/api/invoices/:id/cancel', cancelInvoice, 'chu'],
  ['POST', '/api/cards/:id/refund', refundCard, 'chu'],
  ['GET', '/api/items', listItems, 'all'],
  ['POST', '/api/items', saveItem, 'chu'],
  ['GET', '/api/cashbook', cashbook, 'all'],
  ['POST', '/api/cashbook', addVoucher, 'all'],
  ['GET', '/api/report', report, 'chu'],
  ['GET', '/api/analytics', analytics, 'chu'],
  ['GET', '/api/export', exportRows, 'chu'],
  ['GET', '/api/export-kiotviet', exportKiotviet, 'chu'],
  ['POST', '/api/staff', saveStaff, 'chu'],
  ['GET', '/api/staff-report', staffReport, 'chu'],
  ['GET', '/api/staff/:id/detail', staffDetail, 'chu'],
  ['GET', '/api/commission-rules', getRules, 'chu'],
  ['POST', '/api/commission-rules', saveRules, 'chu'],
  ['POST', '/api/settings', saveSettings, 'chu'],
  ['POST', '/api/import', doImport, 'chu'],
  ['POST', '/api/backup', backupNow, 'chu'],
  ['POST', '/api/shutdown', () => ({ ok: true, shutdown: true }), 'chu'],
  ['GET', '/api/google/status', () => google.status(), 'chu'],
  ['POST', '/api/google/config', (_r, _u, _p, b) => google.saveConfig(b), 'chu'],
  ['POST', '/api/google/auth-url', () => google.authUrl(), 'chu'],
  ['POST', '/api/google/sync', () => google.syncNow(), 'chu'],
  ['GET', '/api/google/backups', () => google.listBackups(), 'chu'],
  ['POST', '/api/google/restore', (_r, _u, _p, b) => google.restore(String(b.id || '')), 'chu'],
  ['POST', '/api/google/disconnect', () => google.disconnect(), 'chu'],
];

module.exports = { routes, userFromToken, HttpError, autoBackup, DB_FILE };
