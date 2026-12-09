// Bản web dùng từ xa (điện thoại, máy ở nhà):
// 1. Đăng nhập Google → tải bản dữ liệu mới nhất máy quầy đã đồng bộ lên Google Drive → mở bằng SQLite trong trình duyệt.
// 2. Mỗi thao tác (lập hoá đơn, sửa khách, hoàn thẻ, lập phiếu…) chạy ngay trên dữ liệu trong trình duyệt để thấy kết quả,
//    đồng thời được gửi thành một "phiếu chờ" (file nhỏ) lên Google Drive.
// 3. Máy quầy kiểm tra Drive mỗi phút, chạy phiếu bằng chính chức năng ở quầy (mã hoá đơn chính thức do máy quầy cấp),
//    rồi đồng bộ lại. Nhờ vậy hai bên không bao giờ ghi đè dữ liệu của nhau.
// Dữ liệu chỉ đi giữa Google Drive và trình duyệt này, không qua máy chủ nào khác.
import { state, esc, icon, toast, money, BANKS, reloadData, openModal } from './core.js';
import { renderPos } from './views/pos.js';
import { renderAppointments } from './views/appointments.js';
import { renderCustomers, renderCustomer } from './views/customers.js';
import { renderInvoices } from './views/invoices.js';
import { renderItems } from './views/items.js';
import { renderCashbook } from './views/cashbook.js';
import { renderReports } from './views/reports.js';
import { renderStaff } from './views/staff.js';
import { renderExport, renderKiotvietExport } from './views/export.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FILE_NAME = 'spa-moi-nhat.db';
const FOLDER_NAME = 'Quan ly Spa';
const OP_PREFIX = 'cho-xu-ly-';
const app = document.getElementById('app');
let uploadOpImpl = null;
const web = {
  token: '', exp: 0, email: '', file: null, folderId: '', SQL: null, db: null, Q: null, A: null,
  maxIds: {}, l2t: {}, t2l: {}, pending: [], failed: [],
};

state.readOnly = false;
state.token = 'web';

const clientId = () => (window.SPA_WEB_CLIENT_ID || localStorage.getItem('spa_web_client_id') || '').trim();

// ---------- Màn hình ban đầu ----------
function screen(html) { app.innerHTML = `<div class="center"><div class="card">${html}</div></div>`; }

function renderSetup() {
  screen(`<div class="brand-logo" style="margin-bottom:12px">S</div><h1>Quản lý Spa từ xa</h1>
    <p class="muted" style="margin-top:0">Lần đầu dùng trên máy này: dán <b>Client ID loại Web application</b> trong Google Cloud.</p>
    <label class="field">Web Client ID<input id="cid" placeholder="…apps.googleusercontent.com"></label>
    <button class="btn-primary" id="save" style="width:100%;margin-top:12px">Lưu</button>`);
  app.querySelector('#save').onclick = () => {
    const v = app.querySelector('#cid').value.trim();
    if (!/\.apps\.googleusercontent\.com$/.test(v)) return toast('Client ID phải kết thúc bằng .apps.googleusercontent.com', 'error');
    localStorage.setItem('spa_web_client_id', v);
    renderLogin();
  };
}

function renderLogin(msg = '') {
  const remembered = localStorage.getItem('spa_web_email') || '';
  screen(`<div class="brand-logo" style="margin-bottom:12px">S</div><h1>Quản lý Spa từ xa</h1>
    <p class="muted" style="margin-top:0">Đăng nhập Gmail của spa để bán hàng, xem và sửa dữ liệu khi không ở quầy. Thao tác của bạn được gửi về máy quầy qua Google Drive (khoảng 1 phút).</p>
    ${msg ? `<p class="danger strong">${esc(msg)}</p>` : ''}
    <button class="btn-primary btn-lg" id="go" style="width:100%">${remembered ? `Tiếp tục với ${esc(remembered)}` : 'Đăng nhập Google'}</button>
    ${remembered ? '<button class="btn-sm" id="other" style="width:100%;margin-top:8px">Dùng tài khoản Google khác</button>' : '<p class="small muted" style="margin-bottom:0">Ở màn hình Google hỏi quyền, nhớ tích ô Google Drive.</p>'}`);
  app.querySelector('#go').onclick = () => signIn(false).then(load).catch((e) => renderLogin(e.message));
  const other = app.querySelector('#other');
  if (other) other.onclick = () => { localStorage.removeItem('spa_web_email'); signIn(true).then(load).catch((e) => renderLogin(e.message)); };
}

