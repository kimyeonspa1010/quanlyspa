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
const kv = { period: 'day', custom: {} };
const KV_FILES = [
  ['kv-hoadon', 'Chi tiết hoá đơn', 'DanhSachChiTietHoaDon', 'Hoá đơn trong kỳ, từng dòng dịch vụ'],
  ['kv-soquy', 'Sổ quỹ', 'SoQuy', 'Phiếu thu, phiếu chi trong kỳ'],
  ['kv-khach', 'Khách hàng', 'DanhSachKhachHang', 'Khách tạo trong kỳ (chọn Tất cả thời gian để lấy toàn bộ)'],
  ['kv-the', 'Thẻ dịch vụ', 'DanhSachTheDichVu', 'Thẻ liệu trình bán trong kỳ'],
  ['kv-hang', 'Hàng hoá, dịch vụ', 'DanhSachSanPham', 'Luôn xuất toàn bộ'],
];
const slug = (s) => String(s || 'QuanLySpa').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9]+/g, '');

// Xuất theo đúng mẫu cột file của KiotViet: theo ngày, tháng, hoặc toàn bộ
export function renderKiotvietExport(box) {
  const draw = () => {
    const range = periodRange(kv.period, kv.custom);
    box.innerHTML = `<h2>Xuất sang KiotViet</h2>
      <p class="small" style="margin-top:0">File có <b>đúng tên cột như file KiotViet xuất ra</b>. Trên KiotViet, mục <b>Khách hàng</b> và <b>Hàng hoá</b> có nút <b>Nhập file</b> để đưa vào. Hoá đơn, sổ quỹ và thẻ dịch vụ cùng mẫu cột để lưu trữ, đối chiếu.</p>
      <div style="margin-bottom:10px" class="row">${periodPicker(kv.period, kv.custom)}<span class="small muted">${range.all ? 'Toàn bộ dữ liệu' : rangeLabel(range)}</span></div>
      <div class="export-grid">
        ${KV_FILES.map(([k, n, f, d]) => `<button data-kv="${k}">${icon('download')}<span><b>${n}</b><small>${f}.xlsx · ${d}</small></span></button>`).join('')}
      </div>
      <button class="btn-primary" data-kv="all" style="margin-top:12px">${icon('download')}Tải cả 5 file</button>`;
    bindPeriod(box, kv, draw);
    box.querySelectorAll('[data-kv]').forEach((b) => b.onclick = () => runKv(b, b.dataset.kv, range));
  };
  draw();
}
async function runKv(btn, kind, range) {
  const kinds = kind === 'all' ? KV_FILES.map((k) => k[0]) : [kind];
  const old = btn.innerHTML; btn.disabled = true; btn.textContent = 'Đang tạo file…';
  const stamp = range.all ? 'TatCa' : range.from === range.to ? range.from.split('-').reverse().join('') : `${range.from.split('-').reverse().join('')}-${range.to.split('-').reverse().join('')}`;
  try {
    let n = 0;
    for (const k of kinds) {
      const r = await api(`/api/export-kiotviet?kind=${k}&from=${range.from}&to=${range.to}&all=${range.all ? 1 : 0}`);
      downloadBlob(makeXlsx([r]), `${r.file}_KV${stamp}.xlsx`);
      n += r.rows.length;
      if (kinds.length > 1) await new Promise((ok) => setTimeout(ok, 600)); // trình duyệt chặn tải nhiều file cùng lúc
    }
    toast(`Đã xuất ${kinds.length} file KiotViet (${n} dòng)`);
  } catch (e) { toast(e.message, 'error'); }
  btn.disabled = false; btn.innerHTML = old;
}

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
