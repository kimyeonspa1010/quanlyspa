// Bản web xem từ xa: đăng nhập Google → tải bản dữ liệu mới nhất máy quầy đã đồng bộ lên Google Drive
// → mở bằng SQLite ngay trong trình duyệt → dùng lại các màn hình báo cáo, sổ quỹ, khách hàng… ở chế độ chỉ xem.
// Dữ liệu chỉ đi giữa Google Drive và trình duyệt này, không qua máy chủ nào khác.
import { state, esc, icon, toast, fmtDate } from './core.js';
import { renderCustomers, renderCustomer } from './views/customers.js';
import { renderInvoices } from './views/invoices.js';
import { renderItems } from './views/items.js';
import { renderCashbook } from './views/cashbook.js';
import { renderReports } from './views/reports.js';
import { renderStaff } from './views/staff.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE = 'https://www.googleapis.com/drive/v3';
const FILE_NAME = 'spa-moi-nhat.db';
const app = document.getElementById('app');
const web = { token: '', exp: 0, email: '', file: null, db: null, Q: null };

state.readOnly = true;
state.token = 'web';
document.body.classList.add('readonly');

const clientId = () => (window.SPA_WEB_CLIENT_ID || localStorage.getItem('spa_web_client_id') || '').trim();

// ---------- Màn hình ban đầu ----------
function screen(html) { app.innerHTML = `<div class="center"><div class="card">${html}</div></div>`; }

