// Danh sách hoá đơn, xem chi tiết, in bill, huỷ hoá đơn
import { bankQrSvg } from '../qr.js';
import { api, state, esc, money, vnd, fmtDate, icon, toast, openModal, isOwner, periodRange, periodPicker, bindPeriod, rangeLabel, BANKS } from '../core.js';

const st = { period: 'day', custom: {}, q: '' };

export async function renderInvoices(view) {
  const draw = async () => {
    const range = periodRange(st.period, st.custom);
    const rows = await api(`/api/invoices?from=${range.from}&to=${range.to}&q=${encodeURIComponent(st.q)}`);
    const ok = rows.filter((r) => r.trang_thai === 'hoan_thanh');
    view.innerHTML = `<div class="page-head"><div><h1>Hoá đơn</h1><div class="muted">${rangeLabel(range)}</div></div>
      <div class="row">${periodPicker(st.period, st.custom)}
      <label class="search" style="flex:0 1 280px">${icon('search')}<input id="s" placeholder="Mã HĐ, tên, SĐT khách" value="${esc(st.q)}"></label></div></div>
      <div class="kpis">
        <div class="card kpi"><div class="label">Số hoá đơn</div><div class="value">${ok.length}</div></div>
        <div class="card kpi"><div class="label">Doanh thu</div><div class="value">${money(ok.reduce((s, r) => s + r.khach_can_tra, 0))}</div></div>
        <div class="card kpi"><div class="label">Tiền mặt / Chuyển khoản</div><div class="value" style="font-size:18px">${money(ok.reduce((s, r) => s + r.tien_mat, 0))} / ${money(ok.reduce((s, r) => s + r.chuyen_khoan, 0))}</div></div>
        <div class="card kpi"><div class="label">Ghi nợ</div><div class="value danger">${money(ok.reduce((s, r) => s + r.con_no, 0))}</div></div>
      </div>
      <div class="card" style="padding:0"><div class="table-wrap"><table>
        <thead><tr><th>Mã</th><th>Thời gian</th><th>Khách</th><th class="num">Khách trả</th><th class="num">Còn nợ</th><th>Trạng thái</th></tr></thead>
        <tbody>${rows.map((r) => `<tr class="click" data-id="${r.id}"><td class="strong">${esc(r.ma)}</td><td>${fmtDate(r.thoi_gian, true)}</td>
          <td>${esc(r.khach)} <span class="muted small">${esc(r.sdt || '')}</span></td><td class="num">${money(r.khach_can_tra)}</td>
          <td class="num ${r.con_no ? 'danger' : 'muted'}">${r.con_no ? money(r.con_no) : '–'}</td>
          <td>${r.trang_thai === 'da_huy' ? '<span class="badge danger">Đã huỷ</span>' : '<span class="badge ok">Hoàn thành</span>'}</td></tr>`).join('')
        || '<tr><td colspan="6" class="empty">Không có hoá đơn trong khoảng này</td></tr>'}</tbody></table></div></div>
      ${rows.length >= 5000 ? '<p class="small muted">Chỉ hiện 5.000 hoá đơn mới nhất. Chọn khoảng thời gian ngắn hơn để xem đủ.</p>' : ''}`;
    bindPeriod(view, st, draw);
    let tm; view.querySelector('#s').oninput = (e) => { clearTimeout(tm); tm = setTimeout(() => { st.q = e.target.value; draw().then(() => { const s = view.querySelector('#s'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }); }, 300); };
    view.querySelectorAll('[data-id]').forEach((tr) => tr.onclick = () => showInvoice(Number(tr.dataset.id), draw));
  };
  await draw();
}

export async function showInvoice(id, onChange) {
  const h = await api('/api/invoices/' + id);
  openModal({
    title: `Hoá đơn ${h.ma}`, wide: true,
    body: `<div class="spread"><div>${fmtDate(h.thoi_gian, true)} · ${esc(h.khach || 'Khách lẻ')} ${esc(h.sdt || '')}<div class="small muted">Thu ngân: ${esc(h.thu_ngan || '')}${h.nguon === 'kiotviet' ? ' · nhập từ KiotViet' : ''}</div></div>
        ${h.trang_thai === 'da_huy' ? '<span class="badge danger">Đã huỷ</span>' : '<span class="badge ok">Hoàn thành</span>'}</div>
      <div class="table-wrap"><table><thead><tr><th>Dịch vụ / sản phẩm</th><th class="num">SL</th><th class="num">Đơn giá</th><th class="num">Thành tiền</th><th>Nhân viên</th></tr></thead>
        <tbody>${h.lines.map((l) => `<tr><td>${esc(l.ten)}${l.con_lai != null ? ` <span class="small muted">(thẻ còn ${l.con_lai})</span>` : ''}</td><td class="num">${l.so_luong}</td><td class="num">${money(l.don_gia)}</td>
          <td class="num">${money(l.thanh_tien)}</td><td class="small">${l.ktv ? 'Làm: ' + esc(l.ktv) : ''}${l.tu_van ? (l.ktv ? '<br>' : '') + 'Tư vấn: ' + esc(l.tu_van) : ''}</td></tr>`).join('')}</tbody></table></div>
      <div class="totals" style="max-width:360px;margin-left:auto">
        <div class="spread"><span class="muted">Tổng tiền hàng</span><span class="num">${money(h.tong_tien_hang)}</span></div>
        ${h.giam_gia ? `<div class="spread"><span class="muted">Giảm giá</span><span class="num">−${money(h.giam_gia)}</span></div>` : ''}
        <div class="spread"><span class="strong">Khách cần trả</span><span class="num strong">${money(h.khach_can_tra)}</span></div>
        <div class="spread"><span class="muted">Tiền mặt · CK · Thẻ</span><span class="num">${money(h.tien_mat)} · ${money(h.chuyen_khoan)} · ${money(h.the)}</span></div>
        ${h.con_no ? `<div class="spread danger"><span>Còn nợ</span><span class="num">${money(h.con_no)}</span></div>` : ''}</div>
      ${h.ghi_chu ? `<div class="small muted">Ghi chú: ${esc(h.ghi_chu)}</div>` : ''}`,
    foot: `${isOwner() && !state.readOnly && h.trang_thai !== 'da_huy' ? '<button class="btn-danger" data-cancel>Huỷ hoá đơn</button>' : ''}<button class="btn-primary" data-print>${icon('print')}In lại bill</button>`,
    onOpen: (el, close) => {
      el.querySelector('[data-print]').onclick = () => printInvoice(h);
      const c = el.querySelector('[data-cancel]');
      if (c) c.onclick = () => {
        close();
        openModal({
          title: `Huỷ hoá đơn ${h.ma}`,
          body: `<p style="margin:0">Huỷ sẽ trả lại tồn kho, trả lại buổi đã trừ thẻ, xoá công nợ của hoá đơn và tạo phiếu chi hoàn ${vnd(h.khach_da_tra)} cho khách.</p>
            <label class="field">Lý do huỷ *<input id="ly" placeholder="Ví dụ: nhập nhầm dịch vụ"></label>`,
          foot: '<button class="btn-danger" data-ok>Xác nhận huỷ</button>',
          onOpen: (el2, close2) => {
            el2.querySelector('[data-ok]').onclick = async () => {
              try { await api(`/api/invoices/${h.id}/cancel`, { ly_do: el2.querySelector('#ly').value }); toast('Đã huỷ hoá đơn'); close2(); onChange && onChange(); }
              catch (e) { toast(e.message, 'error'); }
            };
          },
        });
      };
    },
  });
}

// In bill khổ 80mm (máy in nhiệt K80)
export function printInvoice(h, { draft = false } = {}) {
  const s = state.data.settings;
  // Mã QR chuyển khoản tạo ngay trong app (in được cả khi mất mạng).
  // Còn nợ: QR đúng số còn nợ. Chưa trả (bill tạm tính): QR đúng số cần trả. Đã trả đủ: QR tài khoản, khách tự nhập số tiền.
  let qr = '';
  if (s.in_qr_bill !== '0') {
    const amt = h.con_no > 0 ? h.con_no : (draft || !h.khach_da_tra) ? h.khach_can_tra : 0;
    const svg = bankQrSvg(s, amt, h.ma || 'Thanh toan', 150);
    const bank = (BANKS.find((b) => b[0] === s.ngan_hang) || [, s.ngan_hang])[1];
    if (svg) qr = `<hr><div class="c" style="font-weight:bold">${h.con_no > 0 ? `QUÉT MÃ ĐỂ TRẢ ${money(h.con_no)}đ` : amt ? `QUÉT MÃ ĐỂ CHUYỂN KHOẢN ${money(amt)}đ` : 'TÀI KHOẢN NHẬN CHUYỂN KHOẢN'}</div>
      <div class="c bill-qr">${svg}</div>
      <div class="c">${esc(bank)} · ${esc(s.so_tai_khoan)}</div>${s.chu_tai_khoan ? `<div class="c">${esc(s.chu_tai_khoan)}</div>` : ''}`;
  }
  document.getElementById('print-area').innerHTML = `<div class="bill">
    <h1>${esc(s.ten_spa || 'SPA')}</h1>
    ${s.dia_chi ? `<div class="c">${esc(s.dia_chi)}</div>` : ''}${s.sdt ? `<div class="c">ĐT: ${esc(s.sdt)}</div>` : ''}
    <hr><div class="c" style="font-weight:bold;font-size:14px">${draft ? 'PHIẾU TẠM TÍNH' : 'HOÁ ĐƠN BÁN HÀNG'}</div>
    <div>${draft ? '' : `Số: ${esc(h.ma)} · `}${fmtDate(h.thoi_gian, true)}</div>
    <div>Khách: ${esc(h.khach || 'Khách lẻ')} ${esc(h.sdt || '')}</div>
    <hr><table style="width:100%">${h.lines.map((l) => `<tr><td colspan="3">${esc(l.ten)}${l.con_lai != null ? ` (còn ${l.con_lai} buổi)` : ''}</td></tr>
      <tr><td>${l.so_luong} x ${money(l.don_gia)}</td><td></td><td style="text-align:right">${money(l.thanh_tien)}</td></tr>`).join('')}</table>
    <hr><table style="width:100%">
      <tr><td>Tổng tiền hàng</td><td style="text-align:right">${money(h.tong_tien_hang)}</td></tr>
      ${h.giam_gia ? `<tr><td>Giảm giá</td><td style="text-align:right">-${money(h.giam_gia)}</td></tr>` : ''}
      <tr><td><b>Khách cần trả</b></td><td style="text-align:right"><b>${money(h.khach_can_tra)}</b></td></tr>
      ${draft ? '' : `<tr><td>Đã trả</td><td style="text-align:right">${money(h.khach_da_tra)}</td></tr>`}
      ${h.con_no ? `<tr><td>Còn nợ</td><td style="text-align:right">${money(h.con_no)}</td></tr>` : ''}</table>
    ${h.the_moi && h.the_moi.length ? `<hr>${h.the_moi.map((t) => `<div>Thẻ ${esc(t.ma)}: ${esc(t.ten)} – ${t.tong_buoi} buổi</div>`).join('')}` : ''}
    ${qr}<hr><div class="c">${esc(s.loi_cam_on || 'Cảm ơn quý khách, hẹn gặp lại!')}</div></div>`;
  setTimeout(() => window.print(), 100);
}