// Google chỉ cho trang web giữ đăng nhập 1 giờ. Hết giờ thì hỏi gia hạn bằng một cú bấm, thao tác đang làm vẫn được gửi tiếp.
let renewing = null;
function renewSession() {
  if (renewing) return renewing;
  renewing = new Promise((resolve, reject) => {
    const who = localStorage.getItem('spa_web_email') || web.email || '';
    openModal({
      title: 'Gia hạn đăng nhập Google',
      body: `<p style="margin-top:0">Google chỉ cho trang web giữ đăng nhập 1 giờ. Bấm <b>Tiếp tục</b> để gia hạn${who ? ` với <b>${esc(who)}</b>` : ''}; việc bạn đang làm sẽ được gửi tiếp, không mất.</p>`,
      foot: '<button data-no>Để sau</button><button class="btn-primary" data-yes>Tiếp tục</button>',
      onOpen: (el, close) => {
        el.querySelector('[data-yes]').onclick = () => signIn(false).then(() => { close(); resolve(); }).catch((e) => toast(e.message, 'error'));
        el.querySelector('[data-no]').onclick = () => { close(); reject(new Error('Chưa gia hạn đăng nhập Google nên thao tác vừa rồi chưa được gửi.')); };
      },
    });
  }).finally(() => { renewing = null; });
  return renewing;
}

// ---------- Google ----------
function signIn(chooseAccount = false) {
  return new Promise((resolve, reject) => {
    if (!window.google || !google.accounts || !google.accounts.oauth2) return reject(new Error('Chưa tải được thư viện đăng nhập Google. Kiểm tra mạng rồi tải lại trang.'));
    const tc = google.accounts.oauth2.initTokenClient({
      client_id: clientId(),
      scope: SCOPE,
      hint: localStorage.getItem('spa_web_email') || ((window.SPA_ALLOWED_EMAILS || []).length === 1 ? window.SPA_ALLOWED_EMAILS[0] : undefined),
      callback: (r) => {
        if (r.error) return reject(new Error('Google báo: ' + (r.error_description || r.error)));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return reject(new Error('Chưa tích ô cho phép Google Drive. Bấm đăng nhập lại và tích ô đó.'));
        web.token = r.access_token;
        web.exp = Date.now() + (Number(r.expires_in) - 60) * 1000;
        localStorage.setItem('spa_web_token', JSON.stringify({ t: web.token, e: web.exp }));
        resolve();
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'Bạn đã đóng cửa sổ đăng nhập' : 'Không mở được cửa sổ đăng nhập Google: ' + (e.message || e.type))),
    });
    // Đã đăng nhập trước đó: prompt '' để Google không hỏi lại (cửa sổ chỉ chớp rồi đóng)
    tc.requestAccessToken({ prompt: chooseAccount ? 'select_account' : localStorage.getItem('spa_web_email') ? '' : 'consent' });
  });
}

async function gfetch(url, opts = {}, retried = false) {
  if (!web.token || Date.now() > web.exp) await renewSession();
  const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + web.token } });
  if (r.status === 401 && !retried) { localStorage.removeItem('spa_web_token'); web.exp = 0; await renewSession(); return gfetch(url, opts, true); }
  if (!r.ok) {
    let m = ''; try { m = (await r.json()).error.message; } catch {}
    throw new Error(`Google Drive báo lỗi (${r.status}): ${m}`);
  }
  return r;
}

// ---------- Tải và mở dữ liệu ----------
async function load() {
  screen('<h1>Đang tải dữ liệu…</h1><p class="muted" id="st">Tìm bản đồng bộ mới nhất trên Google Drive</p>');
  const st = (t) => { const el = document.getElementById('st'); if (el) el.textContent = t; };
  try {
    const about = await (await gfetch(`${DRIVE}/about?fields=user(emailAddress)`)).json();
    web.email = about.user ? about.user.emailAddress : '';
    if (web.email) localStorage.setItem('spa_web_email', web.email);
    const allowed = (window.SPA_ALLOWED_EMAILS || []).map((e) => e.toLowerCase());
    if (allowed.length && !allowed.includes(web.email.toLowerCase())) {
      const who = web.email;
      signOut(`Tài khoản ${who || 'này'} không được phép. Hãy đăng nhập bằng ${window.SPA_ALLOWED_EMAILS.join(', ')}.`, true);
      return;
    }
    const fsearch = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
    const folders = await (await gfetch(`${DRIVE}/files?q=${fsearch}&fields=files(id)`)).json();
    web.folderId = folders.files && folders.files[0] ? folders.files[0].id : '';
    // Lấy danh sách phiếu chờ TRƯỚC khi tải dữ liệu: phiếu nào máy quầy đã xử lý sẽ có trong dữ liệu tải về và được bỏ qua
    const ops = await listPendingOps();
    const search = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
    const list = await (await gfetch(`${DRIVE}/files?q=${search}&orderBy=modifiedTime desc&pageSize=5&fields=files(id,name,modifiedTime,size)`)).json();
    web.file = (list.files || [])[0];
    if (!web.file || !web.folderId) throw new Error('Chưa thấy dữ liệu của app trên Google Drive của tài khoản này. Trên máy quầy, vào Thiết lập → Đồng bộ Google Drive → Đồng bộ ngay, rồi tải lại trang này.');
    st(`Đang tải ${(Number(web.file.size || 0) / 1048576).toFixed(1)} MB…`);
    const buf = new Uint8Array(await (await gfetch(`${DRIVE}/files/${web.file.id}?alt=media`)).arrayBuffer());
    st('Đang mở dữ liệu…');
    await openBuffer(buf, ops);
  } catch (e) { renderLogin(e.message); }
}

