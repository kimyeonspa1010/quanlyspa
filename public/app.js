// Phần lõi giao diện: đăng nhập, menu, điều hướng, các hàm dùng chung.
import { renderPos } from './views/pos.js';
import { renderCustomers, renderCustomer } from './views/customers.js';
import { renderInvoices } from './views/invoices.js';
import { renderItems } from './views/items.js';
import { renderCashbook } from './views/cashbook.js';
import { renderReports } from './views/reports.js';
import { renderStaff } from './views/staff.js';
import { renderSettings } from './views/settings.js';

export const state = { token: localStorage.getItem('spa_token') || '', user: JSON.parse(localStorage.getItem('spa_user') || 'null'), data: null };

// ---------- Gọi server ----------
export async function api(path, body) {
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + state.token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ error: 'Không đọc được phản hồi từ máy chủ' }));
  if (res.status === 401 && path !== '/api/login') { logout(); throw new Error(data.error); }
  if (!res.ok) throw new Error(data.error || 'Có lỗi xảy ra');
  return data;
}
export async function reloadData() { state.data = await api('/api/bootstrap'); return state.data; }

// ---------- Hàm tiện ích ----------
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (n) => Math.round(Number(n) || 0).toLocaleString('vi-VN');
export const vnd = (n) => money(n) + 'đ';
export const parseMoney = (s) => Number(String(s ?? '').replace(/[^\d-]/g, '')) || 0;
export const isOwner = () => state.user && state.user.vai_tro === 'chu';
export function fmtDate(s, withTime = false) {
  if (!s) return '';
  const [d, t] = String(s).split(' ');
  const [y, m, dd] = d.split('-');
  return `${dd}/${m}/${y}` + (withTime && t ? ' ' + t.slice(0, 5) : '');
}
export const today = () => isoDate(new Date());
export const rangeLabel = (r) => (r.all ? 'Tất cả thời gian' : `${fmtDate(r.from)} – ${fmtDate(r.to)}`);
export function isoDate(d) { const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
export const LOAI = { dich_vu: 'Dịch vụ', hang_hoa: 'Mỹ phẩm / hàng hoá', goi: 'Gói liệu trình', the_tk: 'Thẻ tài khoản' };
export const VAI_TRO = { chu: 'Chủ spa', thu_ngan: 'Thu ngân / lễ tân', ktv: 'Kỹ thuật viên' };

// Chọn kỳ báo cáo: Hôm nay / Tuần / Tháng / Quý / Năm / Tuỳ chọn
export function periodRange(kind, custom = {}) {
  const d = new Date();
  let from, to = new Date(d), group = 'day';
  if (kind === 'day') { from = new Date(d); group = 'day'; }
  else if (kind === 'week') { from = new Date(d); from.setDate(d.getDate() - ((d.getDay() + 6) % 7)); to = new Date(from); to.setDate(from.getDate() + 6); }
  else if (kind === 'month') { from = new Date(d.getFullYear(), d.getMonth(), 1); to = new Date(d.getFullYear(), d.getMonth() + 1, 0); }
  else if (kind === 'quarter') { const q = Math.floor(d.getMonth() / 3); from = new Date(d.getFullYear(), q * 3, 1); to = new Date(d.getFullYear(), q * 3 + 3, 0); group = 'month'; }
  else if (kind === 'all') { return { from: '2000-01-01', to: '2099-12-31', group: 'month', all: true }; }
  else if (kind === 'year') { from = new Date(d.getFullYear(), 0, 1); to = new Date(d.getFullYear(), 11, 31); group = 'month'; }
  else { return { from: custom.from || today(), to: custom.to || today(), group: custom.group || 'day' }; }
  return { from: isoDate(from), to: isoDate(to), group };
}
export const PERIODS = [['day', 'Hôm nay'], ['week', 'Tuần này'], ['month', 'Tháng này'], ['quarter', 'Quý này'], ['year', 'Năm nay'], ['all', 'Tất cả thời gian'], ['custom', 'Tuỳ chọn']];
export function periodPicker(cur, custom = {}) {
  return `<div class="row"><div class="seg" data-period>${PERIODS.map(([k, l]) => `<button data-p="${k}" class="${k === cur ? 'active' : ''}">${l}</button>`).join('')}</div>
    ${cur === 'custom' ? `<input type="date" data-from value="${custom.from || today()}"> – <input type="date" data-to value="${custom.to || today()}">
      <select data-group><option value="day">Theo ngày</option><option value="week">Theo tuần</option><option value="month">Theo tháng</option><option value="quarter">Theo quý</option><option value="year">Theo năm</option></select>
      <button class="btn-sm" data-apply>Xem</button>` : ''}</div>`;
}
export function bindPeriod(root, st, rerender) {
  root.querySelectorAll('[data-period] button').forEach((b) => b.onclick = () => { st.period = b.dataset.p; rerender(); });
  const ap = root.querySelector('[data-apply]');
  if (ap) {
    const g = root.querySelector('[data-group]'); g.value = st.custom.group || 'day';
    ap.onclick = () => { st.custom = { from: root.querySelector('[data-from]').value, to: root.querySelector('[data-to]').value, group: g.value }; rerender(); };
  }
}

// ---------- Thông báo, hộp thoại ----------
export function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type; el.textContent = msg;
  document.getElementById('toast-root').append(el);
  setTimeout(() => el.remove(), type === 'error' ? 6000 : 3000);
}
export function openModal({ title, body, foot = '', wide = false, onOpen }) {
  const root = document.getElementById('modal-root');
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="modal-head"><h2>${esc(title)}</h2><button class="btn-icon btn-sm" data-close aria-label="Đóng">${icon('x')}</button></div>
    <div class="modal-body">${body}</div>${foot ? `<div class="modal-foot">${foot}</div>` : ''}</div>`;
  const close = () => back.remove();
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  back.querySelector('[data-close]').onclick = close;
  root.append(back);
  const first = back.querySelector('input, select, textarea');
  if (first) setTimeout(() => first.focus(), 30);
  if (onOpen) onOpen(back, close);
  return { el: back, close };
}
export function confirmBox(title, text, okLabel = 'Đồng ý') {
  return new Promise((resolve) => {
    const m = openModal({ title, body: `<p style="margin:0">${text}</p>`, foot: `<button data-no>Thôi</button><button class="btn-primary" data-yes>${esc(okLabel)}</button>` });
    m.el.querySelector('[data-no]').onclick = () => { m.close(); resolve(false); };
    m.el.querySelector('[data-yes]').onclick = () => { m.close(); resolve(true); };
  });
}
// Ô nhập tiền: tự thêm dấu chấm khi gõ
export function bindMoneyInputs(root) {
  root.querySelectorAll('input[data-money]').forEach((inp) => {
    inp.addEventListener('input', () => { const v = parseMoney(inp.value); inp.value = v ? money(v) : ''; });
  });
}

// ---------- Biểu tượng ----------
const ICONS = {
  cart: '<path d="M4 6h16l-1.6 9H5.6z"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="16" cy="19.5" r="1.4"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  users: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  box: '<path d="M4 8l8-4 8 4v9l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v9"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M15 15h2"/>',
  chart: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
  staff: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.6.8 2.6 2.6 3 5.2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  logout: '<path d="M15 4h4v16h-4M10 16l-4-4 4-4M6 12h10"/>',
};
export const icon = (n, s = 18) => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ''}</svg>`;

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
export function logout() {
  state.token = ''; state.user = null;
  localStorage.removeItem('spa_token'); localStorage.removeItem('spa_user');
  renderLogin();
}

// ---------- Menu và điều hướng ----------
const MENU = [
  ['ban-hang', 'Bán hàng', 'cart', 'all'],
  ['hoa-don', 'Hoá đơn', 'receipt', 'all'],
  ['khach-hang', 'Khách hàng', 'users', 'all'],
  ['hang-hoa', 'Dịch vụ & hàng hoá', 'box', 'all'],
  ['so-quy', 'Sổ quỹ thu – chi', 'wallet', 'all'],
  ['bao-cao', 'Tổng quan & báo cáo', 'chart', 'chu'],
  ['nhan-vien', 'Nhân viên & hoa hồng', 'staff', 'chu'],
  ['thiet-lap', 'Thiết lập', 'gear', 'chu'],
];
const VIEWS = { 'ban-hang': renderPos, 'hoa-don': renderInvoices, 'khach-hang': renderCustomers, 'hang-hoa': renderItems, 'so-quy': renderCashbook,
  'bao-cao': renderReports, 'nhan-vien': renderStaff, 'thiet-lap': renderSettings };

function shell() {
  const s = state.data.settings;
  document.getElementById('app').innerHTML = `<div class="layout">
    <aside class="sidebar">
      <div class="brand"><div class="brand-logo">${esc((s.ten_spa || 'S').trim()[0].toUpperCase())}</div>
        <div><div class="brand-name">${esc(s.ten_spa || 'Spa của bạn')}</div><div class="small muted">${esc(state.user.ten)} · ${esc(VAI_TRO[state.user.vai_tro])}</div></div></div>
      <nav class="nav" aria-label="Menu chính">${MENU.filter((m) => m[3] === 'all' || isOwner()).map(([k, l, i]) => `<a href="#/${k}" data-k="${k}">${icon(i)}${l}</a>`).join('')}</nav>
      <div class="sidebar-foot"><button class="btn-sm" id="logout" style="width:100%">${icon('logout', 16)}Đăng xuất</button></div>
    </aside>
    <main class="content" id="view"></main></div>`;
  document.getElementById('logout').onclick = logout;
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
