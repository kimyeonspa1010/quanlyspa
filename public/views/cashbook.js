// Sổ quỹ thu – chi
import { api, esc, money, fmtDate, icon, toast, openModal, bindMoneyInputs, parseMoney, periodRange, periodPicker, bindPeriod, rangeLabel } from '../core.js';

const st = { period: 'month', custom: {}, loai: '', dm: '', quy: '' };
// Tên quỹ hiển thị theo hình thức thanh toán
const QUY = { 'Tiền mặt': 'Tiền mặt', 'Chuyển khoản': 'Ngân hàng (chuyển khoản)', 'Thẻ': 'POS / quẹt thẻ', 'POS': 'POS / quẹt thẻ' };
const quyName = (pt) => QUY[pt] || pt;

export async function renderCashbook(view) {
  const draw = async () => {
    const range = periodRange(st.period, st.custom);
    const { from, to } = range;
    const d = await api(`/api/cashbook?from=${from}&to=${to}`);
    if (st.quy && !d.methods.includes(st.quy)) st.quy = '';
    const sum = (loai, pt) => d.sum.filter((x) => x.loai === loai && (!pt || x.phuong_thuc === pt)).reduce((a, b) => a + b.s, 0);
    const thu = sum('thu', st.quy), chi = sum('chi', st.quy);
    const dau = st.quy ? ((d.dau_ky_pt.find((x) => x.phuong_thuc === st.quy) || {}).s || 0) : d.dau_ky;
    const rows = d.rows.filter((r) => (!st.loai || r.loai === st.loai) && (!st.dm || r.danh_muc === st.dm) && (!st.quy || r.phuong_thuc === st.quy));
    const by = (loai) => d.methods.map((m) => `${quyName(m).split(' (')[0]} ${money(sum(loai, m))}`).join(' · ');
    view.innerHTML = `<div class="page-head"><h1>Sổ quỹ thu – chi</h1><div class="row w-only">
        <button id="thu">${icon('plus')}Phiếu thu</button><button class="btn-primary" id="chi">${icon('plus')}Phiếu chi</button></div></div>
      <div class="row" style="margin-bottom:12px;align-items:center">${periodPicker(st.period, st.custom)}
        <div class="seg" role="group" aria-label="Quỹ tiền"><button data-quy="" class="${!st.quy ? 'active' : ''}">Tổng quỹ</button>
          ${d.methods.map((m) => `<button data-quy="${esc(m)}" class="${st.quy === m ? 'active' : ''}">${esc(quyName(m))}</button>`).join('')}</div></div>
      <div class="kpis">
        <div class="card kpi"><div class="label">Quỹ đầu kỳ${st.quy ? ' · ' + esc(quyName(st.quy)) : ''}</div><div class="value">${money(dau)}</div><div class="sub">${rangeLabel(range)}</div></div>
        <div class="card kpi"><div class="label">Tổng thu</div><div class="value ok">${money(thu)}</div><div class="sub">${st.quy ? esc(quyName(st.quy)) : by('thu')}</div></div>
        <div class="card kpi"><div class="label">Tổng chi</div><div class="value danger">${money(chi)}</div><div class="sub">${st.quy ? esc(quyName(st.quy)) : by('chi')}</div></div>
        <div class="card kpi"><div class="label">Tồn quỹ cuối kỳ</div><div class="value">${money(dau + thu - chi)}</div>
          <div class="sub">${st.quy ? esc(quyName(st.quy)) : d.ton_theo_phuong_thuc.map((x) => `${esc(quyName(x.phuong_thuc).split(' (')[0])} ${money(x.s)}`).join(' · ')}</div></div>
      </div>
      <div class="card" style="padding:0">
        <div class="row" style="padding:12px"><div class="seg"><button data-lo="" class="${!st.loai ? 'active' : ''}">Tất cả</button><button data-lo="thu" class="${st.loai === 'thu' ? 'active' : ''}">Thu</button><button data-lo="chi" class="${st.loai === 'chi' ? 'active' : ''}">Chi</button></div>
          <select id="dm" aria-label="Loại thu chi"><option value="">Mọi loại thu / chi</option>${d.categories.map((c) => `<option ${st.dm === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
          <span class="muted small">${rows.length} phiếu</span></div>
        <div class="table-wrap"><table><thead><tr><th>Mã phiếu</th><th>Thời gian</th><th>Loại</th><th>Người nộp / nhận</th><th>Quỹ</th><th class="num">Số tiền</th></tr></thead>
        <tbody>${rows.map((r) => `<tr><td class="small">${esc(r.ma)}</td><td>${fmtDate(r.thoi_gian, true)}</td>
          <td>${esc(r.danh_muc)}${r.ghi_chu ? `<div class="small muted">${esc(r.ghi_chu)}</div>` : ''}</td><td>${esc(r.doi_tuong || '')}</td><td>${esc(quyName(r.phuong_thuc))}</td>
          <td class="num strong ${r.loai === 'thu' ? 'ok' : 'danger'}">${r.loai === 'thu' ? '+' : '−'}${money(r.so_tien)}</td></tr>`).join('')
        || '<tr><td colspan="6" class="empty">Không có phiếu nào</td></tr>'}</tbody></table></div></div>`;
    view.querySelectorAll('[data-quy]').forEach((b) => b.onclick = () => { st.quy = b.dataset.quy; draw(); });
    bindPeriod(view, st, draw);
    view.querySelectorAll('[data-lo]').forEach((b) => b.onclick = () => { st.loai = b.dataset.lo; draw(); });
    view.querySelector('#dm').onchange = (e) => { st.dm = e.target.value; draw(); };
    view.querySelector('#thu').onclick = () => voucher('thu', d.categories, draw);
    view.querySelector('#chi').onclick = () => voucher('chi', d.categories, draw);
  };
  await draw();
}

function voucher(loai, cats, done) {
  const defaults = loai === 'chi' ? ['MỸ PHẨM', 'ĐỒ TIÊU HAO', 'ĐỒ SPA', 'LƯƠNG NHÂN VIÊN', 'TIP NV', '1 THÁNG THUÊ NHÀ', 'ĐIỆN NƯỚC', 'QUẢNG CÁO', 'GIẶT SẤY', 'SHIP', 'Chi phí khác'] : ['Thu khác', 'Tiền khách trả'];
  const list = [...new Set([...cats, ...defaults])];
  openModal({
    title: loai === 'thu' ? 'Lập phiếu thu' : 'Lập phiếu chi',
    body: `<div class="form-grid">
      <label class="field">Số tiền *<input id="tien" data-money class="input-money" inputmode="numeric"></label>
      <label class="field">Loại ${loai} *<input id="dm" list="dm-list" placeholder="Chọn hoặc gõ mới"></label>
      <label class="field">Hình thức<select id="pt"><option>Tiền mặt</option><option>Chuyển khoản</option></select></label>
      <label class="field">${loai === 'thu' ? 'Người nộp' : 'Người nhận'}<input id="dt"></label>
      <label class="field">Thời gian<input id="tg" type="datetime-local"></label></div>
      <datalist id="dm-list">${list.map((c) => `<option>${esc(c)}</option>`).join('')}</datalist>
      <label class="field">Ghi chú<input id="gc"></label>`,
    foot: '<button class="btn-primary" data-ok>Lưu phiếu</button>',
    onOpen: (el, close) => {
      bindMoneyInputs(el);
      el.querySelector('[data-ok]').onclick = async () => {
        try {
          await api('/api/cashbook', { loai, so_tien: parseMoney(el.querySelector('#tien').value), danh_muc: el.querySelector('#dm').value, phuong_thuc: el.querySelector('#pt').value,
            doi_tuong: el.querySelector('#dt').value, thoi_gian: el.querySelector('#tg').value, ghi_chu: el.querySelector('#gc').value });
          toast('Đã lưu phiếu'); close(); done();
        } catch (e) { toast(e.message, 'error'); }
      };
    },
  });
}
