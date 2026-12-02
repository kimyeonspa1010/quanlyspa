// Khách hàng: danh sách, hồ sơ, thẻ liệu trình, hoàn / huỷ thẻ, thu nợ
import { api, state, esc, money, vnd, fmtDate, icon, toast, openModal, bindMoneyInputs, parseMoney, isOwner } from '../core.js';
import { showInvoice } from './invoices.js';
import { openForm as openAppointment, APPT_STATUS } from './appointments.js';

const st = { q: '' };

export async function renderCustomers(view) {
  const draw = async () => {
    const rows = await api('/api/customers?limit=300&q=' + encodeURIComponent(st.q));
    view.innerHTML = `<div class="page-head"><h1>Khách hàng</h1><div class="row">
        <label class="search" style="flex:0 1 320px">${icon('search')}<input id="s" placeholder="Tên, SĐT hoặc mã khách" value="${esc(st.q)}"></label>
        <button class="btn-primary w-only" id="add">${icon('plus')}Thêm khách</button></div></div>
      <div class="card" style="padding:0"><div class="table-wrap"><table>
        <thead><tr><th>Khách hàng</th><th>Số điện thoại</th><th class="num">Buổi liệu trình còn</th><th class="num">Công nợ</th><th>Lần đến gần nhất</th></tr></thead>
        <tbody>${rows.map((k) => `<tr class="click" data-id="${k.id}"><td><span class="strong">${esc(k.ten)}</span> <span class="muted small">${esc(k.ma)}</span></td>
          <td>${esc(k.sdt || '')}</td><td class="num">${k.buoi_con ? `<span class="badge warn">${k.buoi_con} buổi</span>` : '<span class="muted">–</span>'}</td>
          <td class="num ${k.cong_no ? 'danger strong' : 'muted'}">${k.cong_no ? money(k.cong_no) : '–'}</td><td>${fmtDate(k.lan_cuoi)}</td></tr>`).join('')
        || '<tr><td colspan="5" class="empty">Không tìm thấy khách</td></tr>'}</tbody></table></div>
        <div class="small muted" style="padding:10px 12px">Hiển thị tối đa 300 khách, sắp theo lần đến gần nhất. Gõ tên hoặc SĐT để tìm.</div></div>`;
    let tm; view.querySelector('#s').oninput = (e) => { clearTimeout(tm); tm = setTimeout(() => { st.q = e.target.value; draw().then(() => { const s = view.querySelector('#s'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }); }, 300); };
    view.querySelector('#add').onclick = () => editCustomer(null, (id) => { location.hash = '#/khach-hang/' + id; });
    view.querySelectorAll('[data-id]').forEach((tr) => tr.onclick = () => { location.hash = '#/khach-hang/' + tr.dataset.id; });
  };
  await draw();
}

const TT = { dang_dung: ['Đang dùng', 'ok'], het: ['Đã dùng hết', ''], da_hoan: ['Đã hoàn', 'warn'], da_huy: ['Đã huỷ', 'danger'] };

export async function renderCustomer(view, id) {
  const k = await api('/api/customers/' + id);
  const active = k.the.filter((t) => t.trang_thai === 'dang_dung');
  view.innerHTML = `<div class="page-head"><div><a href="#/khach-hang">← Khách hàng</a><h1 style="margin-top:4px">${esc(k.ten)}</h1>
      <div class="muted">${esc(k.sdt || 'Chưa có SĐT')} · ${esc(k.ma)}${k.ngay_sinh ? ' · Sinh nhật ' + fmtDate(k.ngay_sinh) : ''}${k.ngay_tao ? ' · Khách từ ' + fmtDate(k.ngay_tao) : ''}</div></div>
      <div class="row w-only"><button id="edit">Sửa hồ sơ</button><button id="book">${icon('calendar', 16)}Đặt lịch</button><a class="btn btn-primary" href="#/ban-hang/${k.id}">Lập hoá đơn</a></div></div>
    <div class="kpis">
      <div class="card kpi"><div class="label">Tổng đã chi</div><div class="value">${money(k.tong_chi.s)}</div><div class="sub">${k.tong_chi.n} hoá đơn</div></div>
      <div class="card kpi"><div class="label">Thẻ liệu trình đang dùng</div><div class="value">${active.length}</div><div class="sub">còn ${active.reduce((s, t) => s + t.tong_buoi - t.da_dung - t.da_hoan, 0)} buổi</div></div>
      <div class="card kpi"><div class="label">Công nợ</div><div class="value ${k.cong_no ? 'danger' : ''}">${money(k.cong_no)}</div>${k.cong_no ? '<div class="sub w-only"><a href="#" id="paydebt">Thu nợ</a></div>' : ''}</div>
    </div>
    <div class="cols">
      <div class="main stack">
        <section class="card"><h2>Thẻ liệu trình</h2>
          ${k.the.length ? `<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(280px,1fr))">${k.the.map((t) => {
            const con = t.tong_buoi - t.da_dung - t.da_hoan;
            const [lbl, cls] = TT[t.trang_thai] || [t.trang_thai, ''];
            return `<div class="card" style="box-shadow:none">
              <div class="spread"><b>${esc(t.ten)}</b><span class="badge ${cls}">${lbl}</span></div>
              <div class="progress" aria-label="Đã dùng ${t.da_dung}/${t.tong_buoi} buổi">${Array.from({ length: Math.min(t.tong_buoi, 30) }, (_, i) => `<span class="${i < t.da_dung ? 'on' : ''}"></span>`).join('')}</div>
              <div class="small">Đã dùng <b>${t.da_dung}/${t.tong_buoi}</b> buổi${t.da_hoan ? ` · hoàn/huỷ ${t.da_hoan}` : ''} · còn <b>${con}</b></div>
              <div class="small muted">Mua ${fmtDate(t.ngay_ban)} · ${money(t.gia_ban)}đ · ${t.lan_dung_cuoi ? 'dùng gần nhất ' + fmtDate(t.lan_dung_cuoi) : 'chưa dùng buổi nào'}</div>
              ${t.trang_thai === 'dang_dung' ? `<div class="small">Giá trị còn lại: <b>${vnd(t.gia_tri_con_lai)}</b></div>
                ${isOwner() && !state.readOnly ? `<div class="row" style="margin-top:10px;gap:6px"><button class="btn-sm" data-refund="${t.id}">Hoàn thẻ</button><button class="btn-sm btn-danger" data-void="${t.id}">Huỷ thẻ</button></div>` : ''}` : ''}
            </div>`; }).join('')}</div>` : '<div class="muted">Khách chưa mua gói liệu trình nào</div>'}
          ${k.lich_su_the.length ? `<h3 style="margin-top:14px">Lịch sử hoàn / huỷ thẻ</h3>${k.lich_su_the.map((x) => `<div class="small">${fmtDate(x.thoi_gian, true)} · ${x.kieu === 'hoan' ? 'Hoàn' : 'Huỷ'} ${esc(x.ten)} · ${x.so_buoi} buổi${x.so_tien ? ' · trả ' + vnd(x.so_tien) : ''} · ${esc(x.ly_do)} · duyệt: ${esc(x.nguoi_duyet || '')}</div>`).join('')}` : ''}
        </section>
        ${(k.lich_hen || []).length ? `<section class="card"><h2>Lịch hẹn</h2>${k.lich_hen.map((a) => `<div class="spread" style="padding:6px 0;border-top:1px solid var(--line-soft)">
          <span><b>${a.thoi_gian.slice(11, 16)}</b> ${fmtDate(a.thoi_gian)} · ${esc(a.dich_vu || 'Chưa chọn dịch vụ')}${a.nhan_vien_ten ? ' · ' + esc(a.nhan_vien_ten) : ''}</span>
          <span class="badge ${(APPT_STATUS[a.trang_thai] || {}).cls || ''}">${(APPT_STATUS[a.trang_thai] || {}).label || a.trang_thai}</span></div>`).join('')}</section>` : ''}
        <section class="card" style="padding:0"><h2 style="padding:16px 16px 0">Lịch sử mua và điều trị</h2><div class="table-wrap"><table>
          <thead><tr><th>Ngày</th><th>Mã</th><th>Nội dung</th><th class="num">Tiền</th></tr></thead>
          <tbody>${k.hoa_don.map((h) => `<tr class="click" data-hd="${h.id}"><td>${fmtDate(h.thoi_gian)}</td><td>${esc(h.ma)}</td>
            <td>${esc(h.noi_dung || '')}${h.trang_thai === 'da_huy' ? ' <span class="badge danger">Đã huỷ</span>' : ''}</td><td class="num">${money(h.khach_can_tra)}${h.con_no ? `<div class="small danger">nợ ${money(h.con_no)}</div>` : ''}</td></tr>`).join('')
          || '<tr><td colspan="4" class="empty">Chưa có hoá đơn</td></tr>'}</tbody></table></div></section>
      </div>
      <aside class="side stack">
        <section class="card"><h2>Hồ sơ da</h2>
          <div class="stack" style="gap:8px">
            <div class="spread"><span class="muted">Loại da</span><span>${esc(k.loai_da || '–')}</span></div>
            <div class="spread"><span class="muted">Vấn đề da</span><span>${esc(k.van_de_da || '–')}</span></div>
            <div class="spread"><span class="muted">Dị ứng</span><span class="${k.di_ung ? 'danger strong' : ''}">${esc(k.di_ung || '–')}</span></div>
            <div><span class="muted">Ghi chú</span><div>${esc(k.ghi_chu || '–')}</div></div>
          </div></section>
        <section class="card"><h2>Thông tin</h2><div class="stack" style="gap:8px">
          <div class="spread"><span class="muted">Giới tính</span><span>${esc(k.gioi_tinh || '–')}</span></div>
          <div class="spread"><span class="muted">Địa chỉ</span><span>${esc(k.dia_chi || '–')}</span></div>
          <div class="spread"><span class="muted">Nguồn khách</span><span>${esc(k.nguon || '–')}</span></div></div></section>
      </aside>
    </div>`;
  const reload = () => renderCustomer(view, id);
  if (!state.readOnly) view.querySelector('#edit').onclick = () => editCustomer(k, reload);
  const book = view.querySelector('#book');
  if (book) book.onclick = () => openAppointment({ khach_id: k.id, khach_ten: k.ten, khach_sdt: k.sdt, khach_ma: k.ma }, reload);
  view.querySelectorAll('[data-hd]').forEach((tr) => tr.onclick = () => showInvoice(Number(tr.dataset.hd), reload));
  const pd = view.querySelector('#paydebt');
  if (pd) pd.onclick = (e) => { e.preventDefault(); payDebt(k, reload); };
  view.querySelectorAll('[data-refund]').forEach((b) => b.onclick = () => cardAction(k.the.find((t) => t.id === Number(b.dataset.refund)), 'hoan', reload));
  view.querySelectorAll('[data-void]').forEach((b) => b.onclick = () => cardAction(k.the.find((t) => t.id === Number(b.dataset.void)), 'huy', reload));
}

