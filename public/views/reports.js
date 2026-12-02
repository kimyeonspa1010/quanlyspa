// Tổng quan & báo cáo, Phân tích doanh thu, Phân tích khách hàng — theo ngày / tuần / tháng / quý / năm, so với kỳ trước
import { api, esc, money, periodRange, periodPicker, bindPeriod, rangeLabel, today, LOAI } from '../core.js';

const st = { period: 'month', custom: {}, tab: 'tong-quan' };
const TABS = [['tong-quan', 'Tổng quan'], ['doanh-thu', 'Phân tích doanh thu'], ['khach-hang', 'Phân tích khách hàng']];
const C = { dt: '#0F766E', chi: '#E08A3C', gv: '#E08A3C', ln: '#1D4ED8', moi: '#0EA5A0', cu: '#1D4ED8', soft: '#99D3CB' };

function label(k, i, all) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(k)) return k.slice(8) + '/' + k.slice(5, 7);
  if (/^\d{4}-\d{2}$/.test(k)) return 'T' + Number(k.slice(5)) + '/' + k.slice(2, 4);
  if (/-T\d+$/.test(k)) return all && all.monthView ? 'Tuần ' + (i + 1) : 'Tuần ' + Number(k.split('-T')[1]);
  if (/-Q\d$/.test(k)) return 'Q' + k.slice(-1) + '/' + k.slice(0, 4);
  return k;
}
const short = (v) => { const a = Math.abs(v); return a >= 1e9 ? +(v / 1e9).toFixed(1) + ' tỷ' : a >= 1e6 ? +(v / 1e6).toFixed(1) + 'tr' : a >= 1e3 ? Math.round(v / 1e3) + 'k' : String(Math.round(v)); };
function niceTop(max) {
  if (max <= 0) return { top: 1, step: 1 };
  const p = Math.pow(10, Math.floor(Math.log10(max))), r = max / p;
  const step = (r > 5 ? 2 : r > 2 ? 1 : 0.5) * p;
  return { top: Math.ceil(max / step) * step, step };
}
function pct(cur, prev) {
  if (prev === null || prev === undefined || !prev) return '';
  const d = (cur - prev) / Math.abs(prev) * 100;
  if (!Number.isFinite(d)) return '';
  return `<span class="cmp ${d >= 0 ? 'up' : 'down'}" title="So với kỳ trước: ${money(prev)}">${d >= 0 ? '↑' : '↓'} ${Math.abs(d).toFixed(1).replace('.', ',')}%</span>`;
}

