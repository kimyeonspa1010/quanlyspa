// Nhân viên & hoa hồng
import { api, state, esc, money, fmtDate, icon, toast, openModal, reloadData, periodRange, periodPicker, bindPeriod, rangeLabel, VAI_TRO, LOAI } from '../core.js';

const st = { period: 'month', custom: {}, tab: 'bao-cao' };

export async function renderStaff(view) {
  const draw = async () => {
    view.innerHTML = `<div class="page-head"><h1>Nhân viên & hoa hồng</h1>
      <div class="seg">${[['bao-cao', 'Hoa hồng & doanh số'], ['muc', 'Mức hoa hồng'], ['ds', 'Danh sách nhân viên']].map(([k, l]) => `<button data-t="${k}" class="${st.tab === k ? 'active' : ''}">${l}</button>`).join('')}</div></div>
      <div id="tab"></div>`;
    view.querySelectorAll('[data-t]').forEach((b) => b.onclick = () => { st.tab = b.dataset.t; draw(); });
    const box = view.querySelector('#tab');
    if (st.tab === 'bao-cao') await reportTab(box);
    else if (st.tab === 'muc') await rulesTab(box);
    else listTab(box, draw);
  };
  await draw();
}

async function reportTab(box) {
  const range = periodRange(st.period, st.custom);
  const { from, to } = range;
  const rows = (await api(`/api/staff-report?from=${from}&to=${to}`)).filter((r) => r.buoi || r.ds_tv || r.dang_lam);
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  box.innerHTML = `<div style="margin-bottom:12px">${periodPicker(st.period, st.custom)}</div>
    <div class="kpis">
      <div class="card kpi"><div class="label">Tổng hoa hồng</div><div class="value">${money(sum('hh_lam') + sum('hh_tv'))}</div><div class="sub">Làm ${money(sum('hh_lam'))} · Tư vấn ${money(sum('hh_tv'))}</div></div>
      <div class="card kpi"><div class="label">Tip</div><div class="value">${money(sum('tip'))}</div></div>
      <div class="card kpi"><div class="label">Lượt làm dịch vụ</div><div class="value">${sum('buoi')}</div><div class="sub">${sum('buoi_the')} lượt trừ thẻ liệu trình</div></div>
    </div>
    <div class="card" style="padding:0"><div class="table-wrap"><table>
      <thead><tr><th>Nhân viên</th><th class="num">Lượt làm</th><th class="num">Doanh số làm</th><th class="num">Doanh số tư vấn</th><th class="num">HH làm</th><th class="num">HH tư vấn</th><th class="num">Tip</th><th class="num">Tổng nhận</th></tr></thead>
      <tbody>${rows.map((r) => `<tr class="click" data-id="${r.id}"><td><span class="strong">${esc(r.ten)}</span> <span class="small muted">${esc(VAI_TRO[r.vai_tro])}${r.dang_lam ? '' : ' · đã nghỉ'}</span></td>
        <td class="num">${r.buoi}</td><td class="num">${money(r.ds_lam)}</td><td class="num">${money(r.ds_tv)}</td><td class="num">${money(r.hh_lam)}</td><td class="num">${money(r.hh_tv)}</td>
        <td class="num">${money(r.tip)}</td><td class="num strong">${money(r.hh_lam + r.hh_tv + r.tip)}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">Chưa có dữ liệu</td></tr>'}</tbody></table></div>
      <div class="small muted" style="padding:10px 12px">Hoa hồng tính theo mức trong tab "Mức hoa hồng" tại thời điểm bán. Hoá đơn cũ nhập từ KiotViet chỉ có doanh số, không có tiền hoa hồng.</div></div>`;
  bindPeriod(box, st, () => reportTab(box));
  box.querySelectorAll('[data-id]').forEach((tr) => tr.onclick = async () => {
    const r = rows.find((x) => x.id === Number(tr.dataset.id));
    const d = await api(`/api/staff/${r.id}/detail?from=${from}&to=${to}`);
    openModal({ title: `${r.ten}: ${rangeLabel(range)}`, wide: true,
      body: `<div class="table-wrap"><table><thead><tr><th>Thời gian</th><th>Hoá đơn</th><th>Khách</th><th>Dịch vụ</th><th>Vai trò</th><th class="num">Doanh số</th><th class="num">Hoa hồng</th><th class="num">Tip</th></tr></thead>
        <tbody>${d.map((x) => `<tr><td>${fmtDate(x.thoi_gian, true)}</td><td>${esc(x.ma)}</td><td>${esc(x.khach)}</td><td>${esc(x.ten)}${x.so_luong > 1 ? ' × ' + x.so_luong : ''}</td>
          <td>${x.vai_tro === 'lam' ? 'Làm' : 'Tư vấn'}</td><td class="num">${money(x.doanh_so)}</td><td class="num">${money(x.tien)}</td><td class="num">${money(x.tip)}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">Không có</td></tr>'}</tbody></table></div>` });
  });
}

