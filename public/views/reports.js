// Tổng quan & báo cáo theo ngày / tuần / tháng / quý / năm
import { api, esc, money, periodRange, periodPicker, bindPeriod, rangeLabel, LOAI } from '../core.js';

const st = { period: 'month', custom: {} };

function label(k) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(k)) return k.slice(8) + '/' + k.slice(5, 7);
  if (/^\d{4}-\d{2}$/.test(k)) return 'T' + Number(k.slice(5)) + '/' + k.slice(2, 4);
  if (/-T\d+$/.test(k)) return 'Tuần ' + Number(k.split('-T')[1]);
  if (/-Q\d$/.test(k)) return 'Q' + k.slice(-1) + '/' + k.slice(0, 4);
  return k;
}

// Biểu đồ cột: doanh thu và chi theo từng kỳ
function barChart(series) {
  if (!series.length) return '<div class="empty">Chưa có dữ liệu trong kỳ này</div>';
  const W = 760, H = 260, L = 56, B = 28, T = 12;
  const max = Math.max(...series.map((s) => Math.max(s.doanh_thu, s.chi)), 1);
  const step = Math.pow(10, Math.floor(Math.log10(max))) * (max / Math.pow(10, Math.floor(Math.log10(max))) > 5 ? 2 : 1);
  const top = Math.ceil(max / step) * step;
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const bw = (W - L - 10) / series.length;
  const w = Math.min(22, bw * 0.36);
  const ticks = [];
  for (let v = 0; v <= top + 1; v += step) ticks.push(v);
  const short = (v) => v >= 1e9 ? (v / 1e9).toLocaleString('vi-VN') + ' tỷ' : v >= 1e6 ? (v / 1e6).toLocaleString('vi-VN') + ' tr' : v >= 1e3 ? (v / 1e3) + 'k' : v;
  const every = Math.ceil(series.length / 16);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Biểu đồ doanh thu và chi theo kỳ">
    ${ticks.map((v) => `<line x1="${L}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}" stroke="#E6E9EE"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#566170">${short(v)}</text>`).join('')}
    ${series.map((s, i) => { const x = L + bw * i + bw / 2; return `<g><title>${label(s.k)}: doanh thu ${money(s.doanh_thu)}đ, chi ${money(s.chi)}đ</title>
      <rect x="${x - w - 1}" y="${y(s.doanh_thu)}" width="${w}" height="${Math.max(0, y(0) - y(s.doanh_thu))}" rx="3" fill="#0F766E"/>
      <rect x="${x + 1}" y="${y(s.chi)}" width="${w}" height="${Math.max(0, y(0) - y(s.chi))}" rx="3" fill="#E08A3C"/>
      ${i % every === 0 ? `<text x="${x}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#566170">${label(s.k)}</text>` : ''}</g>`; }).join('')}
  </svg>`;
}

export async function renderReports(view) {
  const draw = async () => {
    const range = periodRange(st.period, st.custom);
    const { from, to, group } = range;
    const r = await api(`/api/report?from=${from}&to=${to}&group=${group === 'day' && st.period === 'day' ? 'day' : group}`);
    const t = r.tong;
    const maxTop = Math.max(...r.top.map((x) => x.tt), 1);
    const maxChi = Math.max(...r.chi_theo_muc.map((x) => x.s), 1);
    view.innerHTML = `<div class="page-head"><div><h1>Tổng quan & báo cáo</h1><div class="muted">${rangeLabel(range)}</div></div>${periodPicker(st.period, st.custom)}</div>
      <div class="kpis">
        <div class="card kpi"><div class="label">Doanh thu</div><div class="value">${money(t.dt)}</div><div class="sub">${t.n} hoá đơn · ${t.kh} khách</div></div>
        <div class="card kpi"><div class="label">Thu – chi (sổ quỹ)</div><div class="value" style="font-size:18px"><span class="ok">+${money(t.thu)}</span> / <span class="danger">−${money(t.chi)}</span></div>
          <div class="sub">Chênh lệch <b class="${t.thu - t.chi >= 0 ? 'ok' : 'danger'}">${money(t.thu - t.chi)}</b></div></div>
        <div class="card kpi"><div class="label">Lãi gộp ước tính</div><div class="value">${money(t.dt - t.gia_von_hang)}</div><div class="sub">Doanh thu − giá vốn mỹ phẩm đã bán (${money(t.gia_von_hang)})</div></div>
        <div class="card kpi"><div class="label">Khách mới</div><div class="value">${t.khach_moi}</div><div class="sub">${t.buoi_tru_the} buổi trừ thẻ liệu trình</div></div>
      </div>
      <div class="cols">
        <div class="main stack">
          <section class="card"><div class="spread"><h2>Doanh thu và chi</h2><div class="legend"><span><i style="background:#0F766E"></i>Doanh thu</span><span><i style="background:#E08A3C"></i>Chi</span></div></div>
            ${barChart(r.series)}</section>
          <section class="card"><h2>Dịch vụ / sản phẩm bán chạy</h2>
            ${r.top.map((x) => `<div class="bar-row"><span>${esc(x.ten)} <span class="small muted">· ${esc(LOAI[x.loai] || '')} · ${x.sl} lượt</span></span><span class="num strong">${money(x.tt)}</span>
              <div class="bar"><span style="width:${(x.tt / maxTop) * 100}%"></span></div></div>`).join('') || '<div class="muted">Chưa có</div>'}</section>
        </div>
        <aside class="side stack">
          <section class="card"><h2>Cần chú ý</h2><div class="stack" style="gap:8px">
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
    bindPeriod(view, st, draw);
  };
  await draw();
}