// Biểu đồ cột (có thể chồng cột) kèm đường
function chart(series, { bars = [], stack = false, lines = [], aria, labelCtx, height = 280, width = 1000 }) {
  if (!series.length) return '<div class="empty">Chưa có dữ liệu trong kỳ này</div>';
  const W = width, H = height, L = 58, B = 28, T = 14;
  const vals = series.flatMap((s) => [stack ? bars.reduce((a, b) => a + (s[b.key] || 0), 0) : Math.max(0, ...bars.map((b) => s[b.key] || 0)), ...lines.map((l) => s[l.key] || 0)]);
  const { top, step } = niceTop(Math.max(...vals, 0));
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const bw = (W - L - 10) / series.length;
  const nb = stack ? 1 : bars.length;
  const w = Math.max(3, Math.min(34, bw * (nb > 1 ? 0.36 : 0.55)));
  const every = Math.ceil(series.length / Math.max(4, Math.floor(W / 70)));
  const ticks = []; for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  const cx = (i) => L + bw * i + bw / 2;
  const path = (key) => series.map((s, i) => `${i ? 'L' : 'M'}${cx(i).toFixed(1)},${y(s[key] || 0).toFixed(1)}`).join('');
  return `<svg class="chart" style="height:auto;max-height:${Math.round(H * 1.25)}px" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">
    ${ticks.map((v) => `<line x1="${L}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}" stroke="#E6E9EE"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#566170">${short(v)}</text>`).join('')}
    ${series.map((s, i) => {
      const x = cx(i);
      let acc = 0;
      const rects = bars.map((b, j) => {
        const v = s[b.key] || 0;
        const x0 = stack ? x - w / 2 : x - (w * nb) / 2 - (nb - 1) + j * (w + 2);
        const y0 = stack ? y(acc + v) : y(v), h = stack ? y(acc) - y(acc + v) : y(0) - y(v);
        acc += v;
        return `<rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" rx="${stack ? 1.5 : 3}" fill="${b.color}"/>`;
      }).join('');
      const tip = [...bars, ...lines].map((b) => `${b.name}: ${money(s[b.key] || 0)}`).join(', ');
      return `<g><title>${label(s.k, i, labelCtx)}: ${tip}</title>${rects}<rect x="${x - bw / 2}" y="${T}" width="${bw}" height="${H - T - B}" fill="transparent"/>
        ${i % every === 0 ? `<text x="${x}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#566170">${label(s.k, i, labelCtx)}</text>` : ''}</g>`;
    }).join('')}
    ${lines.map((l) => `<path d="${path(l.key)}" fill="none" stroke="${l.color}" stroke-width="2.2" stroke-linejoin="round" ${l.dash ? 'stroke-dasharray="5 4"' : ''}/>
      ${series.length <= 31 ? series.map((s, i) => `<circle cx="${cx(i)}" cy="${y(s[l.key] || 0)}" r="2.6" fill="${l.color}"/>`).join('') : ''}`).join('')}
  </svg>`;
}
function spark(vals, color = C.dt) {
  if (vals.length < 2) return '';
  const W = 160, H = 34, max = Math.max(...vals, 1);
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * W).toFixed(1)},${(H - 2 - (v / max) * (H - 4)).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}
function bars(rows, { key = 'v', color = C.dt, fmt = money } = {}) {
  const max = Math.max(...rows.map((r) => r[key]), 1);
  return rows.map((r) => `<div class="bar-row"><span>${r.label}</span><span class="num strong">${fmt(r[key])}</span>
    <div class="bar"><span style="width:${(r[key] / max) * 100}%;background:${color}"></span></div></div>`).join('') || '<div class="muted">Chưa có</div>';
}
function daysIn(range, daily) {
  let from = range.from, to = range.to < today() ? range.to : today();
  if (range.all) { if (!daily.length) return 1; from = daily[0].k; to = daily[daily.length - 1].k; }
  const d = (s) => { const [a, b, c] = s.split('-').map(Number); return Date.UTC(a, b - 1, c); };
  return Math.max(1, Math.round((d(to) - d(from)) / 864e5) + 1);
}
function analyticsGroup(range) {
  if (range.unit === 'month') return 'week';
  return range.group;
}
const cardHead = (t, extra = '') => `<div class="spread"><h2>${t}</h2>${extra}</div>`;
const legend = (items) => `<div class="legend">${items.map(([c, n, line]) => `<span><i style="background:${c};${line ? 'height:3px;vertical-align:3px' : ''}"></i>${n}</span>`).join('')}</div>`;

export async function renderReports(view) {
  const draw = async () => {
    const range = periodRange(st.period, st.custom);
    const head = `<div class="page-head"><div><h1>${TABS.find((t) => t[0] === st.tab)[1] === 'Tổng quan' ? 'Tổng quan & báo cáo' : TABS.find((t) => t[0] === st.tab)[1]}</h1>
        <div class="muted">${rangeLabel(range)}${st.tab !== 'tong-quan' && range.prev ? ` · so với ${rangeLabel(range.prev)}` : ''}</div></div>${periodPicker(st.period, st.custom)}</div>
      <div class="subtabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${k === st.tab}" class="${k === st.tab ? 'active' : ''}">${l}</button>`).join('')}</div>`;
    let body;
    if (st.tab === 'tong-quan') body = await overview(range);
    else {
      const g = analyticsGroup(range);
      const prev = range.prev ? `&pfrom=${range.prev.from}&pto=${range.prev.to}` : '';
      const a = await api(`/api/analytics?from=${range.from}&to=${range.to}&group=${g}${prev}`);
      const ctx = { monthView: range.unit === 'month' };
      body = st.tab === 'doanh-thu' ? revenue(a.rev, range, ctx) : customers(a.cus, a.rev, range, ctx);
    }
    view.innerHTML = head + body;
    view.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { st.tab = b.dataset.tab; draw(); });
    bindPeriod(view, st, draw);
  };
  await draw();
}

