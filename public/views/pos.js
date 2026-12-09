// Màn hình Bán hàng (thu ngân)
import { api, state, esc, money, vnd, parseMoney, icon, toast, openModal, bindMoneyInputs, LOAI, noDau } from '../core.js';
import { printInvoice, showInvoice } from './invoices.js';
import { bankQrSvg } from '../qr.js';
import { openQuickEntry } from './quick.js';

// Giữ các hoá đơn đang lập khi chuyển màn hình
const pos = { tabs: [newCart()], cur: 0, group: 'all', q: '' };
function newCart() { return { lich_hen_id: null, khach: null, the: [], lines: [], giam_gia: 0, giam_kieu: 'tien', tien_mat: null, chuyen_khoan: 0, the_tt: 0, ghi_chu: '' }; }
const cart = () => pos.tabs[pos.cur];

function totals(c) {
  const hang = c.lines.reduce((s, l) => s + Math.max(0, l.don_gia * l.so_luong - (l.giam_gia || 0)), 0);
  const giam = Math.min(hang, c.giam_kieu === 'pt' ? Math.round((hang * (c.giam_gia || 0)) / 100) : c.giam_gia || 0);
  const canTra = hang - giam;
  const tm = c.tien_mat == null ? Math.max(0, canTra - c.chuyen_khoan - c.the_tt) : c.tien_mat;
  const tra = tm + c.chuyen_khoan + c.the_tt;
  return { hang, giam, canTra, tm, tra, thua: Math.max(0, tra - canTra), no: Math.max(0, canTra - tra) };
}