async function listPendingOps() {
  if (!web.folderId) return [];
  const search = encodeURIComponent(`'${web.folderId}' in parents and name contains '${OP_PREFIX}' and trashed=false`);
  const r = await (await gfetch(`${DRIVE}/files?q=${search}&pageSize=200&fields=files(id,name)`)).json();
  const files = (r.files || []).filter((f) => f.name.startsWith(OP_PREFIX)).sort((a, b) => a.name.localeCompare(b.name));
  const ops = [];
  for (const f of files) { try { ops.push(await (await gfetch(`${DRIVE}/files/${f.id}?alt=media`)).json()); } catch {} }
  return ops;
}

function q(sql, ...args) {
  const stmt = web.db.prepare(sql);
  try {
    stmt.bind(args.map((a) => (a === undefined ? null : a)));
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    return rows;
  } finally { stmt.free(); }
}
const one = (sql, ...args) => q(sql, ...args)[0];
function run(sql, ...args) {
  web.db.run(sql, args.map((a) => (a === undefined ? null : a)));
  return { changes: web.db.getRowsModified(), lastInsertRowid: one('SELECT last_insert_rowid() AS id').id };
}
function tx(fn) {
  web.db.exec('BEGIN');
  try { const r = fn(); web.db.exec('COMMIT'); return r; } catch (e) { web.db.exec('ROLLBACK'); throw e; }
}
function now() {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
function nextCode(table, prefix) {
  let max = 0;
  for (const r of q(`SELECT ma FROM ${table} WHERE ma LIKE ?`, prefix + '%')) { const n = Number(r.ma.slice(prefix.length)); if (Number.isFinite(n) && n > max) max = n; }
  return prefix + String(max + 1).padStart(6, '0');
}
const TABLES = ['khach_hang', 'hang_hoa', 'nhan_vien', 'the_lieu_trinh', 'hoa_don', 'lich_hen'];

async function openBuffer(buf, ops = []) {
  if (buf[18] === 2) { buf[18] = 1; buf[19] = 1; } // file ở chế độ WAL: chuyển sang chế độ thường để mở trong trình duyệt
  web.SQL = web.SQL || await initSqlJs({ locateFile: (f) => 'vendor/' + f });
  if (web.db) web.db.close();
  web.db = new web.SQL.Database(buf);
  try { web.db.create_function('kd', (s) => (s == null ? null : String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase())); } catch { /* tìm có dấu như trước */ }
  web.Q = makeSpaQueries({ q, one, notFound: (m) => new Error(m) });
  // Máy quầy bản trước 0.5.0 chưa có lịch hẹn: vẫn xem được (bảng trống) nhưng chưa đặt lịch từ xa được
  web.apptSupported = !!one("SELECT 1 AS x FROM sqlite_master WHERE type='table' AND name='lich_hen'");
  web.A = makeSpaActions({ q, one, run, tx, now, nextCode, Q: web.Q, fail: (_s, m) => new Error(m) });
  // Máy quầy chạy bản cũ (chưa có hàng chờ) thì chưa nhận được thao tác từ xa
  web.queueSupported = !!one("SELECT 1 AS x FROM sqlite_master WHERE type='table' AND name='hang_cho_da_xu_ly'");
  web.maxIds = Object.fromEntries(TABLES.map((t) => [t, one(`SELECT COALESCE(MAX(id),0) AS m FROM ${t}`).m]));
  web.l2t = Object.fromEntries(TABLES.map((t) => [t, {}]));
  web.t2l = {};
  web.pending = [];
  // Áp lại các phiếu máy quầy chưa nhận, để màn hình hiện đúng những gì đã làm trên điện thoại
  const doneIds = new Set(web.queueSupported ? q('SELECT op_id FROM hang_cho_da_xu_ly').map((r) => r.op_id) : []);
  for (const op of ops) {
    if (doneIds.has(op.id)) continue;
    web.pending.push(op);
    try { applyLocal(op.path, fromTmp(op.body || {}), op, true); } catch (e) { console.warn('Không áp lại được phiếu', op.desc, e.message); }
  }
  const since = new Date(Date.now() - 7 * 864e5);
  web.failed = (web.queueSupported ? q('SELECT * FROM hang_cho_da_xu_ly WHERE loi IS NOT NULL ORDER BY thoi_gian DESC LIMIT 50') : [])
    .filter((r) => new Date(r.thoi_gian.replace(' ', 'T')) > since);
  state.transport = router;
  const owner = one("SELECT id FROM nhan_vien WHERE vai_tro='chu' ORDER BY dang_lam DESC, id LIMIT 1");
  state.user = { id: owner ? owner.id : null, ten: web.email || 'Chủ spa', vai_tro: 'chu' };
  state.data = await router('/api/bootstrap');
  shell();
  route();
}

// ---------- Đọc dữ liệu ----------
async function router(path, body) {
  if (body !== undefined) return write(path, body);
  const u = new URL(path, location.href), p = u.searchParams;
  const [, , res, id, sub] = u.pathname.split('/');
  const Q = web.Q;
  switch (res) {
    case 'bootstrap': return { ...Q.bootstrap(), lan: [], version: 'web' };
    case 'customers': return id ? Q.getCustomer(id) : Q.listCustomers(p);
    case 'appointments': return id ? Q.getAppointment(id) : Q.listAppointments(p);
    case 'invoices': return id ? Q.getInvoice(id) : Q.listInvoices(p);
    case 'items': return Q.listItems();
    case 'cashbook': return Q.cashbook(p);
    case 'report': return Q.report(p);
    case 'analytics': return Q.analytics(p);
    case 'export': return Q.exportRows(p);
    case 'export-kiotviet': return Q.kiotvietRows(p);
    case 'staff-report': return Q.staffReport(p);
    case 'staff': if (sub === 'detail') return Q.staffDetail(id, p); break;
    case 'commission-rules': return Q.getRules();
  }
  throw new Error('Bản từ xa không có chức năng này');
}

// ---------- Ghi dữ liệu: chạy ngay trong trình duyệt + gửi phiếu chờ ----------
const WRITES = [
  [/^\/api\/customers$/, 'saveCustomer', 'khach_hang'],
  [/^\/api\/appointments$/, 'saveAppointment', 'lich_hen'],
  [/^\/api\/customers\/([^/]+)\/pay-debt$/, 'payDebt'],
  [/^\/api\/invoices$/, 'createInvoice'],
  [/^\/api\/invoices\/([^/]+)\/cancel$/, 'cancelInvoice'],
  [/^\/api\/cards\/([^/]+)\/refund$/, 'refundCard'],
  [/^\/api\/items$/, 'saveItem', 'hang_hoa'],
  [/^\/api\/cashbook$/, 'addVoucher'],
  [/^\/api\/staff$/, 'saveStaff', 'nhan_vien'],
  [/^\/api\/commission-rules$/, 'saveRules'],
  [/^\/api\/settings$/, 'saveSettings'],
];
const PATH_TABLE = { customers: 'khach_hang', invoices: 'hoa_don', cards: 'the_lieu_trinh', appointments: 'lich_hen' };
const FIELD_TABLE = { khach_id: 'khach_hang', hang_hoa_id: 'hang_hoa', dich_vu_id: 'hang_hoa', tu_van_id: 'nhan_vien', ktv_ids: 'nhan_vien', nhan_vien_id: 'nhan_vien', the_id: 'the_lieu_trinh', lich_hen_id: 'lich_hen' };
const WAIT = 'vừa tạo trên điện thoại, máy quầy chưa nhận. Chờ khoảng 1 phút, bấm "Tải bản mới nhất" rồi làm tiếp.';
const WAIT_MSG = { the_lieu_trinh: 'Thẻ liệu trình này ' + WAIT, hoa_don: 'Hoá đơn này ' + WAIT, khach_hang: 'Khách này ' + WAIT, hang_hoa: 'Mục này ' + WAIT, nhan_vien: 'Nhân viên này ' + WAIT, lich_hen: 'Lịch hẹn này ' + WAIT };

// Mã trong trình duyệt → mã gửi cho máy quầy (dữ liệu mới tạo trên điện thoại dùng mã tạm "tmp:…")
function toTmp(table, v) {
  if (v === null || v === undefined || v === '') return v;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= (web.maxIds[table] || 0)) return v;
  const t = web.l2t[table] && web.l2t[table][n];
  if (t) return t;
  throw new Error(WAIT_MSG[table] || WAIT);
}
function walkToTmp(obj, tableOfId) {
  if (Array.isArray(obj)) return obj.map((x) => walkToTmp(x));
  if (!obj || typeof obj !== 'object') return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'id' && tableOfId) out[k] = toTmp(tableOfId, v);
    else if (FIELD_TABLE[k]) out[k] = Array.isArray(v) ? v.map((x) => toTmp(FIELD_TABLE[k], x)) : toTmp(FIELD_TABLE[k], v);
    else out[k] = typeof v === 'object' ? walkToTmp(v) : v;
  }
  return out;
}
// Mã tạm trong phiếu chờ → mã trong trình duyệt (khi áp lại phiếu sau khi tải trang)
function fromTmp(v) {
  if (typeof v === 'string' && v.startsWith('tmp:')) {
    if (!(v in web.t2l)) throw new Error('Phiếu phụ thuộc phiếu khác chưa áp được');
    return web.t2l[v];
  }
  if (Array.isArray(v)) return v.map(fromTmp);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fromTmp(x)]));
  return v;
}

