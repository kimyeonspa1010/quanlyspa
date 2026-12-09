// App ở quầy: đăng nhập bằng PIN, menu, điều hướng. Hàm dùng chung nằm trong core.js.
import { renderPos } from './views/pos.js';
import { renderCustomers, renderCustomer } from './views/customers.js';
import { renderInvoices } from './views/invoices.js';
import { renderItems } from './views/items.js';
import { renderCashbook } from './views/cashbook.js';
import { renderReports } from './views/reports.js';
import { renderStaff } from './views/staff.js';
import { renderSettings } from './views/settings.js';
import { renderAppointments } from './views/appointments.js';
import { state, api, reloadData, esc, isOwner, icon, toast, VAI_TRO, logout, hooks } from './core.js';

hooks.onLogout = () => renderLogin();

// ---------- Đăng nhập ----------
function renderLogin() {
  document.getElementById('app').innerHTML = `<div class="login"><div class="card">
    <div class="brand-logo" style="margin:0 auto 12px;width:56px;height:56px;font-size:26px">S</div>
    <h1>Quản lý Spa</h1><p class="muted">Nhập mã PIN để đăng nhập</p>
    <div class="pin-dots" id="dots"></div>
    <div class="pinpad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-n="${n}">${n}</button>`).join('')}<button data-c>Xoá</button><button data-n="0">0</button><button class="btn-primary" data-ok>Vào</button></div>
    <p class="muted small" style="margin-top:16px">Lần đầu dùng: mã PIN chủ spa là <b>1234</b>. Hãy đổi trong mục Nhân viên.</p></div></div>`;
  let pin = '';
  const dots = document.getElementById('dots');
  const show = () => dots.textContent = '●'.repeat(pin.length);
  const go = async () => {
    try {
      const r = await api('/api/login', { pin });
      state.token = r.token; state.user = r.user;
      localStorage.setItem('spa_token', r.token); localStorage.setItem('spa_user', JSON.stringify(r.user));
      start();
    } catch (e) { toast(e.message, 'error'); pin = ''; show(); }
  };
  document.querySelectorAll('[data-n]').forEach((b) => b.onclick = () => { if (pin.length < 8) { pin += b.dataset.n; show(); } });
  document.querySelector('[data-c]').onclick = () => { pin = pin.slice(0, -1); show(); };
  document.querySelector('[data-ok]').onclick = go;
  document.onkeydown = (e) => {
    if (state.token) return;
    if (/^\d$/.test(e.key) && pin.length < 8) { pin += e.key; show(); }
    else if (e.key === 'Backspace') { pin = pin.slice(0, -1); show(); }
    else if (e.key === 'Enter') go();
  };
}

// ---------- Menu và điều hướng ----------
const MENU = [
  ['ban-hang', 'Bán hàng', 'cart', 'all'],
  ['lich-hen', 'Lịch hẹn', 'calendar', 'all'],
  ['hoa-don', 'Hoá đơn', 'receipt', 'all'],
  ['khach-hang', 'Khách hàng', 'users', 'all'],
  ['hang-hoa', 'Dịch vụ & hàng hoá', 'box', 'all'],
  ['so-quy', 'Sổ quỹ thu – chi', 'wallet', 'all'],
  ['bao-cao', 'Tổng quan & báo cáo', 'chart', 'chu'],
  ['nhan-vien', 'Nhân viên & hoa hồng', 'staff', 'chu'],
  ['thiet-lap', 'Thiết lập', 'gear', 'chu'],
];
const VIEWS = { 'lich-hen': renderAppointments, 'ban-hang': renderPos, 'hoa-don': renderInvoices, 'khach-hang': renderCustomers, 'hang-hoa': renderItems, 'so-quy': renderCashbook,
  'bao-cao': renderReports, 'nhan-vien': renderStaff, 'thiet-lap': renderSettings };

function shell() {
  const s = state.data.settings;
  document.getElementById('app').innerHTML = `<div class="layout">
    <aside class="sidebar">
      <div class="brand"><div class="brand-logo">${esc((s.ten_spa || 'S').trim()[0].toUpperCase())}</div>
        <div><div class="brand-name">${esc(s.ten_spa || 'Spa của bạn')}</div><div class="small muted">${esc(state.user.ten)} · ${esc(VAI_TRO[state.user.vai_tro])}</div></div></div>
      <nav class="nav" aria-label="Menu chính">${MENU.filter((m) => m[3] === 'all' || isOwner()).map(([k, l, i]) => `<a href="#/${k}" data-k="${k}">${icon(i)}${l}</a>`).join('')}</nav>
      <div class="sidebar-foot">${isOwner() ? '<a class="sync-pill" id="sync-pill" href="#/thiet-lap" title="Đồng bộ Google Drive">Đang kiểm tra đồng bộ…</a>' : ''}
        <button class="btn-sm" id="logout" style="width:100%">${icon('logout', 16)}Đăng xuất</button></div>
    </aside>
    <main class="content" id="view"></main></div>`;
  document.getElementById('logout').onclick = logout;
  if (isOwner()) { syncPill(); clearInterval(window.__syncTimer); window.__syncTimer = setInterval(syncPill, 60000); }
}

// Trạng thái đồng bộ Google Drive luôn hiện ở góc trái dưới
async function syncPill() {
  const el = document.getElementById('sync-pill');
  if (!el) return;
  try {
    const g = await api('/api/google/status');
    const t = g.last_sync ? g.last_sync.slice(11, 16) + (g.last_sync.slice(0, 10) === new Date().toLocaleDateString('sv') ? '' : ' ' + g.last_sync.slice(8, 10) + '/' + g.last_sync.slice(5, 7)) : '';
    let cls = 'ok', text = `Đã đồng bộ ${t}`;
    if (!g.connected) { cls = 'bad'; text = g.email ? 'Mất đăng nhập Google · bấm để đăng nhập lại' : 'Chưa đồng bộ Google Drive · bấm để đăng nhập'; }
    else if (g.last_error) { cls = 'warn'; text = `Lỗi đồng bộ, đang thử lại${t ? ` · lần cuối ${t}` : ''}`; }
    else if (!g.last_sync) text = 'Đã đăng nhập Google, chờ đồng bộ lần đầu';
    el.className = 'sync-pill ' + cls; el.textContent = text; el.title = g.last_error || (g.email ? `Gmail: ${g.email}` : '');
  } catch { /* máy chủ đang bận: thử lại lần sau */ }
}

async function route() {
  if (!state.token) return renderLogin();
  const [, key = 'ban-hang', id] = location.hash.replace(/^#/, '').split('/');
  const m = MENU.find((x) => x[0] === key);
  if (!m || (m[3] === 'chu' && !isOwner())) { location.hash = '#/ban-hang'; return; }
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.k === key));
  const view = document.getElementById('view');
  view.innerHTML = '<div class="empty">Đang tải…</div>';
  try {
    if (key === 'khach-hang' && id) await renderCustomer(view, Number(id));
    else if (key === 'ban-hang' && id) await renderPos(view, Number(id));
    else await VIEWS[key](view);
  } catch (e) { view.innerHTML = `<div class="card empty">${esc(e.message)}</div>`; }
}

async function start() {
  if (!state.token) return renderLogin();
  document.onkeydown = null;
  try { await reloadData(); } catch { return; }
  shell();
  route();
}
window.addEventListener('hashchange', route);
start();