function cardAction(t, kieu, done) {
  const con = t.tong_buoi - t.da_dung - t.da_hoan;
  openModal({
    title: (kieu === 'hoan' ? 'Hoàn thẻ: ' : 'Huỷ thẻ: ') + t.ten,
    body: `<p style="margin:0">Thẻ còn <b>${con} buổi</b>, giá trị còn lại <b>${vnd(t.gia_tri_con_lai)}</b>.
      ${kieu === 'hoan' ? 'Hoàn thẻ sẽ trả tiền cho khách và tự tạo phiếu chi trong sổ quỹ.' : 'Huỷ thẻ sẽ khoá thẻ và <b>không</b> hoàn tiền.'}</p>
      ${kieu === 'hoan' ? `<div class="form-grid"><label class="field">Số tiền hoàn cho khách<input id="tien" data-money class="input-money" value="${money(t.gia_tri_con_lai)}"></label>
        <label class="field">Trả bằng<select id="pt"><option>Tiền mặt</option><option>Chuyển khoản</option></select></label></div>` : ''}
      <label class="field">Lý do *<textarea id="ly" placeholder="Ví dụ: khách chuyển nơi ở, không tiếp tục liệu trình"></textarea></label>`,
    foot: `<button class="${kieu === 'hoan' ? 'btn-primary' : 'btn-danger'}" data-ok>${kieu === 'hoan' ? 'Xác nhận hoàn thẻ' : 'Xác nhận huỷ thẻ'}</button>`,
    onOpen: (el, close) => {
      bindMoneyInputs(el);
      el.querySelector('[data-ok]').onclick = async () => {
        try {
          await api(`/api/cards/${t.id}/refund`, { kieu, ly_do: el.querySelector('#ly').value, so_tien: kieu === 'hoan' ? parseMoney(el.querySelector('#tien').value) : 0, phuong_thuc: kieu === 'hoan' ? el.querySelector('#pt').value : '' });
          toast(kieu === 'hoan' ? 'Đã hoàn thẻ và tạo phiếu chi' : 'Đã huỷ thẻ'); close(); done();
        } catch (e) { toast(e.message, 'error'); }
      };
    },
  });
}