export async function renderPos(view, preselectId) {
  const items = state.data.items.filter((i) => i.dang_kd);
  const groups = [...new Set(items.map((i) => i.nhom).filter(Boolean))].sort();
  const ktvs = state.data.staff.filter((s) => s.dang_lam);

  const draw = () => {
    const c = cart();
    const t = totals(c);
    const s = state.data.settings;
    const ql = noDau(pos.q.trim());
    const shown = items.filter((i) => (pos.group === 'all' || (pos.group.startsWith('loai:') ? i.loai === pos.group.slice(5) : i.nhom === pos.group))
      && (!ql || noDau(i.ten).includes(ql) || noDau(i.ma).includes(ql) || noDau(i.nhom).includes(ql)));
    const staffOpts = (sel) => `<option value="">— Chọn —</option>` + ktvs.map((k) => `<option value="${k.id}" ${String(sel) === String(k.id) ? 'selected' : ''}>${esc(k.ten)}</option>`).join('');
    // QR chuyển khoản đúng số tiền, tạo ngay trong app (không cần mạng)
    const qr = c.chuyen_khoan > 0 ? bankQrSvg(s, c.chuyen_khoan, (c.khach ? c.khach.ten + ' ' : '') + 'thanh toan', 170) : '';

    view.innerHTML = `<div class="pos">
      <section class="pos-left">
        <div class="row">
          <label class="search">${icon('search')}<input id="q" placeholder="Tìm dịch vụ, sản phẩm (F3)" value="${esc(pos.q)}" aria-label="Tìm dịch vụ, sản phẩm"></label>
          <button class="btn-primary" id="quick" title="Nhập nhanh nhiều hoá đơn bằng văn bản">${icon('receipt')}Nhập nhanh</button>
        </div>
        <div class="pills" style="margin-top:10px">
          <button class="pill ${pos.group === 'all' ? 'active' : ''}" data-g="all">Tất cả</button>
          ${['dich_vu', 'goi', 'hang_hoa'].map((l) => `<button class="pill ${pos.group === 'loai:' + l ? 'active' : ''}" data-g="loai:${l}">${LOAI[l]}</button>`).join('')}
          ${groups.map((g) => `<button class="pill ${pos.group === g ? 'active' : ''}" data-g="${esc(g)}">${esc(g)}</button>`).join('')}
        </div>
        <div class="item-grid">${shown.slice(0, 120).map((i) => `<button class="card item-card t-${i.loai}" data-add="${i.id}">
            <span class="name">${esc(i.ten)}</span>
            <span class="meta"><span>${i.loai === 'hang_hoa' ? 'Tồn ' + i.ton : i.loai === 'goi' ? (i.thanh_phan.reduce((a, b) => a + b.so_buoi, 0) || '?') + ' buổi' : esc(i.nhom || LOAI[i.loai])}</span><span class="price">${money(i.gia_ban)}</span></span>
          </button>`).join('') || '<div class="empty">Không có mục nào phù hợp</div>'}</div>
      </section>

      <aside class="pos-right card">
        <div class="tabs">${pos.tabs.map((_, i) => `<button class="tab btn-sm ${i === pos.cur ? 'active' : ''}" data-tab="${i}">Hoá đơn ${i + 1}</button>`).join('')}
          <button class="btn-sm btn-icon" data-newtab aria-label="Thêm hoá đơn">${icon('plus', 16)}</button>
          ${pos.tabs.length > 1 ? `<button class="btn-sm" data-closetab style="margin-left:auto">Bỏ hoá đơn này</button>` : ''}</div>

        ${c.khach ? `<div class="customer-box"><div class="spread"><div><div class="strong">${esc(c.khach.ten)}</div>
            <div class="small muted">${esc(c.khach.sdt || 'Không có SĐT')}${c.khach.cong_no ? ` · <span class="danger">Đang nợ ${vnd(c.khach.cong_no)}</span>` : ''}${c.khach.di_ung ? ` · <span class="warn">Dị ứng: ${esc(c.khach.di_ung)}</span>` : ''}</div></div>
            <button class="btn-sm" data-unsetkh>Đổi khách</button></div>
            ${c.the.length ? `<div class="stack" style="gap:6px;margin-top:8px">${c.the.map((th) => `<button class="card-chip" data-usecard="${th.id}">
              <span><b>Trừ thẻ:</b> ${esc(th.dich_vu || th.ten)}</span><span class="strong">còn ${th.tong_buoi - th.da_dung - th.da_hoan} buổi</span></button>`).join('')}</div>` : ''}
          </div>`
        : `<div class="search" style="flex:none"><span>${icon('search')}</span><input id="kh" placeholder="Tìm khách theo tên hoặc SĐT (F4)" aria-label="Tìm khách hàng" autocomplete="off"><div id="khdd"></div></div>
           <div class="small muted" style="margin-top:6px">Không chọn = khách lẻ · <a href="#" data-newkh>+ Thêm khách mới</a></div>`}

        <div style="margin-top:8px">${c.lines.map((l, idx) => `<div class="cart-line">
            <div class="top"><div class="name">${esc(l.ten)}${l.the_id ? ' <span class="badge warn">Trừ thẻ</span>' : ''}</div>
              <div class="qty"><button data-dec="${idx}" aria-label="Giảm">−</button><span>${l.so_luong}</span><button data-inc="${idx}" aria-label="Tăng">+</button></div>
              <div class="num strong" style="width:96px">${money(Math.max(0, l.don_gia * l.so_luong - (l.giam_gia || 0)))}</div>
              <button class="btn-sm btn-icon" data-del="${idx}" aria-label="Xoá dòng">${icon('x', 16)}</button></div>
            <div class="sub">${l.loai === 'hang_hoa' ? '' : `<span class="muted">KTV</span><select data-ktv="${idx}" aria-label="Kỹ thuật viên làm">${staffOpts(l.ktv_ids[0])}</select>`}
              ${l.the_id ? '' : `<span class="muted">Tư vấn</span><select data-tv="${idx}" aria-label="Nhân viên tư vấn">${staffOpts(l.tu_van_id)}</select>`}
              <a href="#" data-more="${idx}">Giá, giảm, tip${l.ktv_ids.length > 1 ? ` · ${l.ktv_ids.length} KTV` : ''}${l.tip ? ' · tip ' + money(l.tip) : ''}${l.giam_gia ? ' · giảm ' + money(l.giam_gia) : ''}</a></div>
          </div>`).join('') || '<div class="empty">Bấm vào dịch vụ / sản phẩm bên trái để thêm vào hoá đơn</div>'}</div>

        <div class="totals">
          <div class="spread"><span class="muted">Tổng tiền hàng</span><span class="num">${money(t.hang)}</span></div>
          <div class="spread"><span class="muted">Giảm giá hoá đơn</span><span class="row" style="gap:6px">
            <input id="giam" class="input-money" style="width:110px;height:34px" value="${c.giam_gia ? (c.giam_kieu === 'pt' ? c.giam_gia : money(c.giam_gia)) : ''}" placeholder="0" aria-label="Giảm giá">
            <div class="seg"><button class="${c.giam_kieu === 'tien' ? 'active' : ''}" data-gk="tien" style="height:28px">đ</button><button class="${c.giam_kieu === 'pt' ? 'active' : ''}" data-gk="pt" style="height:28px">%</button></div></span></div>
          <div class="spread" style="border-top:1px dashed var(--line);padding-top:8px"><span class="strong">Khách cần trả</span><span class="grand num">${money(t.canTra)}</span></div>
        </div>

        <div class="pay-grid" style="margin-top:10px">
          <label class="field">Tiền mặt<input id="tm" class="input-money" data-money value="${money(t.tm)}"></label>
          <label class="field">Chuyển khoản<input id="ck" class="input-money" data-money value="${c.chuyen_khoan ? money(c.chuyen_khoan) : ''}" placeholder="0"></label>
          <label class="field">Thẻ / POS<input id="th" class="input-money" data-money value="${c.the_tt ? money(c.the_tt) : ''}" placeholder="0"></label>
        </div>
        <div class="row" style="margin-top:8px;gap:6px"><button class="btn-sm" data-full="tm">Tất cả tiền mặt</button><button class="btn-sm" data-full="ck">Tất cả chuyển khoản</button><button class="btn-sm" data-full="th">Tất cả thẻ / POS</button></div>
        ${t.thua ? `<div class="spread" style="margin-top:8px"><span>Tiền thừa trả khách</span><span class="strong num">${money(t.thua)}</span></div>` : ''}
        ${t.no ? `<div class="spread" style="margin-top:8px"><span class="danger strong">Khách còn nợ</span><span class="strong num danger">${money(t.no)}</span></div>` : ''}
        ${qr ? `<div class="pos-qr">${qr}<div class="small muted">Khách quét để chuyển ${money(c.chuyen_khoan)}đ</div></div>` : c.chuyen_khoan > 0 && !s.so_tai_khoan ? '<div class="small muted" style="margin-top:8px">Nhập tài khoản ngân hàng ở Thiết lập để hiện mã QR.</div>' : ''}
        <input id="note" placeholder="Ghi chú hoá đơn" value="${esc(c.ghi_chu)}" style="width:100%;margin-top:10px" aria-label="Ghi chú">
        <div class="row pay-bar">
          <button id="draft" ${c.lines.length ? '' : 'disabled'} title="In phiếu tạm tính có mã QR để khách quét trước khi thanh toán">${icon('print', 16)}In tạm tính</button>
          <button class="btn-primary btn-lg" id="pay" ${c.lines.length ? '' : 'disabled'}>Thanh toán (F9)</button></div>
      </aside></div>`;
    bind();
  };

  const addLine = (item, card) => {
    const c = cart();
    if (card) {
      const left = card.tong_buoi - card.da_dung - card.da_hoan;
      const used = c.lines.filter((l) => l.the_id === card.id).reduce((s, l) => s + l.so_luong, 0);
      if (used >= left) return toast('Thẻ đã hết buổi', 'error');
      const ex = c.lines.find((l) => l.the_id === card.id);
      if (ex) ex.so_luong++;
      else c.lines.push({ hang_hoa_id: card.dich_vu_id, ten: (card.dich_vu || card.ten), loai: 'dich_vu', so_luong: 1, don_gia: 0, giam_gia: 0, ktv_ids: [], tu_van_id: '', tip: 0, the_id: card.id, max: left });
    } else {
      const ex = c.lines.find((l) => l.hang_hoa_id === item.id && !l.the_id && l.loai === 'hang_hoa');
      if (ex) ex.so_luong++;
      else c.lines.push({ hang_hoa_id: item.id, ten: item.ten, loai: item.loai, so_luong: 1, don_gia: item.gia_ban, giam_gia: 0, ktv_ids: [], tu_van_id: '', tip: 0 });
    }
    if (c.tien_mat != null) c.tien_mat = null;
    draw();
  };

  const setCustomer = async (k) => {
    const c = cart();
    if (!k) { c.khach = null; c.the = []; c.lines = c.lines.filter((l) => !l.the_id); return draw(); }
    const d = await api('/api/customers/' + k.id);
    c.khach = d; c.the = d.the.filter((t) => t.trang_thai === 'dang_dung');
    draw();
  };

  const lineModal = (idx) => {
    const l = cart().lines[idx];
    const m = openModal({
      title: l.ten,
      body: `<div class="form-grid">
        <label class="field">Đơn giá<input id="m-gia" data-money class="input-money" value="${money(l.don_gia)}" ${l.the_id ? 'disabled' : ''}></label>
        <label class="field">Giảm giá dòng (đ)<input id="m-giam" data-money class="input-money" value="${l.giam_gia ? money(l.giam_gia) : ''}" ${l.the_id ? 'disabled' : ''}></label>
        <label class="field">Tip cho KTV (đ)<input id="m-tip" data-money class="input-money" value="${l.tip ? money(l.tip) : ''}"></label></div>
        ${l.loai === 'hang_hoa' ? '' : `<div class="field"><span class="small strong muted">Kỹ thuật viên làm (chọn nhiều nếu làm chung, hoa hồng chia đều)</span>
        <div class="pills" style="margin-top:6px">${ktvs.map((k) => `<label class="pill" style="display:inline-flex;align-items:center;gap:6px"><input type="checkbox" value="${k.id}" ${l.ktv_ids.includes(k.id) ? 'checked' : ''} style="height:auto">${esc(k.ten)}</label>`).join('')}</div></div>`}`,
      foot: '<button data-close2>Thôi</button><button class="btn-primary" data-save>Lưu</button>',
      onOpen: (el, close) => {
        bindMoneyInputs(el);
        el.querySelector('[data-close2]').onclick = close;
        el.querySelector('[data-save]').onclick = () => {
          if (!l.the_id) { l.don_gia = parseMoney(el.querySelector('#m-gia').value); l.giam_gia = parseMoney(el.querySelector('#m-giam').value); }
          l.tip = parseMoney(el.querySelector('#m-tip').value);
          if (l.loai !== 'hang_hoa') l.ktv_ids = [...el.querySelectorAll('input[type=checkbox]:checked')].map((x) => Number(x.value));
          cart().tien_mat = null; close(); draw();
        };
      },
    });
    return m;
  };

  const newCustomerModal = (prefill = '') => openModal({
    title: 'Thêm khách mới',
    body: `<div class="form-grid"><label class="field">Tên khách *<input id="n-ten" value="${/\d/.test(prefill) ? '' : esc(prefill)}"></label>
      <label class="field">Số điện thoại<input id="n-sdt" inputmode="tel" value="${/\d/.test(prefill) ? esc(prefill) : ''}"></label>
      <label class="field">Ngày sinh<input id="n-ns" type="date"></label>
      <label class="field">Dị ứng<input id="n-du" placeholder="Ví dụ: cồn, hương liệu"></label></div>`,
    foot: '<button class="btn-primary" data-save>Lưu và chọn khách</button>',
    onOpen: (el, close) => {
      el.querySelector('[data-save]').onclick = async () => {
        try {
          const r = await api('/api/customers', { ten: el.querySelector('#n-ten').value, sdt: el.querySelector('#n-sdt').value, ngay_sinh: el.querySelector('#n-ns').value, di_ung: el.querySelector('#n-du').value });
          close(); setCustomer({ id: r.id });
        } catch (e) { toast(e.message, 'error'); }
      };
    },
  });

  const pay = async () => {
    const c = cart();
    if (!c.lines.length) return;
    const t = totals(c);
    const missing = c.lines.some((l) => l.loai !== 'hang_hoa' && !l.ktv_ids.length);
    if (missing && !confirm('Có dòng dịch vụ chưa chọn kỹ thuật viên (sẽ không tính hoa hồng). Vẫn thanh toán?')) return;
    const btn = view.querySelector('#pay'); btn.disabled = true;
    try {
      const inv = await api('/api/invoices', {
        khach_id: c.khach ? c.khach.id : null, giam_gia: t.giam, ghi_chu: c.ghi_chu, lich_hen_id: c.lich_hen_id || null,
        tien_mat: t.tm, chuyen_khoan: c.chuyen_khoan, the: c.the_tt,
        lines: c.lines.map((l) => ({ hang_hoa_id: l.hang_hoa_id, so_luong: l.so_luong, don_gia: l.don_gia, giam_gia: l.giam_gia, ktv_ids: l.ktv_ids, tu_van_id: l.tu_van_id || null, tip: l.tip, the_id: l.the_id || null })),
      });
      pos.tabs[pos.cur] = newCart();
      state.data.items = await api('/api/items');
      draw();
      const m = openModal({
        title: 'Thanh toán thành công',
        body: `<div class="spread"><span>Hoá đơn <b>${esc(inv.ma)}</b>${inv.ma_tam ? ' <span class="small muted">(mã tạm, máy quầy sẽ cấp mã chính thức)</span>' : ''}</span><span class="grand num strong" style="font-size:22px">${vnd(inv.khach_can_tra)}</span></div>
          ${t.thua ? `<div class="badge ok" style="height:32px;font-size:15px">Trả lại khách ${vnd(t.thua)}</div>` : ''}
          ${inv.con_no ? `<div class="badge danger" style="height:32px;font-size:15px">Ghi nợ ${vnd(inv.con_no)}</div>` : ''}
          ${inv.the_moi.length ? `<div class="small">Đã tạo thẻ liệu trình: ${inv.the_moi.map((x) => esc(`${x.ten} (${x.tong_buoi} buổi)`)).join(', ')}</div>` : ''}`,
        foot: `<button data-view>Xem hoá đơn</button><button class="btn-primary" data-print>${icon('print')}In bill</button>`,
        onOpen: (el, close) => {
          el.querySelector('[data-print]').onclick = () => { printInvoice(inv); close(); };
          el.querySelector('[data-view]').onclick = () => { close(); showInvoice(inv.id); };
        },
      });
      m.el.querySelector('[data-print]').focus();
    } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
  };

  function bind() {
    const c = cart();
    view.querySelector('#quick').onclick = () => openQuickEntry(async () => { state.data.items = await api('/api/items'); });
    const q = view.querySelector('#q');
    q.oninput = () => { pos.q = q.value; const pos0 = q.selectionStart; draw(); const n = view.querySelector('#q'); n.focus(); n.setSelectionRange(pos0, pos0); };
    view.querySelectorAll('[data-g]').forEach((b) => b.onclick = () => { pos.group = b.dataset.g; draw(); });
    view.querySelectorAll('[data-add]').forEach((b) => b.onclick = () => addLine(items.find((i) => i.id === Number(b.dataset.add))));
    view.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { pos.cur = Number(b.dataset.tab); draw(); });
    view.querySelector('[data-newtab]').onclick = () => { pos.tabs.push(newCart()); pos.cur = pos.tabs.length - 1; draw(); };
    const ct = view.querySelector('[data-closetab]');
    if (ct) ct.onclick = () => { pos.tabs.splice(pos.cur, 1); pos.cur = Math.max(0, pos.cur - 1); draw(); };
    view.querySelectorAll('[data-inc]').forEach((b) => b.onclick = () => { const l = c.lines[b.dataset.inc]; if (l.the_id && l.so_luong >= l.max) return toast('Thẻ không đủ buổi', 'error'); l.so_luong++; c.tien_mat = null; draw(); });
    view.querySelectorAll('[data-dec]').forEach((b) => b.onclick = () => { const l = c.lines[b.dataset.dec]; l.so_luong = Math.max(1, l.so_luong - 1); c.tien_mat = null; draw(); });
    view.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => { c.lines.splice(Number(b.dataset.del), 1); c.tien_mat = null; draw(); });
    view.querySelectorAll('[data-ktv]').forEach((s) => s.onchange = () => { const l = c.lines[s.dataset.ktv]; l.ktv_ids = s.value ? [Number(s.value), ...l.ktv_ids.slice(1).filter((x) => x !== Number(s.value))] : []; });
    view.querySelectorAll('[data-tv]').forEach((s) => s.onchange = () => { c.lines[s.dataset.tv].tu_van_id = s.value; });
    view.querySelectorAll('[data-more]').forEach((a) => a.onclick = (e) => { e.preventDefault(); lineModal(Number(a.dataset.more)); });
    view.querySelectorAll('[data-usecard]').forEach((b) => b.onclick = () => addLine(null, c.the.find((t) => t.id === Number(b.dataset.usecard))));
    const un = view.querySelector('[data-unsetkh]'); if (un) un.onclick = () => setCustomer(null);
    const nk = view.querySelector('[data-newkh]'); if (nk) nk.onclick = (e) => { e.preventDefault(); newCustomerModal(view.querySelector('#kh').value); };
    const kh = view.querySelector('#kh');
    if (kh) {
      let timer;
      kh.oninput = () => {
        clearTimeout(timer);
        const v = kh.value.trim();
        const dd = view.querySelector('#khdd');
        if (!v) { dd.innerHTML = ''; return; }
        timer = setTimeout(async () => {
          const list = await api('/api/customers?limit=12&q=' + encodeURIComponent(v));
          dd.innerHTML = `<div class="dropdown">${list.map((k) => `<button data-k="${k.id}"><b>${esc(k.ten)}</b> <span class="muted">${esc(k.sdt || '')}</span>${k.buoi_con ? ` <span class="badge warn">còn ${k.buoi_con} buổi</span>` : ''}${k.cong_no ? ` <span class="badge danger">nợ ${money(k.cong_no)}</span>` : ''}</button>`).join('')}
            <button data-newk>+ Thêm khách mới “${esc(v)}”</button></div>`;
          dd.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => setCustomer({ id: Number(b.dataset.k) }));
          dd.querySelector('[data-newk]').onclick = () => newCustomerModal(v);
        }, 200);
      };
    }
    const giam = view.querySelector('#giam');
    giam.onchange = () => { c.giam_gia = parseMoney(giam.value); c.tien_mat = null; draw(); };
    view.querySelectorAll('[data-gk]').forEach((b) => b.onclick = () => { c.giam_kieu = b.dataset.gk; c.tien_mat = null; draw(); });
    bindMoneyInputs(view);
    view.querySelector('#tm').onchange = (e) => { c.tien_mat = parseMoney(e.target.value); draw(); };
    view.querySelector('#ck').onchange = (e) => { c.chuyen_khoan = parseMoney(e.target.value); c.tien_mat = null; draw(); };
    view.querySelector('#th').onchange = (e) => { c.the_tt = parseMoney(e.target.value); c.tien_mat = null; draw(); };
    view.querySelectorAll('[data-full]').forEach((b) => b.onclick = () => {
      const t = totals({ ...c, tien_mat: 0, chuyen_khoan: 0, the_tt: 0 });
      if (b.dataset.full === 'tm') { c.tien_mat = null; c.chuyen_khoan = 0; c.the_tt = 0; }
      else if (b.dataset.full === 'th') { c.the_tt = t.canTra; c.chuyen_khoan = 0; c.tien_mat = 0; }
      else { c.chuyen_khoan = t.canTra; c.the_tt = 0; c.tien_mat = 0; }
      draw();
    });
    view.querySelector('#note').onchange = (e) => { c.ghi_chu = e.target.value; };
    view.querySelector('#pay').onclick = pay;
    const dr = view.querySelector('#draft');
    if (dr) dr.onclick = () => {
      // Phiếu tạm tính: in trước khi thu tiền, có mã QR đúng số cần trả để khách quét
      const c = cart(), t = totals(c);
      printInvoice({
        ma: '', thoi_gian: (() => { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; })(), khach: c.khach ? c.khach.ten : 'Khách lẻ', sdt: c.khach ? c.khach.sdt : '',
        lines: c.lines.map((l) => ({ ten: l.ten + (l.the_id ? ' (trừ thẻ)' : ''), so_luong: l.so_luong, don_gia: l.don_gia, thanh_tien: Math.max(0, l.don_gia * l.so_luong - (l.giam_gia || 0)) })),
        tong_tien_hang: t.hang, giam_gia: t.giam, khach_can_tra: t.canTra, khach_da_tra: 0, con_no: 0,
      }, { draft: true });
    };
  }

  document.onkeydown = (e) => {
    if (!view.querySelector('#pay') || !document.body.contains(view) || document.querySelector('.modal-back')) return;
    if (e.key === 'F9') { e.preventDefault(); pay(); }
    if (e.key === 'F3') { e.preventDefault(); view.querySelector('#q').focus(); }
    if (e.key === 'F4') { e.preventDefault(); const k = view.querySelector('#kh'); if (k) k.focus(); }
  };
  draw();
  if (preselectId && (!cart().khach || cart().khach.id !== preselectId)) {
    if (cart().lines.length || cart().khach) { pos.tabs.push(newCart()); pos.cur = pos.tabs.length - 1; }
    await setCustomer({ id: preselectId });
    history.replaceState(null, '', '#/ban-hang');
  }
  // Mở từ Lịch hẹn: hoá đơn mới với khách, dịch vụ và người làm đã đặt; thanh toán xong lịch chuyển "Khách đã đến"
  const pf = state.posPrefill;
  if (pf) {
    state.posPrefill = null;
    if (cart().lines.length || cart().khach) { pos.tabs.push(newCart()); pos.cur = pos.tabs.length - 1; }
    const c = cart();
    c.lich_hen_id = pf.lich_hen_id;
    if (pf.ghi_chu) c.ghi_chu = pf.ghi_chu;
    if (pf.khach_id) await setCustomer({ id: pf.khach_id });
    for (const id of pf.dich_vu_ids || []) {
      const item = items.find((i) => i.id === id);
      if (!item) continue;
      // Khách có thẻ liệu trình đúng dịch vụ này thì trừ thẻ, không thu tiền
      const card = cart().the.find((th) => th.dich_vu_id === id && !cart().lines.some((l) => l.the_id === th.id));
      addLine(item, card);
      const line = cart().lines[cart().lines.length - 1];
      if (line && pf.nhan_vien_id && line.loai !== 'hang_hoa') line.ktv_ids = [pf.nhan_vien_id];
    }
    draw();
    toast('Đã mở hoá đơn từ lịch hẹn. Thanh toán xong, lịch tự chuyển "Khách đã đến".');
  }
}
