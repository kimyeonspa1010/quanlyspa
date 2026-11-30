// Dịch vụ, gói liệu trình, mỹ phẩm: danh sách, sửa giá, kiểm kho
import { api, state, esc, money, icon, toast, openModal, bindMoneyInputs, parseMoney, isOwner, reloadData, LOAI } from '../core.js';

const st = { loai: 'dich_vu', q: '', kiemKho: false, an: false };

export async function renderItems(view) {
  const draw = () => {
    const all = state.data.items;
    const ql = st.q.trim().toLowerCase();
    const rows = all.filter((i) => i.loai === st.loai && (st.an || i.dang_kd) && (!ql || i.ten.toLowerCase().includes(ql) || i.ma.toLowerCase().includes(ql)));
    const hh = st.loai === 'hang_hoa';
    const missingCost = all.filter((i) => i.loai === 'hang_hoa' && i.dang_kd && !i.gia_von).length;
    view.innerHTML = `<div class="page-head"><h1>Dịch vụ & hàng hoá</h1><div class="row">
        <label class="search" style="flex:0 1 280px">${icon('search')}<input id="s" placeholder="Tìm theo tên hoặc mã" value="${esc(st.q)}"></label>
        ${isOwner() && !state.readOnly ? `<button class="btn-primary" id="add">${icon('plus')}Thêm mới</button>` : ''}</div></div>
      <div class="row" style="margin-bottom:12px"><div class="seg">${Object.entries(LOAI).map(([k, l]) => `<button data-l="${k}" class="${st.loai === k ? 'active' : ''}">${l} (${all.filter((i) => i.loai === k && i.dang_kd).length})</button>`).join('')}</div>
        <label class="row small" style="gap:6px"><input type="checkbox" id="an" ${st.an ? 'checked' : ''} style="height:auto"> Hiện cả mục ngừng kinh doanh</label>
        ${hh && isOwner() && !state.readOnly ? `<button id="kk" class="${st.kiemKho ? 'btn-primary' : ''}" style="margin-left:auto">${st.kiemKho ? 'Lưu giá vốn & tồn kho' : 'Kiểm kho / nhập giá vốn'}</button>` : ''}</div>
      ${hh && missingCost ? `<div class="card" style="margin-bottom:12px;background:var(--warn-soft);border-color:#F5C89A">Có <b>${missingCost}</b> mỹ phẩm chưa có giá vốn. Bấm <b>Kiểm kho / nhập giá vốn</b> để điền giá vốn và số tồn thực tế, nhờ đó báo cáo lợi nhuận và tồn kho mới đúng.</div>` : ''}
      <div class="card" style="padding:0"><div class="table-wrap"><table>
        <thead><tr><th>Mã</th><th>Tên</th><th>Nhóm</th><th class="num">Giá bán</th>${hh ? '<th class="num">Giá vốn</th><th class="num">Tồn kho</th>' : ''}${st.loai === 'goi' ? '<th>Gồm</th>' : ''}${st.loai === 'dich_vu' ? '<th class="num">Phút</th>' : ''}<th>Trạng thái</th></tr></thead>
        <tbody>${rows.map((i) => `<tr class="${st.kiemKho ? '' : 'click'}" data-id="${i.id}"><td class="muted small">${esc(i.ma)}</td><td class="strong">${esc(i.ten)}</td><td>${esc(i.nhom || '')}</td>
          <td class="num">${money(i.gia_ban)}</td>
          ${hh ? (st.kiemKho ? `<td class="num"><input data-money class="input-money" data-von="${i.id}" value="${i.gia_von ? money(i.gia_von) : ''}" style="width:120px;height:34px" aria-label="Giá vốn ${esc(i.ten)}"></td>
              <td class="num"><input type="number" data-ton="${i.id}" value="${i.ton}" style="width:90px;height:34px;text-align:right" aria-label="Tồn kho ${esc(i.ten)}"></td>`
            : `<td class="num ${i.gia_von ? '' : 'warn'}">${i.gia_von ? money(i.gia_von) : 'chưa có'}</td><td class="num ${i.ton <= 3 ? 'danger strong' : ''}">${i.ton}</td>`) : ''}
          ${st.loai === 'goi' ? `<td class="small">${i.thanh_phan.map((c) => `${esc(c.ten)} × ${c.so_buoi}`).join(', ') || '<span class="danger">chưa khai báo</span>'}</td>` : ''}
          ${st.loai === 'dich_vu' ? `<td class="num">${i.thoi_luong || ''}</td>` : ''}
          <td>${i.dang_kd ? '<span class="badge ok">Đang bán</span>' : '<span class="badge">Ngừng</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Không có mục nào</td></tr>'}</tbody></table></div></div>`;
    view.querySelector('#s').oninput = (e) => { st.q = e.target.value; draw(); const s = view.querySelector('#s'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); };
    view.querySelectorAll('[data-l]').forEach((b) => b.onclick = () => { st.loai = b.dataset.l; st.kiemKho = false; draw(); });
    view.querySelector('#an').onchange = (e) => { st.an = e.target.checked; draw(); };
    const add = view.querySelector('#add'); if (add) add.onclick = () => editItem({ loai: st.loai, dang_kd: 1, thanh_phan: [] }, draw);
    if (!st.kiemKho && isOwner() && !state.readOnly) view.querySelectorAll('tr[data-id]').forEach((tr) => tr.onclick = () => editItem(all.find((i) => i.id === Number(tr.dataset.id)), draw));
    bindMoneyInputs(view);
    const kk = view.querySelector('#kk');
    if (kk) kk.onclick = async () => {
      if (!st.kiemKho) { st.kiemKho = true; return draw(); }
      kk.disabled = true;
      let n = 0;
      try {
        for (const i of rows) {
          const von = parseMoney(view.querySelector(`[data-von="${i.id}"]`).value);
          const ton = Number(view.querySelector(`[data-ton="${i.id}"]`).value) || 0;
          if (von !== i.gia_von || ton !== i.ton) { await api('/api/items', { ...i, nhom: i.nhom, gia_von: von, ton }); n++; }
        }
        toast(`Đã lưu ${n} mỹ phẩm`); st.kiemKho = false; await reloadData(); draw();
      } catch (e) { toast(e.message, 'error'); kk.disabled = false; }
    };
  };
  draw();
}

function editItem(it, done) {
  const services = state.data.items.filter((i) => i.loai === 'dich_vu' && i.dang_kd);
  const groups = state.data.groups.map((g) => g.ten);
  let comps = (it.thanh_phan || []).map((c) => ({ dich_vu_id: c.dich_vu_id, so_buoi: c.so_buoi }));
  const m = openModal({
    title: it.id ? 'Sửa: ' + it.ten : 'Thêm ' + LOAI[it.loai].toLowerCase(), wide: true,
    body: `<div class="form-grid">
        <label class="field">Tên *<input id="ten" value="${esc(it.ten || '')}"></label>
        <label class="field">Loại<select id="loai">${Object.entries(LOAI).map(([k, l]) => `<option value="${k}" ${it.loai === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field">Nhóm<input id="nhom" list="nhom-list" value="${esc(it.nhom || '')}"></label>
        <label class="field">Giá bán<input id="gia_ban" data-money class="input-money" value="${money(it.gia_ban || 0)}"></label>
        <label class="field">Giá vốn<input id="gia_von" data-money class="input-money" value="${money(it.gia_von || 0)}"></label>
        <label class="field">Tồn kho<input id="ton" type="number" value="${it.ton || 0}"></label>
        <label class="field">Thời lượng (phút)<input id="thoi_luong" type="number" value="${it.thoi_luong || 0}"></label>
        <label class="field">Trạng thái<select id="dang_kd"><option value="1">Đang bán</option><option value="0" ${it.dang_kd ? '' : 'selected'}>Ngừng kinh doanh</option></select></label></div>
      <datalist id="nhom-list">${groups.map((g) => `<option>${esc(g)}</option>`).join('')}</datalist>
      <div id="comp-box"></div>`,
    foot: '<button class="btn-primary" data-ok>Lưu</button>',
    onOpen: (el, close) => {
      bindMoneyInputs(el);
      const drawComps = () => {
        const box = el.querySelector('#comp-box');
        if (el.querySelector('#loai').value !== 'goi') { box.innerHTML = ''; return; }
        box.innerHTML = `<h3>Dịch vụ trong gói</h3>${comps.map((c, i) => `<div class="row" style="margin-bottom:6px">
          <select data-cs="${i}" style="flex:1">${services.map((s) => `<option value="${s.id}" ${s.id === c.dich_vu_id ? 'selected' : ''}>${esc(s.ten)}</option>`).join('')}</select>
          <input type="number" data-cn="${i}" value="${c.so_buoi}" min="1" style="width:90px" aria-label="Số buổi"> buổi <button class="btn-sm" data-cd="${i}">Xoá</button></div>`).join('')}
          <button class="btn-sm" data-cadd>+ Thêm dịch vụ vào gói</button>`;
        box.querySelectorAll('[data-cs]').forEach((s) => s.onchange = () => { comps[s.dataset.cs].dich_vu_id = Number(s.value); });
        box.querySelectorAll('[data-cn]').forEach((s) => s.onchange = () => { comps[s.dataset.cn].so_buoi = Number(s.value); });
        box.querySelectorAll('[data-cd]').forEach((b) => b.onclick = () => { comps.splice(Number(b.dataset.cd), 1); drawComps(); });
        box.querySelector('[data-cadd]').onclick = () => { comps.push({ dich_vu_id: services[0] ? services[0].id : 0, so_buoi: 10 }); drawComps(); };
      };
      el.querySelector('#loai').onchange = drawComps;
      drawComps();
      el.querySelector('[data-ok]').onclick = async () => {
        const v = (id) => el.querySelector('#' + id).value;
        try {
          await api('/api/items', { id: it.id, ten: v('ten'), loai: v('loai'), nhom: v('nhom'), gia_ban: parseMoney(v('gia_ban')), gia_von: parseMoney(v('gia_von')),
            ton: Number(v('ton')), thoi_luong: Number(v('thoi_luong')), dang_kd: v('dang_kd') === '1', thanh_phan: comps });
          await reloadData(); toast('Đã lưu'); close(); done();
        } catch (e) { toast(e.message, 'error'); }
      };
    },
  });
  return m;
}
