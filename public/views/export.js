// Xuất dữ liệu ra file Excel (dùng ở Thiết lập của máy quầy và bản web)
import { api, state, toast, icon, periodRange, periodPicker, bindPeriod, rangeLabel } from '../core.js';
import { makeXlsx, downloadBlob } from '../xlsx-export.js';

const KINDS = [
  ['hoa-don', 'Chi tiết hoá đơn', 'Từng dịch vụ, mỹ phẩm trong hoá đơn của kỳ đã chọn', true],
  ['so-quy', 'Sổ quỹ thu – chi', 'Phiếu thu, phiếu chi trong kỳ đã chọn', true],
  ['hoa-hong', 'Hoa hồng nhân viên', 'Từng lượt làm, tư vấn trong kỳ đã chọn', true],
  ['khach-hang', 'Khách hàng', 'Toàn bộ khách, tổng chi tiêu, buổi thẻ còn lại', false],
  ['the', 'Thẻ liệu trình', 'Tất cả thẻ, số buổi đã dùng và còn lại', false],
  ['hang-hoa', 'Dịch vụ & hàng hoá', 'Giá bán, giá vốn, tồn kho', false],
];
const st = { period: 'month', custom: {} };
const slug = (s) => String(s || 'QuanLySpa').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9]+/g, '');

export function renderExport(box) {
  const draw = () => {
    const range = periodRange(st.period, st.custom);
    box.innerHTML = `<h2>Xuất dữ liệu ra Excel</h2>
      <p class="small" style="margin-top:0">Hoá đơn, sổ quỹ và hoa hồng lấy theo kỳ bạn chọn. Khách hàng, thẻ và hàng hoá luôn xuất toàn bộ.</p>
      <div style="margin-bottom:10px" class="row">${periodPicker(st.period, st.custom)}<span class="small muted">${rangeLabel(range)}</span></div>
      <div class="export-grid">
        ${KINDS.map(([k, n, d]) => `<button data-x="${k}">${icon('download')}<span><b>${n}</b><small>${d}</small></span></button>`).join('')}
      </div>
      <button class="btn-primary" data-x="all" style="margin-top:12px">${icon('download')}Xuất tất cả vào một file</button>`;
    bindPeriod(box, st, draw);
    box.querySelectorAll('[data-x]').forEach((b) => b.onclick = () => run(b, b.dataset.x, range));
  };
  draw();
}

async function run(btn, kind, range) {
  const kinds = kind === 'all' ? KINDS.map((k) => k[0]) : [kind];
  const old = btn.innerHTML; btn.disabled = true; btn.textContent = 'Đang tạo file…';
  try {
    const sheets = [];
    for (const k of kinds) sheets.push(await api(`/api/export?kind=${k}&from=${range.from}&to=${range.to}`));
    const name = `${slug(state.data && state.data.settings.ten_spa)}-${kind === 'all' ? 'du-lieu' : kind}${KINDS.find((x) => x[0] === kind && !x[3]) ? '' : range.all ? '-tat-ca' : `-${range.from}_${range.to}`}.xlsx`;
    downloadBlob(makeXlsx(sheets), name);
    toast(`Đã tạo ${name} (${sheets.reduce((s, x) => s + x.rows.length, 0)} dòng)`);
  } catch (e) { toast(e.message, 'error'); }
  btn.disabled = false; btn.innerHTML = old;
}
