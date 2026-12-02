// Lịch hẹn: xem theo ngày (cột theo nhân viên), theo tuần, theo danh sách; đặt lịch nhanh, tạo khách mới ngay trong form
import { api, state, esc, icon, toast, openModal, isoDate, today } from '../core.js';

const st = { view: window.innerWidth < 760 ? 'day' : 'week', date: today(), showCancelled: false };
const HOUR_H = 64;             // chiều cao một giờ trên lịch (px)
const DEFAULT_START = 8, DEFAULT_END = 21;
const DUR = [15, 30, 45, 60, 75, 90, 120, 150, 180, 240];
export const APPT_STATUS = {
  dat: { label: 'Đã đặt', cls: 'ap-dat' },
  da_den: { label: 'Khách đã đến', cls: 'ap-den' },
  khong_den: { label: 'Không đến', cls: 'ap-vang' },
  huy: { label: 'Đã huỷ', cls: 'ap-huy' },
};
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return isoDate(d); };
const monday = (s) => { const d = parse(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoDate(d); };
const mins = (t) => { const [h, m] = t.slice(11, 16).split(':').map(Number); return h * 60 + m; };
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dmy = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const dayName = (s) => { const d = parse(s); return `${WD[d.getDay()]} ${dmy(s)}`; };

function range() {
  if (st.view === 'week') { const f = monday(st.date); return { from: f, to: addDays(f, 6) }; }
  if (st.view === 'month') { const f = monday(st.date.slice(0, 8) + '01'); return { from: f, to: addDays(f, 41) }; }
  if (st.view === 'list') return { from: st.date, to: addDays(st.date, 13) };
  return { from: st.date, to: st.date };
}

// Xếp các lịch trùng giờ thành nhiều làn cạnh nhau
function lanes(list) {
  const items = list.map((a) => ({ a, s: mins(a.thoi_gian), e: mins(a.thoi_gian) + a.thoi_luong })).sort((x, y) => x.s - y.s || y.e - x.e);
  let group = [], groupEnd = -1;
  const flush = () => { const n = Math.max(...group.map((g) => g.lane)) + 1; group.forEach((g) => { g.n = n; }); group = []; };
  const ends = [];
  for (const it of items) {
    if (group.length && it.s >= groupEnd) { flush(); ends.length = 0; }
    let lane = ends.findIndex((e) => e <= it.s);
    if (lane < 0) { lane = ends.length; ends.push(it.e); } else ends[lane] = it.e;
    it.lane = lane; group.push(it); groupEnd = Math.max(groupEnd, it.e);
  }
  if (group.length) flush();
  return items;
}

export async function renderAppointments(view) {
  const draw = async () => {
    const r = range();
    const t0 = today(), t7 = addDays(t0, 7);
    const [all, soon] = await Promise.all([api(`/api/appointments?from=${r.from}&to=${r.to}`), api(`/api/appointments?from=${t0}&to=${t7}`)]);
    const rows = st.showCancelled ? all : all.filter((a) => a.trang_thai !== 'huy');
    const monthName = `Tháng ${Number(st.date.slice(5, 7))}/${st.date.slice(0, 4)}`;
    const label = st.view === 'week' ? `${dmy(r.from)} – ${dmy(r.to)}/${r.to.slice(0, 4)}` : st.view === 'month' ? monthName
      : st.view === 'list' ? `14 ngày từ ${dmy(r.from)}` : `${dayName(st.date)}/${st.date.slice(0, 4)}`;
    const step = { day: 1, week: 7, list: 14 }[st.view];
    view.innerHTML = `<div class="page-head"><h1>Lịch hẹn</h1>
        <button class="btn-primary" id="new">${icon('plus')}Đặt lịch</button></div>
      <div class="ap-layout"><div class="ap-main">
      <div class="row ap-toolbar">
        <div class="row" style="gap:6px"><button data-nav="0">Hôm nay</button><button class="btn-icon" data-nav="-1" aria-label="Trước">${icon('left')}</button>
          <button class="btn-icon" data-nav="1" aria-label="Sau">${icon('right')}</button></div>
        <b class="ap-label">${label}</b>
        <input type="date" id="d" value="${st.date}" aria-label="Chọn ngày">
        <div class="seg" role="group" aria-label="Kiểu xem" style="margin-left:auto">${[['day', 'Ngày'], ['week', 'Tuần'], ['month', 'Tháng'], ['list', 'Danh sách']].map(([k, l]) => `<button data-v="${k}" class="${st.view === k ? 'active' : ''}">${l}</button>`).join('')}</div>
      </div>
      ${st.view === 'list' ? listView(rows) : st.view === 'month' ? monthView(rows, r) : grid(rows, r)}
      <label class="small row" style="gap:6px;margin-top:8px"><input type="checkbox" id="huy" ${st.showCancelled ? 'checked' : ''} style="height:auto">Hiện lịch đã huỷ</label>
      </div>
      <aside class="ap-side">${sidePanel(soon.filter((a) => a.trang_thai !== 'huy'), t0)}</aside></div>`;

    const find = (id) => all.find((a) => String(a.id) === id) || soon.find((a) => String(a.id) === id);
    view.querySelector('#new').onclick = () => openForm({ date: st.date < t0 ? t0 : st.date }, draw, all);
    view.querySelectorAll('[data-nav]').forEach((b) => b.onclick = () => {
      const n = Number(b.dataset.nav);
      if (n === 0) st.date = today();
      else if (st.view === 'month') { const d = parse(st.date.slice(0, 8) + '01'); d.setMonth(d.getMonth() + n); st.date = isoDate(d); }
      else st.date = addDays(st.date, n * step);
      draw();
    });
    view.querySelector('#d').onchange = (e) => { if (e.target.value) { st.date = e.target.value; draw(); } };
    view.querySelectorAll('[data-v]').forEach((b) => b.onclick = () => { st.view = b.dataset.v; draw(); });
    view.querySelector('#huy').onchange = (e) => { st.showCancelled = e.target.checked; draw(); };
    view.querySelectorAll('[data-ap]').forEach((el) => el.onclick = (e) => { e.stopPropagation(); openForm(find(el.dataset.ap), draw, all); });
    view.querySelectorAll('[data-day]').forEach((col) => col.onclick = (e) => {
      if (e.target.closest('[data-ap]')) return;
      const rect = col.getBoundingClientRect();
      const start = Number(col.dataset.start);
      const m = Math.max(0, Math.floor(((e.clientY - rect.top) / HOUR_H) * 4) / 4) * 60 + start * 60;
      openForm({ date: col.dataset.day, time: hhmm(Math.min(23 * 60 + 45, Math.floor(m / 15) * 15)), nhan_vien_id: col.dataset.nv || '' }, draw, all);
    });
    view.querySelectorAll('[data-goto]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); st.date = b.dataset.goto; st.view = 'day'; draw(); });
    view.querySelectorAll('[data-mday]').forEach((c) => c.onclick = (e) => { if (e.target.closest('[data-ap],[data-goto]')) return; openForm({ date: c.dataset.mday }, draw, all); });
    // Cuộn tới lịch sớm nhất trong khung (hoặc giờ hiện tại nếu sớm hơn)
    const wrap = view.querySelector('.ap-wrap');
    if (wrap) {
      const tops = [...view.querySelectorAll('.ap-block, .ap-now')].map((x) => x.offsetTop);
      if (tops.length) wrap.scrollTop = Math.max(0, Math.min(...tops) - 30);
    }
  };
  await draw();
}

// Danh sách bên phải: khách đặt lịch hôm nay và các ngày tới
function sidePanel(list, t0) {
  const days = [...new Set(list.map((a) => a.thoi_gian.slice(0, 10)))];
  const name = (d) => (d === t0 ? 'Hôm nay' : d === addDays(t0, 1) ? 'Ngày mai' : dayName(d));
  const todayList = list.filter((a) => a.thoi_gian.startsWith(t0));
  const waiting = todayList.filter((a) => a.trang_thai === 'dat').length;
  return `<section class="card ap-side-card"><div class="spread"><h2 style="margin:0">Khách đặt lịch</h2><span class="small muted">7 ngày tới</span></div>
    <div class="ap-sum"><div><b>${todayList.length}</b><span>hôm nay</span></div><div><b>${waiting}</b><span>đang chờ</span></div><div><b>${list.length - todayList.length}</b><span>ngày tới</span></div></div>
    ${days.length ? days.map((d) => `<div class="ap-side-day">${name(d)} <span class="muted">· ${dmy(d)}</span></div>
      ${list.filter((a) => a.thoi_gian.startsWith(d)).map((a) => { const s = APPT_STATUS[a.trang_thai]; return `<button class="ap-item" data-ap="${a.id}">
        <span class="ap-item-time">${a.thoi_gian.slice(11, 16)}</span>
        <span class="ap-item-main"><b>${esc(a.khach_ten || 'Khách')}</b>${a.khach_sdt ? `<span class="muted small">${esc(a.khach_sdt)}</span>` : ''}
          <span class="small muted">${esc(a.dich_vu || 'Chưa chọn dịch vụ')}${a.nhan_vien_ten ? ' · ' + esc(a.nhan_vien_ten) : ''}</span>
          ${a.trang_thai !== 'dat' ? `<span class="badge ${s.cls}" style="align-self:flex-start;margin-top:3px">${s.label}</span>` : ''}</span></button>`; }).join('')}`).join('')
    : '<div class="muted small" style="padding:12px 0">Chưa có khách đặt lịch trong 7 ngày tới.</div>'}
  </section>`;
}

// Xem theo tháng: mỗi ô một ngày, tối đa 3 lịch, bấm "+n" để xem cả ngày
function monthView(rows, r) {
  const month = st.date.slice(0, 7);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(r.from, i));
  return `<div class="card ap-month">${['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => `<div class="ap-mhead">${d}</div>`).join('')}
    ${cells.map((d) => { const list = rows.filter((a) => a.thoi_gian.startsWith(d)); return `<div class="ap-mcell ${d.slice(0, 7) !== month ? 'other' : ''}" data-mday="${d}">
      <button class="ap-mnum ${d === today() ? 'today' : ''}" data-goto="${d}" aria-label="Xem ngày ${dmy(d)}">${Number(d.slice(8))}</button>
      ${list.slice(0, 3).map((a) => `<button class="ap-mchip ${APPT_STATUS[a.trang_thai].cls}" data-ap="${a.id}"><b>${a.thoi_gian.slice(11, 16)}</b> ${esc(a.khach_ten || '')}</button>`).join('')}
      ${list.length > 3 ? `<button class="ap-more" data-goto="${d}">+${list.length - 3} lịch nữa</button>` : ''}</div>`; }).join('')}</div>`;
}

function block(it, start) {
  const a = it.a, s = APPT_STATUS[a.trang_thai] || APPT_STATUS.dat;
  const top = ((it.s - start * 60) / 60) * HOUR_H, h = Math.max(26, (a.thoi_luong / 60) * HOUR_H - 3);
  const w = 100 / it.n;
  return `<button class="ap-block ${s.cls}" data-ap="${a.id}" style="top:${top}px;height:${h}px;left:calc(${w * it.lane}% + 2px);width:calc(${w}% - 4px)"
      title="${esc(`${hhmm(it.s)}–${hhmm(it.e)} ${a.khach_ten || ''} ${a.dich_vu || ''} (${s.label})`)}">
    ${h < 40 ? `<span class="ap-name"><span class="ap-time">${hhmm(it.s)}</span> ${esc(a.khach_ten || 'Khách')}</span>` : `<span class="ap-time">${hhmm(it.s)}${a.trang_thai === 'da_den' ? ' ✓' : ''}</span>
    <span class="ap-name">${esc(a.khach_ten || 'Khách')}</span>`}
    ${h > 56 ? `<span class="ap-svc">${esc(a.dich_vu || '')}${a.nhan_vien_ten && st.view !== 'day' ? ` · ${esc(a.nhan_vien_ten)}` : ''}</span>` : ''}
  </button>`;
}

function grid(rows, r) {
  // Khung giờ: 8h–21h, mở rộng nếu có lịch sớm hoặc muộn hơn
  let start = DEFAULT_START, end = DEFAULT_END;
  rows.forEach((a) => { start = Math.min(start, Math.floor(mins(a.thoi_gian) / 60)); end = Math.max(end, Math.ceil((mins(a.thoi_gian) + a.thoi_luong) / 60)); });
  end = Math.min(24, end);
  const hours = []; for (let h = start; h < end; h++) hours.push(h);
  const H = hours.length * HOUR_H;
  // Cột: tuần = 7 ngày; ngày = mỗi nhân viên một cột (+ cột "Chưa chọn nhân viên")
  let cols;
  if (st.view === 'week') {
    cols = Array.from({ length: 7 }, (_, i) => { const d = addDays(r.from, i); return { key: d, day: d, nv: '', head: `<button class="ap-dayhead ${d === today() ? 'today' : ''}" data-goto="${d}">${dayName(d)}</button>`, list: rows.filter((a) => a.thoi_gian.slice(0, 10) === d) }; });
  } else {
    const staff = state.data.staff.filter((s) => s.dang_lam);
    const used = new Set(rows.map((a) => a.nhan_vien_id).filter(Boolean));
    const list = staff.filter((s) => s.vai_tro !== 'chu' || used.has(s.id));
    cols = [{ key: 'none', day: st.date, nv: '', head: '<span class="ap-dayhead">Chưa chọn người làm</span>', list: rows.filter((a) => !a.nhan_vien_id || !list.some((s) => s.id === a.nhan_vien_id)) },
      ...list.map((s) => ({ key: s.id, day: st.date, nv: s.id, head: `<span class="ap-dayhead">${esc(s.ten)}</span>`, list: rows.filter((a) => a.nhan_vien_id === s.id) }))];
  }
  const nowM = new Date().getHours() * 60 + new Date().getMinutes();
  const minW = st.view === 'week' ? 96 : 150;
  return `<div class="card ap-wrap"><div class="ap-grid" style="grid-template-columns:56px repeat(${cols.length}, minmax(${minW}px, 1fr))">
    <div class="ap-corner"></div>${cols.map((c) => `<div class="ap-head">${c.head}<span class="small muted">${c.list.length ? c.list.length + ' lịch' : ''}</span></div>`).join('')}
    <div class="ap-times" style="height:${H}px">${hours.map((h) => `<div style="height:${HOUR_H}px">${String(h).padStart(2, '0')}:00</div>`).join('')}</div>
    ${cols.map((c) => `<div class="ap-col ${c.day === today() ? 'is-today' : ''}" data-day="${c.day}" data-nv="${c.nv}" data-start="${start}" style="height:${H}px;background-size:100% ${HOUR_H}px" aria-label="Bấm vào giờ trống để đặt lịch">
      ${c.day === today() && nowM >= start * 60 && nowM < end * 60 ? `<div class="ap-now" style="top:${((nowM - start * 60) / 60) * HOUR_H}px"></div>` : ''}
      ${lanes(c.list).map((it) => block(it, start)).join('')}</div>`).join('')}
  </div></div>
  <p class="small muted">Bấm vào ô giờ trống để đặt lịch nhanh, bấm vào lịch để sửa hoặc lập hoá đơn.</p>`;
}

function listView(rows) {
  if (!rows.length) return '<div class="card empty">Chưa có lịch hẹn nào trong 14 ngày này</div>';
  const days = [...new Set(rows.map((a) => a.thoi_gian.slice(0, 10)))];
  return days.map((d) => `<section class="card" style="margin-bottom:12px;padding:0"><h2 style="padding:14px 16px 0">${dayName(d)}${d === today() ? ' · Hôm nay' : ''}</h2>
    <div class="table-wrap"><table><tbody>${rows.filter((a) => a.thoi_gian.startsWith(d)).map((a) => { const s = APPT_STATUS[a.trang_thai]; return `<tr data-ap="${a.id}" style="cursor:pointer">
      <td class="strong" style="width:110px">${a.thoi_gian.slice(11, 16)}–${hhmm(mins(a.thoi_gian) + a.thoi_luong)}</td>
      <td><b>${esc(a.khach_ten || '')}</b><div class="small muted">${esc(a.khach_sdt || '')}</div></td>
      <td>${esc(a.dich_vu || '')}${a.ghi_chu ? `<div class="small muted">${esc(a.ghi_chu)}</div>` : ''}</td>
      <td>${esc(a.nhan_vien_ten || '')}</td><td><span class="badge ${s.cls}">${s.label}</span></td></tr>`; }).join('')}</tbody></table></div></section>`).join('');
}

// ---------- Form đặt / sửa lịch ----------
export function openForm(a, done, all = []) {
  const isNew = !a.id;
  const services = state.data.items.filter((i) => i.dang_kd && (i.loai === 'dich_vu' || i.loai === 'goi'));
  const staff = state.data.staff.filter((s) => s.dang_lam);
  const f = {
    khach: a.khach_id ? { id: a.khach_id, ten: a.khach_ten, sdt: a.khach_sdt, ma: a.khach_ma } : null,
    ten: '', sdt: '',
    date: a.thoi_gian ? a.thoi_gian.slice(0, 10) : a.date || today(),
    time: a.thoi_gian ? a.thoi_gian.slice(11, 16) : a.time || nextSlot(),
    dur: a.thoi_luong || 60,
    ids: [...(a.dich_vu_ids || [])],
    nv: a.nhan_vien_id || a.nhan_vien_id === 0 ? String(a.nhan_vien_id) : '',
    note: a.ghi_chu || '',
  };
  const s = APPT_STATUS[a.trang_thai] || APPT_STATUS.dat;
  const m = openModal({
    title: isNew ? 'Đặt lịch hẹn' : `Lịch hẹn · ${s.label}`,
    wide: true,
    body: `<div class="stack" style="gap:14px">
      <div><div class="field-label">Khách hàng</div><div id="kh-box"></div></div>
      <div class="form-grid">
        <label class="field">Ngày<input type="date" id="f-date" value="${f.date}" required></label>
        <label class="field">Giờ<input type="time" id="f-time" value="${f.time}" step="900" required></label>
        <label class="field">Thời lượng<select id="f-dur">${DUR.map((d) => `<option value="${d}" ${d === f.dur ? 'selected' : ''}>${d < 60 ? d + ' phút' : `${Math.floor(d / 60)} giờ${d % 60 ? ' ' + (d % 60) + ' phút' : ''}`}</option>`).join('')}</select></label>
        <label class="field">Người làm<select id="f-nv"><option value="">Chưa chọn</option>${staff.map((x) => `<option value="${x.id}" ${String(x.id) === f.nv ? 'selected' : ''}>${esc(x.ten)}</option>`).join('')}</select></label>
      </div>
      <div><div class="field-label">Dịch vụ</div>
        <div class="pills" id="f-svc-chips" style="margin-bottom:6px"></div>
        <div style="position:relative"><input id="f-svc" placeholder="Gõ tên dịch vụ để thêm" autocomplete="off" style="width:100%" aria-label="Tìm dịch vụ"><div class="dropdown" id="f-svc-dd" hidden></div></div></div>
      <label class="field">Ghi chú<textarea id="f-note" rows="2" placeholder="Ví dụ: khách muốn làm phòng riêng, dị ứng…">${esc(f.note)}</textarea></label>
      <div id="f-warn" class="small warn"></div>
      ${a.hoa_don_ma ? `<div class="small">Đã lập hoá đơn <b>${esc(a.hoa_don_ma)}</b></div>` : ''}
    </div>`,
    foot: `${isNew ? '' : `<div class="row" style="gap:6px;margin-right:auto;flex-wrap:wrap">
        ${a.trang_thai !== 'da_den' ? `<button class="btn-primary" data-st="bill">${icon('cart', 16)}Khách đến · Lập hoá đơn</button>` : ''}
        ${a.trang_thai === 'dat' ? '<button data-st="khong_den">Không đến</button><button class="btn-danger" data-st="huy">Huỷ hẹn</button>' : ''}
        ${a.trang_thai === 'huy' || a.trang_thai === 'khong_den' ? '<button data-st="dat">Đặt lại</button>' : ''}</div>`}
      <button data-close2>Đóng</button><button class="btn-primary" id="f-save">${isNew ? 'Đặt lịch' : 'Lưu thay đổi'}</button>`,
    onOpen: (el, close) => {
      const $ = (sel) => el.querySelector(sel);
      // --- Khách: tìm theo tên / SĐT; không có thì tạo khách mới khi lưu ---
      const drawKh = () => {
        const box = $('#kh-box');
        if (f.khach) {
          box.innerHTML = `<div class="ap-kh"><div><b>${esc(f.khach.ten)}</b> <span class="muted">${esc(f.khach.sdt || '')}${f.khach.ma ? ' · ' + esc(f.khach.ma) : ''}</span>
            ${f.khach.buoi_con ? `<div class="small ok">Còn ${f.khach.buoi_con} buổi thẻ liệu trình</div>` : ''}</div><button class="btn-sm" id="kh-change">Đổi khách</button></div>`;
          $('#kh-change').onclick = () => { f.khach = null; drawKh(); $('#kh-sdt').focus(); };
          return;
        }
        box.innerHTML = `<div class="form-grid" style="position:relative">
            <label class="field">Số điện thoại<input id="kh-sdt" inputmode="tel" autocomplete="off" value="${esc(f.sdt)}" placeholder="09xx xxx xxx"></label>
            <label class="field">Tên khách<input id="kh-ten" autocomplete="off" value="${esc(f.ten)}" placeholder="Tên khách"></label>
            <div class="dropdown" id="kh-dd" hidden style="top:100%;left:0;right:0"></div></div>
          <div class="small muted" id="kh-hint">Gõ số điện thoại hoặc tên để tìm khách cũ. Không có trong danh sách thì app tự thêm khách mới khi đặt lịch.</div>`;
        let timer;
        const search = (val) => {
          clearTimeout(timer);
          const qv = val.trim();
          const dd = $('#kh-dd'), hint = $('#kh-hint');
          if (qv.length < 2) { dd.hidden = true; hint.textContent = 'Gõ số điện thoại hoặc tên để tìm khách cũ. Không có trong danh sách thì app tự thêm khách mới khi đặt lịch.'; return; }
          timer = setTimeout(async () => {
            const list = await api(`/api/customers?q=${encodeURIComponent(qv)}&limit=6`).catch(() => []);
            if (!el.isConnected || !$('#kh-dd')) return;
            dd.innerHTML = list.map((k) => `<button type="button" data-k="${k.id}"><b>${esc(k.ten)}</b> <span class="muted">${esc(k.sdt || '')}</span>${k.buoi_con ? ` <span class="small ok">· còn ${k.buoi_con} buổi</span>` : ''}</button>`).join('');
            dd.hidden = !list.length;
            hint.innerHTML = list.length ? 'Chọn khách cũ trong danh sách, hoặc gõ tiếp để thêm <b>khách mới</b>.' : '<b class="ok">Khách mới</b> · sẽ được thêm vào danh sách khách khi đặt lịch.';
            dd.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => { f.khach = list.find((k) => String(k.id) === b.dataset.k); drawKh(); });
          }, 220);
        };
        $('#kh-sdt').oninput = (e) => { f.sdt = e.target.value; search(e.target.value); };
        $('#kh-ten').oninput = (e) => { f.ten = e.target.value; search(e.target.value); };
      };
      drawKh();
      // --- Dịch vụ: chọn nhiều, gõ để tìm ---
      const drawChips = () => {
        $('#f-svc-chips').innerHTML = f.ids.map((id) => { const it = services.find((x) => x.id === id) || state.data.items.find((x) => x.id === id); return `<span class="pill active">${esc(it ? it.ten : 'Dịch vụ #' + id)}<button type="button" class="ap-x" data-rm="${id}" aria-label="Bỏ">×</button></span>`; }).join('') || '<span class="small muted">Chưa chọn dịch vụ</span>';
        $('#f-svc-chips').querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { f.ids = f.ids.filter((x) => String(x) !== b.dataset.rm); drawChips(); });
      };
      drawChips();
      const svc = $('#f-svc'), dd = $('#f-svc-dd');
      const norm = (x) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
      svc.oninput = () => {
        const qv = norm(svc.value.trim());
        const list = qv ? services.filter((x) => norm(x.ten).includes(qv) && !f.ids.includes(x.id)).slice(0, 8) : [];
        dd.innerHTML = list.map((x) => `<button type="button" data-s="${x.id}">${esc(x.ten)} <span class="muted small">${esc(x.nhom || '')}</span></button>`).join('');
        dd.hidden = !list.length;
        dd.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { f.ids.push(Number(b.dataset.s)); svc.value = ''; dd.hidden = true; drawChips(); svc.focus(); });
      };
      svc.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); const b = dd.querySelector('[data-s]'); if (b) b.click(); } };
      // --- Cảnh báo trùng giờ của người làm ---
      const warn = () => {
        const nv = $('#f-nv').value, d = $('#f-date').value, t = $('#f-time').value, dur = Number($('#f-dur').value);
        if (!nv || !d || !t) { $('#f-warn').textContent = ''; return; }
        const s0 = mins(`${d} ${t}`), e0 = s0 + dur;
        const clash = all.find((x) => x.id !== a.id && String(x.nhan_vien_id) === nv && x.trang_thai === 'dat' && x.thoi_gian.startsWith(d) && mins(x.thoi_gian) < e0 && mins(x.thoi_gian) + x.thoi_luong > s0);
        $('#f-warn').textContent = clash ? `Lưu ý: ${$('#f-nv').selectedOptions[0].text} đã có lịch ${clash.thoi_gian.slice(11, 16)} với ${clash.khach_ten || 'khách khác'}.` : '';
      };
      ['#f-nv', '#f-date', '#f-time', '#f-dur'].forEach((sel) => $(sel).addEventListener('change', warn));
      warn();
      el.querySelector('[data-close2]').onclick = close;

      const body = () => {
        const b = {
          thoi_gian: `${$('#f-date').value} ${$('#f-time').value}`, thoi_luong: Number($('#f-dur').value),
          dich_vu_ids: f.ids, nhan_vien_id: $('#f-nv').value ? Number($('#f-nv').value) : null, ghi_chu: $('#f-note').value,
        };
        if (!isNew) b.id = a.id;
        if (f.khach) b.khach_id = f.khach.id;
        else b.khach_moi = { ten: f.ten.trim(), sdt: f.sdt.trim() };
        return b;
      };
      const save = async () => {
        const b = body();
        if (!$('#f-date').value || !$('#f-time').value) return toast('Chọn ngày và giờ hẹn', 'error');
        if (!b.khach_id && !b.khach_moi.ten && !b.khach_moi.sdt) return toast('Nhập số điện thoại hoặc tên khách', 'error');
        const btn = $('#f-save'); btn.disabled = true;
        try { const res = await api('/api/appointments', b); close(); toast(isNew ? `Đã đặt lịch ${dmy(b.thoi_gian)} lúc ${b.thoi_gian.slice(11)}` : 'Đã lưu lịch hẹn'); if (done) done(res); return res; } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
        return null;
      };
      $('#f-save').onclick = save;
      const orig = isNew ? '' : JSON.stringify(body());
      el.querySelectorAll('[data-st]').forEach((btn) => btn.onclick = async () => {
        const k = btn.dataset.st;
        try {
          if (k === 'bill') {
            // Lưu thay đổi (nếu có) rồi chuyển sang Bán hàng với khách và dịch vụ đã đặt
            const cur = body();
            const res = JSON.stringify(cur) === orig ? a : await api('/api/appointments', cur);
            state.posPrefill = { khach_id: res.khach_id, dich_vu_ids: res.dich_vu_ids, nhan_vien_id: res.nhan_vien_id, lich_hen_id: res.id, ghi_chu: res.ghi_chu || '' };
            close();
            location.hash = '#/ban-hang';
            return;
          }
          await api('/api/appointments', { id: a.id, trang_thai: k });
          close(); toast({ huy: 'Đã huỷ lịch hẹn', khong_den: 'Đã ghi khách không đến', dat: 'Đã đặt lại lịch' }[k]);
          if (done) done();
        } catch (e) { toast(e.message, 'error'); }
      });
    },
  });
  return m;
}

function nextSlot() {
  const d = new Date(); const m = Math.ceil((d.getHours() * 60 + d.getMinutes() + 15) / 15) * 15;
  return hhmm(Math.min(Math.max(m, DEFAULT_START * 60), 22 * 60));
}