async function rulesTab(box) {
  let rules = await api('/api/commission-rules');
  const items = state.data.items.filter((i) => i.dang_kd);
  const scopes = [
    ['loai:dich_vu', 'Tất cả dịch vụ lẻ'], ['loai:goi', 'Tất cả gói liệu trình (khi bán gói)'], ['loai:tru_the', 'Mỗi buổi trừ thẻ liệu trình'], ['loai:hang_hoa', 'Tất cả mỹ phẩm / hàng hoá'],
    ...state.data.groups.map((g) => [`nhom:${g.id}`, 'Nhóm: ' + g.ten]),
    ...items.map((i) => [`hang:${i.id}`, `${LOAI[i.loai]}: ${i.ten}`]),
  ];
  const draw = () => {
    box.innerHTML = `<div class="card">
      <p style="margin-top:0">Bạn tự đặt mức hoa hồng. Có thể đặt chung cho cả loại, cho từng nhóm, hoặc riêng từng dịch vụ.
        Khi tính, app ưu tiên <b>mức riêng của dịch vụ</b>, rồi tới <b>mức của nhóm</b>, cuối cùng là <b>mức chung của loại</b>.
        Buổi trừ thẻ liệu trình không có giá tiền, nên đặt hoa hồng theo <b>số tiền mỗi buổi</b>.</p>
      <div class="table-wrap"><table><thead><tr><th>Áp dụng cho</th><th>Hưởng khi</th><th>Tính theo</th><th class="num">Mức</th><th></th></tr></thead>
      <tbody>${rules.map((r, i) => `<tr>
        <td><select data-f="pham_vi" data-i="${i}" style="width:100%;min-width:240px">${scopes.map(([v, l]) => `<option value="${v}" ${r.pham_vi === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></td>
        <td><select data-f="vai_tro" data-i="${i}"><option value="lam">Làm dịch vụ</option><option value="tu_van" ${r.vai_tro === 'tu_van' ? 'selected' : ''}>Tư vấn bán</option></select></td>
        <td><select data-f="kieu" data-i="${i}"><option value="phan_tram">% doanh số</option><option value="tien" ${r.kieu === 'tien' ? 'selected' : ''}>Số tiền / lượt</option></select></td>
        <td class="num"><input data-f="gia_tri" data-i="${i}" type="number" min="0" step="any" value="${r.gia_tri}" style="width:120px;text-align:right" aria-label="Mức hoa hồng"></td>
        <td><button class="btn-sm" data-del="${i}">Xoá</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">Chưa có mức hoa hồng nào. Bấm "Thêm mức" để bắt đầu.</td></tr>'}</tbody></table></div>
      <div class="row w-only" style="margin-top:12px"><button data-add>${icon('plus')}Thêm mức</button><button class="btn-primary" data-save style="margin-left:auto">Lưu mức hoa hồng</button></div></div>`;
    box.querySelectorAll('[data-f]').forEach((el) => el.onchange = () => { rules[el.dataset.i][el.dataset.f] = el.dataset.f === 'gia_tri' ? Number(el.value) : el.value; });
    box.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => { rules.splice(Number(b.dataset.del), 1); draw(); });
    box.querySelector('[data-add]').onclick = () => { rules.push({ pham_vi: 'loai:dich_vu', vai_tro: 'lam', kieu: 'phan_tram', gia_tri: 0 }); draw(); };
    box.querySelector('[data-save]').onclick = async () => {
      const keys = rules.map((r) => r.pham_vi + '|' + r.vai_tro);
      if (new Set(keys).size !== keys.length) return toast('Có 2 dòng trùng "Áp dụng cho" và "Hưởng khi". Xoá bớt một dòng.', 'error');
      try { rules = await api('/api/commission-rules', { rules }); toast('Đã lưu mức hoa hồng'); draw(); } catch (e) { toast(e.message, 'error'); }
    };
  };
  draw();
}

function listTab(box, redraw) {
  const staff = state.data.staff;
  box.innerHTML = `<div class="card" style="padding:0"><div class="spread" style="padding:12px 16px"><span class="muted small">Chỉ chủ spa và thu ngân có mã PIN mới đăng nhập được. Kỹ thuật viên không cần PIN.</span>
      <button class="btn-primary w-only" data-add>${icon('plus')}Thêm nhân viên</button></div>
    <div class="table-wrap"><table><thead><tr><th>Tên</th><th>Vai trò</th><th>Đăng nhập</th><th>Trạng thái</th></tr></thead>
    <tbody>${staff.map((s) => `<tr class="click" data-id="${s.id}"><td class="strong">${esc(s.ten)}</td><td>${esc(VAI_TRO[s.vai_tro])}</td>
      <td>${s.vai_tro === 'ktv' ? '<span class="muted">Không</span>' : 'Bằng mã PIN'}</td><td>${s.dang_lam ? '<span class="badge ok">Đang làm</span>' : '<span class="badge">Đã nghỉ</span>'}</td></tr>`).join('')}</tbody></table></div></div>`;
  const edit = (s) => openModal({
    title: s.id ? 'Sửa nhân viên' : 'Thêm nhân viên',
    body: `<div class="form-grid"><label class="field">Tên *<input id="ten" value="${esc(s.ten || '')}"></label>
      <label class="field">Vai trò<select id="vai">${Object.entries(VAI_TRO).map(([k, l]) => `<option value="${k}" ${s.vai_tro === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field">Mã PIN mới (4–8 số)<input id="pin" inputmode="numeric" placeholder="${s.id ? 'Để trống = giữ nguyên' : 'Chỉ cần cho chủ / thu ngân'}"></label>
      <label class="field">Trạng thái<select id="dl"><option value="1">Đang làm</option><option value="0" ${s.id && !s.dang_lam ? 'selected' : ''}>Đã nghỉ</option></select></label></div>`,
    foot: '<button class="btn-primary" data-ok>Lưu</button>',
    onOpen: (el, close) => {
      el.querySelector('[data-ok]').onclick = async () => {
        const pin = el.querySelector('#pin').value.trim();
        try {
          await api('/api/staff', { id: s.id, ten: el.querySelector('#ten').value, vai_tro: el.querySelector('#vai').value, dang_lam: el.querySelector('#dl').value === '1', ...(pin || !s.id ? { ma_pin: pin } : {}) });
          await reloadData(); toast('Đã lưu'); close(); redraw();
        } catch (e) { toast(e.message, 'error'); }
      };
    },
  });
  box.querySelector('[data-add]').onclick = () => edit({ vai_tro: 'ktv' });
  if (!state.readOnly) box.querySelectorAll('[data-id]').forEach((tr) => tr.onclick = () => edit(staff.find((x) => x.id === Number(tr.dataset.id))));
}
