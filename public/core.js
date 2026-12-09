// Hàm dùng chung cho mọi màn hình: gọi dữ liệu, định dạng tiền / ngày, hộp thoại, biểu tượng.
// Dùng cho cả app ở quầy (public/app.js) và bản web xem từ xa (site/app).
export const state = { token: localStorage.getItem('spa_token') || '', user: JSON.parse(localStorage.getItem('spa_user') || 'null'), data: null,
  readOnly: false,   // bản web xem từ xa: không cho sửa dữ liệu
  transport: null,   // bản web: thay việc gọi máy chủ bằng đọc dữ liệu trong trình duyệt
};
export const hooks = { onLogout: () => {} };

// ---------- Gọi server ----------
export async function api(path, body) {
  if (state.transport) return state.transport(path, body);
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
// Bỏ dấu tiếng Việt để tìm kiếm không cần gõ dấu
export const noDau = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
export const BANKS = [['VCB', 'Vietcombank'], ['TCB', 'Techcombank'], ['ICB', 'VietinBank'], ['BIDV', 'BIDV'], ['VBA', 'Agribank'], ['MB', 'MB Bank'], ['ACB', 'ACB'], ['VPB', 'VPBank'], ['TPB', 'TPBank'],
  ['STB', 'Sacombank'], ['VIB', 'VIB'], ['SHB', 'SHB'], ['MSB', 'MSB'], ['OCB', 'OCB'], ['HDB', 'HDBank'], ['EIB', 'Eximbank'], ['SCB', 'SCB'], ['SEAB', 'SeABank'], ['LPB', 'LPBank (LienVietPostBank)'],
  ['NAB', 'Nam A Bank'], ['BAB', 'Bac A Bank'], ['ABB', 'ABBANK'], ['VCCB', 'Bản Việt (BVBank cũ: Viet Capital)'], ['BVB', 'BaoViet Bank'], ['KLB', 'KienlongBank'], ['PGB', 'PGBank'], ['NCB', 'NCB'],
  ['VAB', 'VietABank'], ['VIETBANK', 'Vietbank'], ['SGICB', 'Saigonbank'], ['PVCB', 'PVcomBank'], ['CAKE', 'CAKE by VPBank'], ['UBANK', 'Ubank by VPBank'], ['TIMO', 'Timo']];
export const VAI_TRO = { chu: 'Chủ spa', thu_ngan: 'Thu ngân / lễ tân', ktv: 'Kỹ thuật viên' };

// Chọn kỳ báo cáo: ngày / tuần / tháng / quý / năm (kỳ này và kỳ trước), tất cả thời gian, tuỳ chọn
function unitRange(unit, d) {
  const y = d.getFullYear(), m = d.getMonth();
  if (unit === 'day') return [new Date(d), new Date(d)];
  if (unit === 'week') { const f = new Date(d); f.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const t = new Date(f); t.setDate(f.getDate() + 6); return [f, t]; }
  if (unit === 'month') return [new Date(y, m, 1), new Date(y, m + 1, 0)];
  if (unit === 'quarter') { const q = Math.floor(m / 3); return [new Date(y, q * 3, 1), new Date(y, q * 3 + 3, 0)]; }
  return [new Date(y, 0, 1), new Date(y, 11, 31)];
}
// Lùi một kỳ: hôm qua, tuần trước, tháng trước…
function shiftBack(unit, d, n = 1) {
  const r = new Date(d);
  if (unit === 'day') r.setDate(r.getDate() - n);
  else if (unit === 'week') r.setDate(r.getDate() - 7 * n);
  else if (unit === 'month') r.setMonth(r.getMonth() - n, 1);
  else if (unit === 'quarter') r.setMonth(r.getMonth() - 3 * n, 1);
  else r.setFullYear(r.getFullYear() - n, 0, 1);
  return r;
}
const KIND = { day: ['day', 0], yesterday: ['day', 1], week: ['week', 0], lastweek: ['week', 1], month: ['month', 0], lastmonth: ['month', 1],
  quarter: ['quarter', 0], lastquarter: ['quarter', 1], year: ['year', 0], lastyear: ['year', 1] };
const GROUP = { day: 'day', week: 'day', month: 'day', quarter: 'month', year: 'month' };
const DAY = 864e5;
const parseD = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export function periodRange(kind, custom = {}) {
  if (kind === 'all') return { from: '2000-01-01', to: '2099-12-31', group: 'month', all: true };
  if (KIND[kind]) {
    const [unit, back] = KIND[kind];
    const base = back ? shiftBack(unit, new Date(), back) : new Date();
    const [f, t] = unitRange(unit, base);
    // Kỳ trước để so sánh. Kỳ đang chạy dở (vd. tháng này tới hôm nay) thì so với cùng số ngày của kỳ trước.
    const pb = shiftBack(unit, base);
    const [pf, ptFull] = unitRange(unit, pb);
    const now0 = new Date(); now0.setHours(0, 0, 0, 0);
    let pt = ptFull;
    if (t > now0 && f <= now0) { const elapsed = Math.round((now0 - f) / DAY); const cap = new Date(pf); cap.setDate(pf.getDate() + elapsed); if (cap < ptFull) pt = cap; }
    return { from: isoDate(f), to: isoDate(t), group: GROUP[unit], unit, prev: { from: isoDate(pf), to: isoDate(pt) } };
  }
  const from = custom.from || today(), to = custom.to || today();
  const len = Math.round((parseD(to) - parseD(from)) / DAY) + 1;
  const pt = new Date(parseD(from).getTime() - DAY), pf = new Date(pt.getTime() - (len - 1) * DAY);
  return { from, to, group: custom.group || 'day', prev: { from: isoDate(pf), to: isoDate(pt) } };
}
export const PERIOD_GRID = [
  ['Theo ngày', [['day', 'Hôm nay'], ['yesterday', 'Hôm qua']]],
  ['Theo tuần', [['week', 'Tuần này'], ['lastweek', 'Tuần trước']]],
  ['Theo tháng', [['month', 'Tháng này'], ['lastmonth', 'Tháng trước']]],
  ['Theo quý', [['quarter', 'Quý này'], ['lastquarter', 'Quý trước']]],
  ['Theo năm', [['year', 'Năm nay'], ['lastyear', 'Năm trước']]],
];
export const PERIODS = [...PERIOD_GRID.flatMap(([, x]) => x), ['all', 'Tất cả thời gian'], ['custom', 'Tuỳ chọn']];
export const periodName = (k) => (PERIODS.find(([x]) => x === k) || [, 'Tuỳ chọn'])[1];
export function periodPicker(cur, custom = {}) {
  const btn = (k, l) => `<button type="button" data-p="${k}" class="pp-opt ${k === cur ? 'active' : ''}">${l}</button>`;
  return `<div class="row period-row"><div class="period" data-period>
      <button type="button" class="period-btn" data-toggle aria-haspopup="true" aria-expanded="false">${icon('calendar', 16)}<span>${periodName(cur)}</span>${icon('down', 14)}</button>
      <div class="period-pop" hidden>
        <div class="pp-grid">${PERIOD_GRID.map(([h, opts]) => `<div class="pp-col"><div class="pp-head">${h}</div>${opts.map(([k, l]) => btn(k, l)).join('')}</div>`).join('')}</div>
        <div class="pp-foot">${btn('all', 'Tất cả thời gian')}${btn('custom', 'Tuỳ chọn ngày…')}</div>
      </div></div>
    ${cur === 'custom' ? `<input type="date" data-from value="${custom.from || today()}"> – <input type="date" data-to value="${custom.to || today()}">
      <select data-group><option value="day">Theo ngày</option><option value="week">Theo tuần</option><option value="month">Theo tháng</option><option value="quarter">Theo quý</option><option value="year">Theo năm</option></select>
      <button class="btn-sm" data-apply>Xem</button>` : ''}</div>`;
}
export function bindPeriod(root, st, rerender) {
  const box = root.querySelector('[data-period]');
  if (box) {
    const pop = box.querySelector('.period-pop'), tg = box.querySelector('[data-toggle]');
    const close = () => { pop.hidden = true; tg.setAttribute('aria-expanded', 'false'); document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', esc_); };
    const outside = (e) => { if (!box.contains(e.target)) close(); };
    const esc_ = (e) => { if (e.key === 'Escape') { close(); tg.focus(); } };
    tg.onclick = () => {
      if (!pop.hidden) return close();
      pop.hidden = false; tg.setAttribute('aria-expanded', 'true');
      // Đặt ô bật ra sao cho không bị khuất mép màn hình
      pop.style.left = '0'; pop.style.right = 'auto';
      const r = pop.getBoundingClientRect();
      if (r.right > window.innerWidth - 8) { pop.style.left = 'auto'; pop.style.right = '0'; if (pop.getBoundingClientRect().left < 8) { pop.style.right = 'auto'; pop.style.left = (8 - box.getBoundingClientRect().left) + 'px'; } }
      document.addEventListener('mousedown', outside); document.addEventListener('keydown', esc_);
      (pop.querySelector('.active') || pop.querySelector('button')).focus();
    };
    box.querySelectorAll('[data-p]').forEach((b) => b.onclick = () => { close(); st.period = b.dataset.p; rerender(); });
  }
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
  left: '<path d="M15 6l-6 6 6 6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  google: '<circle cx="12" cy="12" r="8.5"/><path d="M12 12h8"/>',
};
export const icon = (n, s = 18) => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ''}</svg>`;
export function logout() {
  state.token = ''; state.user = null;
  localStorage.removeItem('spa_token'); localStorage.removeItem('spa_user');
  hooks.onLogout();
}