function findWrite(path) {
  for (const [re, fn, creates] of WRITES) { const m = path.match(re); if (m) return { fn, creates, param: m[1] }; }
  return null;
}

// Chạy thao tác trên dữ liệu trong trình duyệt bằng đúng hàm của máy quầy
function applyLocal(path, body, op, replay = false) {
  const w = findWrite(path);
  if (!w) throw new Error('Chức năng này chỉ làm được trên máy quầy');
  const param = w.param !== undefined ? fromTmp(decodeURIComponent(w.param)) : undefined;
  const user = { ...state.user, ten: `${web.email || 'Điện thoại'} (từ xa)` };
  const result = web.A[w.fn]({ query: new URLSearchParams() }, user, { id: param }, JSON.parse(JSON.stringify(body)));
  if (op && op.creates && result && result.id) {
    web.t2l[op.creates] = result.id;
    web.l2t[w.creates][result.id] = op.creates;
  }
  if (!replay && result && typeof result === 'object' && result.ma) result.ma_tam = true;
  return result;
}

function describe(path, body, result) {
  const kh = body.khach_id ? one('SELECT ten FROM khach_hang WHERE id=?', body.khach_id) : null;
  if (path === '/api/invoices') return `Hoá đơn ${money(result && result.khach_can_tra)}đ – ${kh ? kh.ten : 'Khách lẻ'}`;
  if (path === '/api/customers') return (body.id ? 'Sửa khách ' : 'Thêm khách ') + (body.ten || '');
  if (path === '/api/appointments') {
    const who = (result && result.khach_ten) || (body.khach_moi && (body.khach_moi.ten || body.khach_moi.sdt)) || '';
    if (body.trang_thai && Object.keys(body).length === 2) return `Lịch hẹn ${who}: ${({ huy: 'huỷ', khong_den: 'không đến', dat: 'đặt lại', da_den: 'đã đến' })[body.trang_thai] || body.trang_thai}`;
    return `${body.id ? 'Sửa lịch hẹn' : 'Đặt lịch'} ${who} ${String(body.thoi_gian || '').slice(11, 16)} ${String(body.thoi_gian || '').slice(8, 10)}/${String(body.thoi_gian || '').slice(5, 7)}`;
  }
  if (path.endsWith('/pay-debt')) return `Thu nợ ${money(body.so_tien)}đ`;
  if (path.endsWith('/cancel')) return 'Huỷ hoá đơn: ' + (body.ly_do || '');
  if (path.endsWith('/refund')) return (body.kieu === 'huy' ? 'Huỷ thẻ: ' : 'Hoàn thẻ: ') + (body.ly_do || '');
  if (path === '/api/items') return (body.id ? 'Sửa ' : 'Thêm ') + (body.ten || 'hàng hoá');
  if (path === '/api/cashbook') return `Phiếu ${body.loai === 'chi' ? 'chi' : 'thu'} ${money(body.so_tien)}đ – ${body.danh_muc || ''}`;
  if (path === '/api/staff') return 'Nhân viên ' + (body.ten || '');
  if (path === '/api/commission-rules') return 'Sửa mức hoa hồng';
  if (path === '/api/settings') return 'Sửa thông tin spa / tài khoản ngân hàng';
  return path;
}