// ---------- Tổng quan ----------
async function overview(range) {
  const { from, to, group } = range;
  const r = await api(`/api/report?from=${from}&to=${to}&group=${group}`);
  const t = r.tong;
  const maxTop = Math.max(...r.top.map((x) => x.tt), 1);
  const maxChi = Math.max(...r.chi_theo_muc.map((x) => x.s), 1);
  return `<div class="kpis">
      <div class="card kpi"><div class="label">Doanh thu</div><div class="value">${money(t.dt)}</div><div class="sub">${t.n} hoá đơn · ${t.kh} khách</div></div>
      <div class="card kpi"><div class="label">Thu – chi (sổ quỹ)</div><div class="value" style="font-size:18px"><span class="ok">+${money(t.thu)}</span> / <span class="danger">−${money(t.chi)}</span></div>
        <div class="sub">Chênh lệch <b class="${t.thu - t.chi >= 0 ? 'ok' : 'danger'}">${money(t.thu - t.chi)}</b></div></div>
      <div class="card kpi"><div class="label">Lãi gộp ước tính</div><div class="value">${money(t.dt - t.gia_von_hang)}</div><div class="sub">Doanh thu − giá vốn mỹ phẩm đã bán (${money(t.gia_von_hang)})</div></div>
      <div class="card kpi"><div class="label">Khách mới</div><div class="value">${t.khach_moi}</div><div class="sub">${t.buoi_tru_the} buổi trừ thẻ liệu trình</div></div>
    </div>
    <div class="cols">
      <div class="main stack">
        <section class="card">${cardHead('Doanh thu và chi', legend([[C.dt, 'Doanh thu'], [C.chi, 'Chi']]))}
          ${chart(r.series.map((s) => ({ ...s, dt: s.doanh_thu })), { bars: [{ key: 'dt', color: C.dt, name: 'Doanh thu' }, { key: 'chi', color: C.chi, name: 'Chi' }], aria: 'Biểu đồ doanh thu và chi theo kỳ', height: 260 })}</section>
        <section class="card"><h2>Dịch vụ / sản phẩm bán chạy</h2>
          ${r.top.map((x) => `<div class="bar-row"><span>${esc(x.ten)} <span class="small muted">· ${esc(LOAI[x.loai] || '')} · ${x.sl} lượt</span></span><span class="num strong">${money(x.tt)}</span>
            <div class="bar"><span style="width:${(x.tt / maxTop) * 100}%"></span></div></div>`).join('') || '<div class="muted">Chưa có</div>'}</section>
      </div>
      <aside class="side stack">
        <section class="card"><h2>Cần chú ý</h2><div class="stack" style="gap:8px">
          ${r.lichHen && r.lichHen.n ? `<div class="spread"><a href="#/lich-hen">Lịch hẹn hôm nay</a><b>${r.lichHen.n}</b></div><div class="small muted" style="margin-top:-6px">${r.lichHen.cho} khách đang chờ tới</div>` : ''}
          <div class="spread"><span>Tiền khách trả trước chưa dùng</span><b>${money(r.prepaid.v)}</b></div>
          <div class="small muted" style="margin-top:-6px">${r.prepaid.n} thẻ liệu trình còn ${r.prepaid.b} buổi</div>
          <div class="spread"><span>Khách đang nợ</span><b class="danger">${money(r.debt.s)}</b></div>
          <div class="small muted" style="margin-top:-6px">${r.debt.n} khách</div>
          ${r.negStock ? `<div><b class="warn">${r.negStock} mỹ phẩm có tồn kho âm</b><div class="small">KiotViet trước đây chưa theo dõi kho. Vào <a href="#/hang-hoa">Dịch vụ & hàng hoá</a> → Mỹ phẩm → Kiểm kho để nhập số tồn thực tế.</div></div>` : ''}
          ${r.lowStock.length ? `<div><b class="warn">Mỹ phẩm sắp hết</b><div class="small">${r.lowStock.map((x) => `${esc(x.ten)} (${x.ton})`).join(', ')}</div></div>` : ''}
          ${r.birthdays.length ? `<div><b>Sinh nhật hôm nay</b><div class="small">${r.birthdays.map((x) => `<a href="#/khach-hang/${x.id}">${esc(x.ten)}</a>`).join(', ')}</div></div>` : ''}
        </div></section>
        <section class="card"><h2>Chi theo loại</h2>
          ${r.chi_theo_muc.map((x) => `<div class="bar-row"><span>${esc(x.danh_muc)}</span><span class="num">${money(x.s)}</span><div class="bar"><span style="width:${(x.s / maxChi) * 100}%;background:#E08A3C"></span></div></div>`).join('') || '<div class="muted">Chưa có khoản chi</div>'}</section>
      </aside>
    </div>`;
}