function renderSetup() {
  screen(`<div class="brand-logo" style="margin-bottom:12px">S</div><h1>Xem dữ liệu spa từ xa</h1>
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
  screen(`<div class="brand-logo" style="margin-bottom:12px">S</div><h1>Xem dữ liệu spa từ xa</h1>
    <p class="muted" style="margin-top:0">Đăng nhập Gmail của spa để xem báo cáo, sổ quỹ, khách hàng. Dữ liệu là bản máy quầy đồng bộ lên Google Drive gần nhất. Chỉ xem, không sửa được.</p>
    ${msg ? `<p class="danger strong">${esc(msg)}</p>` : ''}
    <button class="btn-primary btn-lg" id="go" style="width:100%">Đăng nhập Google</button>
    <p class="small muted" style="margin-bottom:0">Ở màn hình Google hỏi quyền, nhớ tích ô Google Drive.</p>`);
  app.querySelector('#go').onclick = () => signIn().then(load).catch((e) => renderLogin(e.message));
}

// ---------- Google ----------
function signIn() {
  return new Promise((resolve, reject) => {
    if (!window.google || !google.accounts || !google.accounts.oauth2) return reject(new Error('Chưa tải được thư viện đăng nhập Google. Kiểm tra mạng rồi tải lại trang.'));
    const tc = google.accounts.oauth2.initTokenClient({
      client_id: clientId(),
      scope: SCOPE,
      callback: (r) => {
        if (r.error) return reject(new Error('Google báo: ' + (r.error_description || r.error)));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return reject(new Error('Chưa tích ô cho phép Google Drive. Bấm đăng nhập lại và tích ô đó.'));
        web.token = r.access_token;
        web.exp = Date.now() + (Number(r.expires_in) - 60) * 1000;
        sessionStorage.setItem('spa_web_token', JSON.stringify({ t: web.token, e: web.exp }));
        resolve();
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'Bạn đã đóng cửa sổ đăng nhập' : 'Không mở được cửa sổ đăng nhập Google: ' + (e.message || e.type))),
    });
    tc.requestAccessToken();
  });
}

async function gfetch(url) {
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + web.token } });
  if (r.status === 401) { sessionStorage.removeItem('spa_web_token'); throw new Error('Phiên đăng nhập Google đã hết, vui lòng đăng nhập lại'); }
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
    const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
    const list = await (await gfetch(`${DRIVE}/files?q=${q}&orderBy=modifiedTime desc&pageSize=5&fields=files(id,name,modifiedTime,size)`)).json();
    web.file = (list.files || [])[0];
    if (!web.file) throw new Error('Chưa thấy dữ liệu của app trên Google Drive của tài khoản này. Trên máy quầy, vào Thiết lập → Đồng bộ Google Drive → Đồng bộ ngay, rồi tải lại trang này.');
    st(`Đang tải ${(Number(web.file.size || 0) / 1048576).toFixed(1)} MB…`);
    const buf = new Uint8Array(await (await gfetch(`${DRIVE}/files/${web.file.id}?alt=media`)).arrayBuffer());
    if (buf[18] === 2) { buf[18] = 1; buf[19] = 1; } // file sao lưu ở chế độ WAL: chuyển sang chế độ thường để mở trong trình duyệt
    st('Đang mở dữ liệu…');
    const SQL = await initSqlJs({ locateFile: (f) => 'vendor/' + f });
    if (web.db) web.db.close();
    web.db = new SQL.Database(buf);
    web.Q = makeSpaQueries({ q, one, notFound: (m) => new Error(m) });
    state.transport = router;
    state.user = { ten: web.email || 'Chủ spa', vai_tro: 'chu' };
    state.data = await router('/api/bootstrap');
    shell();
    route();
  } catch (e) { renderLogin(e.message); }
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

// Thay cho máy chủ: trả lời các yêu cầu của màn hình bằng dữ liệu trong trình duyệt
async function router(path, body) {
  if (body !== undefined) throw new Error('Bản xem từ xa chỉ để xem. Muốn sửa, dùng app ở máy quầy.');
  const u = new URL(path, location.href), p = u.searchParams;
  const [, , res, id, sub] = u.pathname.split('/');
  const Q = web.Q;
  switch (res) {
    case 'bootstrap': return { ...Q.bootstrap(), lan: [], version: 'web' };
    case 'customers': return id ? Q.getCustomer(id) : Q.listCustomers(p);
    case 'invoices': return id ? Q.getInvoice(id) : Q.listInvoices(p);
    case 'items': return Q.listItems();
    case 'cashbook': return Q.cashbook(p);
    case 'report': return Q.report(p);
    case 'staff-report': return Q.staffReport(p);
    case 'staff': if (sub === 'detail') return Q.staffDetail(id, p); break;
    case 'commission-rules': return Q.getRules();
  }
  throw new Error('Bản xem từ xa không có chức năng này');
}

// ---------- Menu và điều hướng ----------
const MENU = [
  ['bao-cao', 'Tổng quan & báo cáo', 'chart', renderReports],
  ['so-quy', 'Sổ quỹ thu – chi', 'wallet', renderCashbook],
  ['hoa-don', 'Hoá đơn', 'receipt', renderInvoices],
  ['khach-hang', 'Khách hàng', 'users', renderCustomers],
  ['hang-hoa', 'Dịch vụ & hàng hoá', 'box', renderItems],
  ['nhan-vien', 'Nhân viên & hoa hồng', 'staff', renderStaff],
];

function shell() {
  const s = state.data.settings;
  const when = web.file ? new Date(web.file.modifiedTime) : null;
  app.innerHTML = `<div class="layout">
    <aside class="sidebar">
      <div class="brand"><div class="brand-logo">${esc((s.ten_spa || 'S').trim()[0].toUpperCase())}</div>
        <div><div class="brand-name">${esc(s.ten_spa || 'Spa của bạn')}</div><div class="small muted">Xem từ xa</div></div></div>
      <nav class="nav" aria-label="Menu chính">${MENU.map(([k, l, i]) => `<a href="#/${k}" data-k="${k}">${icon(i)}${l}</a>`).join('')}</nav>
      <div class="sidebar-foot"><button class="btn-sm" id="out" style="width:100%">${icon('logout', 16)}Đăng xuất</button></div>
    </aside>
    <main class="content">
      <div class="web-bar"><span>Dữ liệu máy quầy đồng bộ lúc <b>${when ? when.toLocaleString('vi-VN') : '?'}</b> · chỉ xem</span>
        <button class="btn-sm" id="reload">Tải bản mới nhất</button></div>
      <div id="view"></div></main></div>`;
  app.querySelector('#reload').onclick = () => load();
  app.querySelector('#out').onclick = () => {
    if (web.token && window.google) google.accounts.oauth2.revoke(web.token, () => {});
    web.token = ''; sessionStorage.removeItem('spa_web_token'); state.transport = null;
    renderLogin();
  };
}

async function route() {
  if (!web.db) return;
  const [, key = 'bao-cao', id] = location.hash.replace(/^#/, '').split('/');
  const m = MENU.find((x) => x[0] === key);
  if (!m) { location.hash = '#/bao-cao'; return; }
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.k === key));
  const view = document.getElementById('view');
  view.innerHTML = '<div class="empty">Đang tải…</div>';
  try {
    if (key === 'khach-hang' && id) await renderCustomer(view, Number(id));
    else await m[3](view);
  } catch (e) { view.innerHTML = `<div class="card empty">${esc(e.message)}</div>`; }
}
window.addEventListener('hashchange', route);

// ---------- Khởi động ----------
(function start() {
  if (!clientId()) return renderSetup();
  try {
    const saved = JSON.parse(sessionStorage.getItem('spa_web_token') || 'null');
    if (saved && saved.e > Date.now()) { web.token = saved.t; web.exp = saved.e; return load(); }
  } catch {}
  renderLogin();
})();

// Dùng khi kiểm thử: mở thẳng một file dữ liệu không qua Google
window.__spaOpenBuffer = async (buf, when) => {
  web.file = { modifiedTime: when || new Date().toISOString() };
  if (buf[18] === 2) { buf[18] = 1; buf[19] = 1; }
  const SQL = await initSqlJs({ locateFile: (f) => 'vendor/' + f });
  web.db = new SQL.Database(buf);
  web.Q = makeSpaQueries({ q, one, notFound: (m) => new Error(m) });
  state.transport = router;
  state.user = { ten: 'Kiểm thử', vai_tro: 'chu' };
  state.data = await router('/api/bootstrap');
  shell(); route();
};
export { fmtDate };