async function uploadOp(op) {
  if (uploadOpImpl) return uploadOpImpl(op); // chỉ dùng khi kiểm thử
  if (!web.folderId) throw new Error('Không tìm thấy thư mục "Quan ly Spa" trên Google Drive');
  const boundary = 'spa' + Math.random().toString(36).slice(2);
  const meta = { name: `${OP_PREFIX}${String(Date.now()).padStart(13, '0')}-${op.id.slice(0, 8)}.json`, parents: [web.folderId], mimeType: 'application/json' };
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`
    + `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(op)}\r\n--${boundary}--`;
  await gfetch(`${UPLOAD}/files?uploadType=multipart&fields=id`, { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body });
}

async function write(path, body) {
  if (!web.queueSupported) throw new Error('App ở máy quầy đang là bản cũ, chưa nhận được thao tác từ xa. Hãy cài bản mới (0.3.0 trở lên) trên máy quầy, bấm Đồng bộ ngay, rồi tải lại trang này.');
  const w = findWrite(path);
  if (!w) throw new Error('Chức năng này chỉ làm được trên máy quầy');
  if (path === '/api/staff' && body.ma_pin) throw new Error('Đổi mã PIN chỉ làm được trên máy quầy');
  if ((path === '/api/appointments' || body.lich_hen_id) && !web.apptSupported) throw new Error('App ở máy quầy chưa có Lịch hẹn. Hãy cài bản mới (0.5.0 trở lên) trên máy quầy, bấm Đồng bộ ngay, rồi tải lại trang này.');
  // Chuẩn bị phiếu gửi máy quầy (đổi mã dữ liệu mới tạo trên điện thoại thành mã tạm)
  const sendPath = path.replace(/\/api\/(customers|invoices|cards)\/([^/]+)/, (all, res, id) => `/api/${res}/${encodeURIComponent(toTmp(PATH_TABLE[res], id))}`);
  const tableOfId = w.creates && body.id ? w.creates : null;
  const sendBody = walkToTmp(body, tableOfId);
  const op = { id: crypto.randomUUID(), ts: new Date().toISOString(), method: 'POST', path: sendPath, body: sendBody, by: web.email };
  if (w.creates && !body.id) op.creates = 'tmp:' + op.id;
  // Chạy thử trên trình duyệt; nếu gửi Drive lỗi thì trả dữ liệu về như cũ
  const backup = web.db.export();
  let result;
  try {
    result = applyLocal(path, body, op);
    op.desc = describe(path, body, result);
    await uploadOp(op);
  } catch (e) {
    if (result !== undefined) {
      web.db.close(); web.db = new web.SQL.Database(backup);
      try { web.db.create_function('kd', (s) => (s == null ? null : String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase())); } catch { /* */ }
      if (op.creates) { delete web.t2l[op.creates]; if (result && result.id) delete web.l2t[w.creates][result.id]; }
    }
    throw e;
  }
  web.pending.push(op);
  updateBar();
  toast('Đã lưu. Máy quầy sẽ nhận trong khoảng 1 phút.');
  return result;
}

function signOut(msg = '', forget = false) {
  if (web.token && window.google && google.accounts) google.accounts.oauth2.revoke(web.token, () => {});
  web.token = ''; web.exp = 0; localStorage.removeItem('spa_web_token'); if (forget) localStorage.removeItem('spa_web_email'); state.transport = null;
  renderLogin(msg);
}

// ---------- Thiết lập trên bản web ----------
async function renderWebSettings(view) {
  const s = state.data.settings;
  const f = (k, label, ph = '') => `<label class="field">${label}<input data-k="${k}" value="${esc(s[k] || '')}" placeholder="${esc(ph)}"></label>`;
  const when = web.file ? new Date(web.file.modifiedTime).toLocaleString('vi-VN') : '?';
  const left = web.exp ? Math.max(0, Math.round((web.exp - Date.now()) / 60000)) : 0;
  view.innerHTML = `<div class="page-head"><h1>Thiết lập</h1></div>
    <div class="cols"><div class="main stack">
      <section class="card"><h2>Tài khoản Google (Gmail)</h2>
        <div class="spread" style="flex-wrap:wrap;gap:10px"><div><span class="badge ok">Đã kết nối</span> <b>${esc(web.email || '')}</b>
          <div class="small muted" style="margin-top:4px">Dữ liệu máy quầy đồng bộ lúc ${esc(when)} · thư mục "Quan ly Spa" trên Google Drive</div>
          <div class="small muted">Phiên đăng nhập còn khoảng ${left} phút (Google giới hạn 1 giờ cho trang web).</div></div>
          <div class="row"><button id="w-reload">Tải bản mới nhất</button><button id="w-switch">Đổi tài khoản Google</button><button class="btn-danger" id="w-out">Đăng xuất</button></div></div>
        ${web.queueSupported ? '' : '<p class="danger small strong" style="margin-bottom:0">Máy quầy đang chạy bản cũ nên chỉ xem được. Cài bản mới trên máy quầy để sửa được từ xa.</p>'}</section>
      <section class="card"><h2>Thông tin in trên bill</h2><div class="form-grid">
        ${f('ten_spa', 'Tên spa', 'Ví dụ: Kim Yeon Beauty')}${f('sdt', 'Số điện thoại')}${f('dia_chi', 'Địa chỉ')}${f('loi_cam_on', 'Lời cảm ơn cuối bill', 'Cảm ơn quý khách, hẹn gặp lại!')}</div></section>
      <section class="card"><h2>Tài khoản nhận chuyển khoản (tạo mã QR)</h2><div class="form-grid">
        <label class="field">Ngân hàng<select data-k="ngan_hang"><option value="">— Chọn —</option>${BANKS.map(([c, n]) => `<option value="${c}" ${s.ngan_hang === c ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        ${f('so_tai_khoan', 'Số tài khoản')}${f('chu_tai_khoan', 'Tên chủ tài khoản', 'VIẾT HOA KHÔNG DẤU')}</div>
        <label class="row small" style="gap:8px;margin-top:12px"><input type="checkbox" id="qrbill" ${s.in_qr_bill !== '0' ? 'checked' : ''} style="height:auto">In mã QR chuyển khoản trên bill</label></section>
      <div><button class="btn-primary btn-lg" id="w-save">Lưu thiết lập</button></div>
      <section class="card" id="export"></section>
      <section class="card" id="export-kv"></section>
    </div>
    <aside class="side stack">
      <section class="card"><h2>Bản sao toàn bộ dữ liệu</h2>
        <p class="small" style="margin-top:0">Tải về một file <code>.db</code> chứa toàn bộ dữ liệu đang xem (kể cả thao tác chờ máy quầy nhận). Dùng để lưu trữ riêng; khôi phục vào app máy quầy bằng Google Drive.</p>
        <button id="w-db">${icon('download')}Tải file dữ liệu</button></section>
      <section class="card"><h2>Chỉ làm được ở máy quầy</h2>
        <ul class="small" style="margin:0;padding-left:18px;line-height:1.7">
          <li>Nhập dữ liệu từ KiotViet</li><li>Kết nối, đồng bộ, khôi phục Google Drive của máy quầy</li>
          <li>Sao lưu vào ổ USB / thư mục khác</li><li>Đổi mã PIN nhân viên</li></ul></section>
    </aside></div>`;
  renderExport(view.querySelector('#export'));
  renderKiotvietExport(view.querySelector('#export-kv'));
  view.querySelector('#w-reload').onclick = () => load();
  view.querySelector('#w-out').onclick = () => signOut();
  view.querySelector('#w-switch').onclick = () => {
    signOut();
    signIn(true).then(load).catch((e) => renderLogin(e.message));
  };
  view.querySelector('#w-save').onclick = async () => {
    const body = {};
    view.querySelectorAll('[data-k]').forEach((el) => { body[el.dataset.k] = el.value; });
    body.in_qr_bill = view.querySelector('#qrbill').checked ? '1' : '0';
    try {
      await router('/api/settings', body);
      await reloadData();
      const name = state.data.settings.ten_spa || 'Spa của bạn';
      document.querySelector('.brand-name').textContent = name;
      document.querySelector('.brand-logo').textContent = name.trim()[0].toUpperCase();
    } catch (e) { toast(e.message, 'error'); }
  };
  view.querySelector('#w-db').onclick = () => {
    const copy = new web.SQL.Database(web.db.export());
    try {
      copy.run("DELETE FROM cai_dat WHERE khoa LIKE 'gd\\_%' ESCAPE '\\'"); // bỏ khoá bí mật Google của máy quầy
      const blob = new Blob([copy.export()], { type: 'application/octet-stream' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `spa-${new Date().toISOString().slice(0, 10)}.db`;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } finally { copy.close(); }
  };
}

// ---------- Menu và điều hướng ----------
const MENU = [
  ['ban-hang', 'Bán hàng', 'cart', renderPos],
  ['lich-hen', 'Lịch hẹn', 'calendar', renderAppointments],
  ['hoa-don', 'Hoá đơn', 'receipt', renderInvoices],
  ['khach-hang', 'Khách hàng', 'users', renderCustomers],
  ['hang-hoa', 'Dịch vụ & hàng hoá', 'box', renderItems],
  ['so-quy', 'Sổ quỹ thu – chi', 'wallet', renderCashbook],
  ['bao-cao', 'Tổng quan & báo cáo', 'chart', renderReports],
  ['nhan-vien', 'Nhân viên & hoa hồng', 'staff', renderStaff],
  ['thiet-lap', 'Thiết lập', 'gear', renderWebSettings],
];

function shell() {
  const s = state.data.settings;
  app.innerHTML = `<div class="layout">
    <aside class="sidebar">
      <div class="brand"><div class="brand-logo">${esc((s.ten_spa || 'S').trim()[0].toUpperCase())}</div>
        <div><div class="brand-name">${esc(s.ten_spa || 'Spa của bạn')}</div><div class="small muted">Dùng từ xa</div></div></div>
      <nav class="nav" aria-label="Menu chính">${MENU.map(([k, l, i]) => `<a href="#/${k}" data-k="${k}">${icon(i)}${l}</a>`).join('')}</nav>
      <div class="sidebar-foot"><button class="btn-sm" id="out" style="width:100%">${icon('logout', 16)}Đăng xuất</button></div>
    </aside>
    <main class="content"><div class="web-bar" id="bar"></div><div id="view"></div></main></div>`;
  app.querySelector('#out').onclick = () => signOut();
  updateBar();
}

function updateBar() {
  const bar = document.getElementById('bar');
  if (!bar) return;
  const when = web.file ? new Date(web.file.modifiedTime) : null;
  bar.innerHTML = `<span>Dữ liệu máy quầy lúc <b>${when ? when.toLocaleString('vi-VN') : '?'}</b>
      ${web.queueSupported ? '' : ' · <b class="danger">Máy quầy đang chạy bản cũ: chỉ xem được, chưa sửa được từ xa</b>'}
      ${web.pending.length ? ` · <b>${web.pending.length}</b> thao tác chờ máy quầy nhận` : ''}
      ${web.failed.length ? ` · <a href="#" id="fails" class="danger strong">${web.failed.length} thao tác bị máy quầy từ chối</a>` : ''}</span>
    <button class="btn-sm" id="reload">Tải bản mới nhất</button>`;
  bar.querySelector('#reload').onclick = () => load();
  const f = bar.querySelector('#fails');
  if (f) f.onclick = async (e) => {
    e.preventDefault();
    const { openModal } = await import('./core.js');
    openModal({ title: 'Thao tác bị máy quầy từ chối (7 ngày gần nhất)', wide: true,
      body: `<p class="small" style="margin:0">Các thao tác này không được ghi vào dữ liệu. Hãy kiểm tra và làm lại nếu cần.</p>
        <div class="table-wrap"><table><thead><tr><th>Lúc</th><th>Thao tác</th><th>Lý do</th></tr></thead><tbody>
        ${web.failed.map((r) => `<tr><td>${esc(r.thoi_gian)}</td><td>${esc(r.mo_ta || '')}</td><td class="danger">${esc(r.loi)}</td></tr>`).join('')}</tbody></table></div>` });
  };
}

async function route() {
  if (!web.db) return;
  const [, key = 'ban-hang', id] = location.hash.replace(/^#/, '').split('/');
  const m = MENU.find((x) => x[0] === key);
  if (!m) { location.hash = '#/ban-hang'; return; }
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.k === key));
  const view = document.getElementById('view');
  view.innerHTML = '<div class="empty">Đang tải…</div>';
  try {
    if (key === 'khach-hang' && id) await renderCustomer(view, Number(id));
    else if (key === 'ban-hang' && id) await renderPos(view, Number(id));
    else await m[3](view);
  } catch (e) { view.innerHTML = `<div class="card empty">${esc(e.message)}</div>`; }
}
window.addEventListener('hashchange', route);

// ---------- Khởi động ----------
(function start() {
  if (!clientId()) return renderSetup();
  try {
    const saved = JSON.parse(localStorage.getItem('spa_web_token') || 'null');
    if (saved && saved.e > Date.now()) { web.token = saved.t; web.exp = saved.e; return load(); }
  } catch {}
  renderLogin();
})();

// Dùng khi kiểm thử: mở thẳng một file dữ liệu và danh sách phiếu chờ, không qua Google
window.__spaOpenBuffer = (buf, when, ops = []) => { web.file = { modifiedTime: when || new Date().toISOString() }; return openBuffer(buf, ops); };
window.__spaTest = { web, setUpload: (fn) => { uploadOpImpl = fn; } };