function payDebt(k, done) {
  openModal({
    title: 'Thu nợ: ' + k.ten,
    body: `<div class="form-grid"><label class="field">Số tiền thu<input id="tien" data-money class="input-money" value="${money(k.cong_no)}"></label>
      <label class="field">Hình thức<select id="pt"><option>Tiền mặt</option><option>Chuyển khoản</option></select></label></div>`,
    foot: '<button class="btn-primary" data-ok>Thu nợ</button>',
    onOpen: (el, close) => {
      bindMoneyInputs(el);
      el.querySelector('[data-ok]').onclick = async () => {
        try { await api(`/api/customers/${k.id}/pay-debt`, { so_tien: parseMoney(el.querySelector('#tien').value), phuong_thuc: el.querySelector('#pt').value }); toast('Đã thu nợ'); close(); done(); }
        catch (e) { toast(e.message, 'error'); }
      };
    },
  });
}

export function editCustomer(k, done) {
  k = k || {};
  const f = (id, label, type = 'text', extra = '') => `<label class="field">${label}<input id="${id}" type="${type}" value="${esc(k[id] || '')}" ${extra}></label>`;
  openModal({
    title: k.id ? 'Sửa hồ sơ khách' : 'Thêm khách mới', wide: true,
    body: `<div class="form-grid">${f('ten', 'Tên khách *')}${f('sdt', 'Số điện thoại', 'tel')}${f('ngay_sinh', 'Ngày sinh', 'date')}
        <label class="field">Giới tính<select id="gioi_tinh"><option value=""></option>${['Nữ', 'Nam', 'Khác'].map((g) => `<option ${k.gioi_tinh === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
        ${f('dia_chi', 'Địa chỉ')}${f('nguon', 'Nguồn khách', 'text', 'list="nguon-list" placeholder="Facebook, giới thiệu…"')}</div>
      <datalist id="nguon-list"><option>Khách đến trực tiếp</option><option>Facebook</option><option>TikTok</option><option>Zalo</option><option>Bạn bè giới thiệu</option></datalist>
      <h3 style="margin:6px 0 0">Hồ sơ da</h3>
      <div class="form-grid">${f('loai_da', 'Loại da', 'text', 'list="da-list"')}${f('van_de_da', 'Vấn đề da')}${f('di_ung', 'Dị ứng')}</div>
      <datalist id="da-list"><option>Da thường</option><option>Da khô</option><option>Da dầu</option><option>Da hỗn hợp</option><option>Da nhạy cảm</option></datalist>
      <label class="field">Ghi chú<textarea id="ghi_chu">${esc(k.ghi_chu || '')}</textarea></label>`,
    foot: '<button class="btn-primary" data-ok>Lưu</button>',
    onOpen: (el, close) => {
      el.querySelector('[data-ok]').onclick = async () => {
        const body = { id: k.id };
        for (const x of ['ten', 'sdt', 'ngay_sinh', 'gioi_tinh', 'dia_chi', 'nguon', 'loai_da', 'van_de_da', 'di_ung', 'ghi_chu']) body[x] = el.querySelector('#' + x).value;
        try { const r = await api('/api/customers', body); toast('Đã lưu'); close(); done(r.id); } catch (e) { toast(e.message, 'error'); }
      };
    },
  });
}