// ---------- Phân tích doanh thu ----------
const WD = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
function revenue(r, range, ctx) {
  const c = r.cur, p = r.prev;
  const days = daysIn(range, r.daily);
  const perDt = (v) => short(v / days);
  const share = (v) => (c.dt ? (v / c.dt * 100).toFixed(1).replace('.', ',') + '%' : '—');
  const pay = [{ label: 'Tiền mặt', v: c.tm }, { label: 'Chuyển khoản', v: c.ck }, { label: 'POS / quẹt thẻ', v: c.pos }, { label: 'Khách còn nợ', v: c.no }].filter((x) => x.v);
  const types = r.byType.map((x) => ({ label: esc(LOAI[x.loai] || 'Khác') + ` <span class="small muted">· ${x.sl} lượt</span>`, v: x.tt }));
  const wd = [1, 2, 3, 4, 5, 6, 0].map((w) => { const x = r.byWeekday.find((z) => z.w === w) || { dt: 0, n: 0 }; return { label: `${WD[w]} <span class="small muted">· ${x.n} đơn</span>`, v: x.dt }; });
  const hours = r.byHour.map((x) => ({ k: String(x.h).padStart(2, '0') + 'h', dt: x.dt, n: x.n }));
  return `<div class="kpis">
      <div class="card kpi"><div class="label">Doanh thu thuần</div><div class="value">${money(c.dt)}${pct(c.dt, p && p.dt)}</div>
        ${spark(r.daily.map((x) => x.dt))}<div class="meta"><span><b>${perDt(c.dt)}</b>/ngày</span><span><b>${short(c.kh ? c.dt / c.kh : 0)}</b>/khách</span></div></div>
      <div class="card kpi"><div class="label">Chi phí giá vốn (mỹ phẩm)</div><div class="value">${money(c.gv)}${pct(c.gv, p && p.gv)}</div>
        <div class="meta"><span><b>${perDt(c.gv)}</b>/ngày</span><span><b>${share(c.gv)}</b> doanh thu</span></div></div>
      <div class="card kpi"><div class="label">Số hoá đơn</div><div class="value">${money(c.n)}${pct(c.n, p && p.n)}</div>
        ${spark(r.daily.map((x) => x.n), C.ln)}<div class="meta"><span><b>${(c.n / days).toFixed(1).replace('.', ',')}</b> đơn/ngày</span><span><b>${short(c.n ? c.dt / c.n : 0)}</b>/đơn</span></div></div>
      <div class="card kpi"><div class="label">Lợi nhuận gộp</div><div class="value">${money(c.ln)}${pct(c.ln, p && p.ln)}</div>
        <div class="meta"><span><b>${perDt(c.ln)}</b>/ngày</span><span><b>${share(c.ln)}</b> doanh thu</span></div></div>
    </div>
    <section class="card" style="margin-bottom:16px">${cardHead('Tổng quan doanh thu', legend([[C.dt, 'Doanh thu thuần'], [C.ln, 'Lợi nhuận gộp', 1], [C.gv, 'Giá vốn', 1]]))}
      ${chart(r.series, { bars: [{ key: 'dt', color: C.dt, name: 'Doanh thu thuần' }], lines: [{ key: 'ln', color: C.ln, name: 'Lợi nhuận gộp', dash: 1 }, { key: 'gv', color: C.gv, name: 'Giá vốn' }], aria: 'Biểu đồ doanh thu thuần, lợi nhuận gộp và giá vốn theo kỳ', labelCtx: ctx, height: 300 })}
      <div class="legend-table">
        <i style="background:${C.ln}"></i><span>Lợi nhuận gộp</span><span class="num">${money(c.ln)}</span><span>${pct(c.ln, p && p.ln) || '<span class="muted small">—</span>'}</span>
        <i style="background:${C.dt}"></i><span>Doanh thu thuần</span><span class="num">${money(c.dt)}</span><span>${pct(c.dt, p && p.dt) || '<span class="muted small">—</span>'}</span>
        <i style="background:${C.gv}"></i><span>Chi phí giá vốn</span><span class="num">${money(c.gv)}</span><span>${pct(c.gv, p && p.gv) || '<span class="muted small">—</span>'}</span>
      </div></section>
    <div class="grid2">
      <section class="card"><h2>Theo hình thức thanh toán</h2>${bars(pay)}</section>
      <section class="card"><h2>Theo loại</h2>${bars(types)}<p class="small muted" style="margin-bottom:0">Tính theo từng dòng hoá đơn, trước giảm giá cả hoá đơn.</p></section>
      <section class="card"><h2>Theo thứ trong tuần</h2>${bars(wd, { color: C.ln })}</section>
      <section class="card"><h2>Theo giờ trong ngày</h2>${chart(hours, { bars: [{ key: 'dt', color: C.soft, name: 'Doanh thu' }], aria: 'Doanh thu theo giờ trong ngày', height: 220, width: 440 })}</section>
      <section class="card"><h2>Dịch vụ / sản phẩm bán chạy</h2>${bars(r.top.map((x) => ({ label: `${esc(x.ten)} <span class="small muted">· ${x.sl} lượt</span>`, v: x.tt })))}</section>
    </div>`;
}

// ---------- Phân tích khách hàng ----------
function customers(cus, rev, range, ctx) {
  const c = cus.cur, p = cus.prev;
  const days = daysIn(range, rev.daily);
  const series = cus.series.map((s) => ({ ...s, cu: s.kh - s.moi }));
  const freq = [1, 2, 3].map((n) => ({ label: n === 3 ? '3 lần trở lên' : n + ' lần', v: (cus.freq.find((f) => f.lan === n) || { kh: 0 }).kh }));
  const dtCu = c.dt - c.dt_moi;
  return `<div class="kpis">
      <div class="card kpi"><div class="label">Khách giao dịch</div><div class="value">${money(c.kh)}${pct(c.kh, p && p.kh)}</div>
        ${spark(rev.daily.map((x) => x.kh), C.ln)}<div class="meta"><span>Khách mới <b>${money(c.moi)}</b></span><span>Khách cũ quay lại <b>${money(c.cu)}</b></span></div></div>
      <div class="card kpi"><div class="label">Tỷ lệ rời bỏ</div><div class="value">${c.roi_bo === undefined || c.roi_bo === null ? '—' : (c.roi_bo * 100).toFixed(1).replace('.', ',') + '%'}</div>
        <div class="sub">${p ? `${money(c.roi_bo_n || 0)} / ${money(p.kh)} khách của kỳ trước chưa quay lại trong kỳ này` : 'Chọn một kỳ cụ thể để so với kỳ trước'}</div></div>
      <div class="card kpi"><div class="label">Thời gian khách quay lại</div><div class="value">${c.quay_lai ? Math.round(c.quay_lai) + ' ngày' : '—'}</div>
        <div class="sub">Trung bình giữa hai lần ghé liên tiếp${p && p.quay_lai ? ` · kỳ trước ${Math.round(p.quay_lai)} ngày` : ''}</div></div>
      <div class="card kpi"><div class="label">Giá trị trung bình / khách</div><div class="value">${money(c.kh ? c.dt / c.kh : 0)}${pct(c.kh ? c.dt / c.kh : 0, p && p.kh ? p.dt / p.kh : 0)}</div>
        <div class="meta"><span>Doanh thu thuần <b>${short(c.dt)}</b></span><span><b>${(c.kh / days).toFixed(1).replace('.', ',')}</b> khách/ngày</span></div></div>
    </div>
    <section class="card" style="margin-bottom:16px">${cardHead('Lượng khách', legend([[C.moi, 'Khách mới'], [C.cu, 'Khách cũ quay lại']]))}
      ${chart(series, { bars: [{ key: 'moi', color: C.moi, name: 'Khách mới' }, { key: 'cu', color: C.cu, name: 'Khách cũ quay lại' }], stack: true, aria: 'Biểu đồ số khách mới và khách cũ quay lại theo kỳ', labelCtx: ctx, height: 280 })}
      <div class="legend-table">
        <i style="background:${C.moi}"></i><span>Khách mới</span><span class="num">${money(c.moi)}</span><span>${pct(c.moi, p && p.moi) || '<span class="muted small">—</span>'}</span>
        <i style="background:${C.cu}"></i><span>Khách cũ quay lại</span><span class="num">${money(c.cu)}</span><span>${pct(c.cu, p && p.cu) || '<span class="muted small">—</span>'}</span>
      </div></section>
    <div class="grid2">
      <section class="card"><h2>Doanh thu theo nhóm khách</h2>${bars([{ label: 'Khách mới (lần ghé đầu tiên)', v: c.dt_moi }, { label: 'Khách cũ quay lại', v: dtCu }])}
        <p class="small muted" style="margin-bottom:0">Doanh thu khách mới là tiền của lần ghé đầu tiên trong kỳ.</p></section>
      <section class="card"><h2>Số lần ghé trong kỳ</h2>${bars(freq, { color: C.ln, fmt: (v) => money(v) + ' khách' })}</section>
      <section class="card"><h2>Khách mới đến từ đâu</h2>${bars(cus.source.map((s) => ({ label: esc(s.nguon), v: s.kh })), { color: C.moi, fmt: (v) => money(v) + ' khách' })}</section>
      <section class="card"><h2>Khách chi tiêu nhiều nhất</h2>
        ${cus.top.length ? `<div class="table-wrap"><table><thead><tr><th>Khách</th><th class="num">Lần</th><th class="num">Chi tiêu</th></tr></thead><tbody>
          ${cus.top.map((k) => `<tr><td><a href="#/khach-hang/${k.id}">${esc(k.ten)}</a><div class="small muted">${esc(k.sdt || '')}</div></td><td class="num">${k.n}</td><td class="num strong">${money(k.dt)}</td></tr>`).join('')}
        </tbody></table></div>` : '<div class="muted">Chưa có</div>'}</section>
    </div>`;
}
