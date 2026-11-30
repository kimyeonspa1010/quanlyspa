// Nhập nhanh nhiều hoá đơn bằng văn bản, mỗi dòng một hoá đơn:
//   Tên khách - SĐT - Dịch vụ - Số tiền - Hình thức (CK / TM / POS, có thể chia: CK 200k + TM 99k)
// Sau khi đọc, app hiện từng hoá đơn thành form để sửa, rồi thanh toán tất cả một lần.
import { api, state, esc, money, parseMoney, icon, toast, openModal, bindMoneyInputs } from '../core.js';
import { printInvoice } from './invoices.js';

const quick = { text: '', invoices: [] };

// ---------- So khớp tên dịch vụ (không phân biệt dấu, hoa thường) ----------
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
  .replace(/[^a-z0-9%+ ]/g, ' ').replace(/\s+/g, ' ').trim();
// Cách viết tắt hay dùng ở spa -> tên trong danh mục
const ALIAS = [[/\bnan\b/g, 'lay nhan'], [/\bcsd\b/g, 'cham soc da'], [/\bcs\b/g, 'cham soc'], [/\bln\b/g, 'lay nhan']];
const expand = (q) => ALIAS.reduce((s, [re, r]) => s.replace(re, r), norm(q));
const toks = (s) => s.split(' ').filter((t) => t && t !== '+');

function catalog() {
  return state.data.items.filter((i) => i.dang_kd).map((i) => { i._n = i._n || norm(i.ten); return i; });
}
function score(item, q) {
  const name = item._n, nt = toks(name), qt = toks(q);
  if (!qt.length) return 0;
  let sc = 0;
  for (const t of qt) {
    if (nt.includes(t)) sc += 3;
    else if (nt.some((x) => x.startsWith(t))) sc += 2;
    else if (name.includes(t)) sc += 1;
    else return 0;
  }
  if (name === q) sc += 20; else if (name.startsWith(q)) sc += 5;
  sc -= Math.max(0, nt.length - qt.length) * 0.3;
  if (item.loai === 'dich_vu') sc += 0.5;
  return sc;
}
function suggest(q, n = 8) {
  const e = expand(q);
  if (!e) return [];
  return catalog().map((i) => [i, score(i, e)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0]);
}
function matchOne(text) {
  const it = suggest(text, 1)[0];
  return it ? { item: it, guess: it._n !== expand(text), text } : null;
}
function matchServices(text) {
  if (!text) return [];
  const out = [];
  for (const part of text.split(/\s*;\s*/).filter(Boolean)) {
    const whole = matchOne(part);
    if (whole) { out.push(whole); continue; }
    for (const p of part.split(/\s*[,+]\s*/).filter(Boolean)) out.push(matchOne(p) || { item: null, guess: false, text: p });
  }
  return out;
}

// ---------- Đọc số tiền, hình thức thanh toán ----------
function parseAmount(s) {
  let t = norm(s).replace(/\s/g, '').replace(/(vnd|d)$/, '');
  let m = t.match(/^(\d+(?:[.,]\d+)?)(tr|trieu|m)(\d{0,3})$/);
  if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 1e6 + (m[3] ? Number(m[3].padEnd(3, '0')) * 1e3 : 0));
  m = t.match(/^(\d+(?:[.,]\d+)?)k$/);
  if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 1e3);
  if (/^\d{1,3}([.,]\d{3})+$/.test(t) || /^\d+$/.test(t)) return Number(t.replace(/[.,]/g, ''));
  return null;
}
const PAY_RE = /(chuyen khoan|ck|tien mat|tm|quet the|pos|the)\s*(\d[\d.,]*\s*(?:k|tr|trieu)?\d{0,3})?/g;
function parsePay(s) {
  const t = norm(s);
  const found = [...t.matchAll(PAY_RE)];
  if (!found.length || t.replace(PAY_RE, '').replace(/[+,/ ]|va/g, '') !== '') return null;
  return found.map((m) => ({ kind: /^(ck|chuyen)/.test(m[1]) ? 'ck' : /^(tm|tien)/.test(m[1]) ? 'tm' : 'pos', amount: m[2] ? parseAmount(m[2]) : null }));
}

function parseLine(raw) {
  const segs = raw.split(/\s+[-–]\s+/).map((s) => s.trim()).filter(Boolean);
  const r = { raw, name: '', phone: '', svc: [], amount: null, pays: null };
  segs.forEach((s, i) => {
    const digits = s.replace(/[\s.]/g, '');
    if (!r.phone && /^(\+?84|0)\d{8,10}$/.test(digits)) { r.phone = digits.replace(/^\+?84/, '0'); return; }
    if (i > 0) {
      const p = parsePay(s); if (p) { r.pays = p; return; }
      const a = parseAmount(s); if (a !== null) { r.amount = a; return; }
    }
    if (i === 0) { r.name = s; return; }
    r.svc.push(s);
  });
  r.svc = r.svc.join(' - ');
  return r;
}

const due = (inv) => Math.max(0, inv.lines.filter((l) => !l.the_id).reduce((s, l) => s + l.don_gia * l.so_luong, 0) - inv.giam);
const paid = (inv) => inv.tm + inv.ck + inv.pos;

async function buildInvoice(p) {
  const inv = { raw: p.raw, name: p.name, phone: p.phone, khach: null, cards: [], lines: [], giam: 0, tm: 0, ck: 0, pos: 0, status: 'pending', note: [] };
  if (p.phone) {
    const list = await api('/api/customers?limit=5&q=' + encodeURIComponent(p.phone));
    const k = list.find((x) => x.sdt === p.phone);
    if (k) { inv.khach = await api('/api/customers/' + k.id); inv.cards = inv.khach.the.filter((t) => t.trang_thai === 'dang_dung'); }
  }
  for (const m of matchServices(p.svc)) {
    const card = m.item && inv.cards.find((c) => c.dich_vu_id === m.item.id);
    inv.lines.push({ item_id: m.item ? m.item.id : null, text: m.text, guess: m.guess, don_gia: m.item ? m.item.gia_ban : 0, so_luong: 1, ktv: '',
      the_id: card && p.amount === 0 ? card.id : null });
  }
  if (!inv.lines.length) inv.lines.push({ item_id: null, text: p.svc, guess: false, don_gia: 0, so_luong: 1, ktv: '', the_id: null });
  // Số tiền ghi trong dòng = số khách trả
  if (p.amount !== null && p.amount > 0) {
    const paidLines = inv.lines.filter((l) => !l.the_id);
    const sum = paidLines.reduce((s, l) => s + l.don_gia, 0);
    if (paidLines.length === 1) paidLines[0].don_gia = p.amount;
    else if (p.amount < sum) inv.giam = sum - p.amount;
    else if (p.amount > sum && paidLines.length) paidLines[paidLines.length - 1].don_gia += p.amount - sum;
  }
  const total = due(inv);
  if (!p.pays) { inv.tm = total; if (total) inv.note.push('Chưa ghi hình thức trả, đang để tiền mặt'); }
  else {
    let left = total;
    for (const x of p.pays) if (x.amount != null) { inv[x.kind] += x.amount; left -= x.amount; }
    const auto = p.pays.find((x) => x.amount == null);
    if (auto && left > 0) inv[auto.kind] += left;
  }
  return inv;
}

// ---------- Giao diện ----------
export function openQuickEntry(onDone) {
  const m = openModal({ title: 'Nhập nhanh nhiều hoá đơn', body: '<div id="qbody"></div>', wide: true });
  m.el.querySelector('.modal').classList.add('xwide');
  const body = m.el.querySelector('#qbody');
  const foot = document.createElement('div');
  foot.className = 'modal-foot';
  m.el.querySelector('.modal').append(foot);
  if (quick.invoices.length && quick.invoices.some((x) => x.status !== 'done')) review(); else step1();

  function step1() {
    body.innerHTML = `<div class="small muted" style="line-height:1.6">Mỗi dòng là một hoá đơn, các phần cách nhau bằng dấu <b>" - "</b>:
        <b>Tên khách - SĐT - Dịch vụ - Số tiền - Hình thức</b>. Hình thức: <b>CK</b> chuyển khoản, <b>TM</b> tiền mặt, <b>POS</b> quẹt thẻ.
        Chia nhiều hình thức: <b>CK 200k + TM 99k</b>. Nhiều dịch vụ trong một dòng: cách nhau bằng dấu <b>;</b>.
        Số tiền viết được <b>299000</b>, <b>299k</b>, <b>1tr2</b>. Khi gõ tên dịch vụ, app gợi ý tên đúng trong danh mục (↑ ↓ để chọn, Enter hoặc Tab để lấy).</div>
      <div class="quick-wrap"><textarea id="qt" class="quick-text" spellcheck="false" placeholder="Thiện 93 - 0935187404 - Nặn mụn + phục hồi - 299000 - CK&#10;Yến 2k1 - 0398312081 - Nặn mụn chuyên sâu - 249000 - TM">${esc(quick.text)}</textarea><div id="qdd"></div></div>`;
    foot.innerHTML = `<span class="small muted" id="qcount" style="margin-right:auto"></span><button class="btn-primary" id="qgo">Tạo hoá đơn để kiểm tra</button>`;
    const ta = body.querySelector('#qt'), dd = body.querySelector('#qdd');
    let list = [], sel = 0, seg = null;
    const count = () => { foot.querySelector('#qcount').textContent = `${ta.value.split('\n').filter((l) => l.trim()).length} dòng`; };
    const close = () => { dd.innerHTML = ''; list = []; };
    const current = () => {
      const pos = ta.selectionStart, v = ta.value;
      const ls = v.lastIndexOf('\n', pos - 1) + 1, le = v.indexOf('\n', pos) === -1 ? v.length : v.indexOf('\n', pos);
      const line = v.slice(ls, le), col = pos - ls;
      const parts = [...line.matchAll(/\s+[-–]\s+/g)];
      let idx = 0, start = 0;
      for (const p of parts) { if (p.index + p[0].length <= col) { idx++; start = p.index + p[0].length; } }
      const next = parts.find((p) => p.index >= col);
      const end = next ? next.index : line.length;
      const segText = line.slice(start, end);
      const subStart = segText.lastIndexOf(';') + 1;
      return { idx, from: ls + start + subStart, to: ls + end, query: segText.slice(subStart, col - start).trim(), hasNext: !!next, segText };
    };
    const show = () => {
      seg = current();
      const segRaw = seg.segText.trim();
      const looksPhone = /^[\d\s.+]+$/.test(segRaw), looksPay = parsePay(segRaw), looksMoney = parseAmount(segRaw) !== null;
      if (seg.idx < 1 || seg.query.length < 2 || looksPhone || looksPay || looksMoney) return close();
      list = suggest(seg.query);
      if (!list.length) return close();
      sel = 0;
      dd.innerHTML = `<div class="dropdown">${list.map((i, k) => `<button data-i="${k}" class="${k === sel ? 'on' : ''}"><b>${esc(i.ten)}</b> <span class="muted small">${money(i.gia_ban)}đ · ${esc(i.nhom || '')}</span></button>`).join('')}</div>`;
      dd.querySelectorAll('[data-i]').forEach((b) => b.onmousedown = (e) => { e.preventDefault(); pick(Number(b.dataset.i)); });
    };
    const pick = (k) => {
      const it = list[k]; if (!it) return;
      const s = seg, v = ta.value;
      const lead = v.slice(s.from, s.to).match(/^\s*/)[0];
      const insert = lead + it.ten + (s.hasNext ? ' ' : ' - ');
      const tail = s.hasNext ? v.slice(s.to).replace(/^\s*/, '') : v.slice(s.to);
      ta.value = v.slice(0, s.from) + insert + tail;
      const caret = s.from + insert.length;
      ta.setSelectionRange(caret, caret); ta.focus();
      quick.text = ta.value; close();
    };
    ta.addEventListener('input', () => { quick.text = ta.value; count(); show(); });
    ta.addEventListener('click', close);
    ta.addEventListener('blur', () => setTimeout(close, 150));
    ta.addEventListener('keydown', (e) => {
      if (!list.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length;
        dd.querySelectorAll('[data-i]').forEach((b, k) => b.classList.toggle('on', k === sel));
      } else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(sel); }
      else if (e.key === 'Escape') { e.stopPropagation(); close(); }
    });
    count();
    foot.querySelector('#qgo').onclick = async () => {
      const lines = ta.value.split('\n').map((l) => l.trim()).filter(Boolean);
      if (!lines.length) return toast('Chưa nhập dòng nào', 'error');
      foot.querySelector('#qgo').disabled = true;
      try { quick.invoices = await Promise.all(lines.map((l) => buildInvoice(parseLine(l)))); review(); }
      catch (e) { toast(e.message, 'error'); foot.querySelector('#qgo').disabled = false; }
    };
    ta.focus();
  }

  function review() {
    const ktvs = state.data.staff.filter((s) => s.dang_lam);
    const items = catalog();
    const block = (inv, n) => {
      const t = due(inv), p = paid(inv), diff = p - t;
      const done = inv.status === 'done';
      const kh = inv.khach ? `<span class="badge primary" title="Đã có trong danh sách khách">Khách cũ: ${esc(inv.khach.ten)}</span>`
        : inv.name || inv.phone ? '<span class="badge ok">Khách mới, sẽ tự tạo</span>' : '<span class="badge">Khách lẻ</span>';
      return `<div class="qinv ${inv.status}" data-q="${n}">
        <div class="qhead"><span class="qnum">${n + 1}</span>
          <input data-f="name" value="${esc(inv.khach ? inv.khach.ten : inv.name)}" placeholder="Tên khách" aria-label="Tên khách" ${inv.khach || done ? 'disabled' : ''}>
          <input data-f="phone" value="${esc(inv.phone)}" placeholder="Số điện thoại" inputmode="tel" aria-label="Số điện thoại" ${done ? 'disabled' : ''}>
          <span class="row" style="gap:6px;justify-content:flex-end">${kh}${done ? `<span class="badge ok">Đã thanh toán ${esc(inv.result.ma)}</span><button class="btn-sm" data-print>${icon('print', 16)}In</button>`
            : `<button class="btn-sm btn-icon" data-rm aria-label="Bỏ hoá đơn này">${icon('x', 16)}</button>`}</span></div>
        <div class="small muted" title="Dòng gốc">${esc(inv.raw)}</div>
        ${inv.lines.map((l, k) => {
          const card = inv.cards.find((c) => c.dich_vu_id === l.item_id);
          return `<div class="qline">
            <input data-l="${k}" data-f="item" list="qitems" value="${esc(l.item_id ? items.find((i) => i.id === l.item_id)?.ten || l.text : l.text)}"
              class="${!l.item_id ? 'missing' : l.guess ? 'guess' : ''}" title="${!l.item_id ? 'Chưa tìm thấy dịch vụ này' : l.guess ? 'App đoán từ chữ: ' + esc(l.text) : ''}" aria-label="Dịch vụ" ${done ? 'disabled' : ''}>
            <input data-l="${k}" data-f="gia" data-money class="input-money" value="${money(l.don_gia)}" aria-label="Đơn giá" ${l.the_id || done ? 'disabled' : ''}>
            <select data-l="${k}" data-f="ktv" aria-label="Kỹ thuật viên" ${done ? 'disabled' : ''}><option value="">KTV: chưa chọn</option>${ktvs.map((s) => `<option value="${s.id}" ${String(l.ktv) === String(s.id) ? 'selected' : ''}>${esc(s.ten)}</option>`).join('')}</select>
            ${card ? `<label class="small row" style="gap:4px;white-space:nowrap"><input type="checkbox" data-l="${k}" data-f="card" ${l.the_id ? 'checked' : ''} style="height:auto" ${done ? 'disabled' : ''}>Trừ thẻ (còn ${card.tong_buoi - card.da_dung - card.da_hoan})</label>` : '<span></span>'}
            ${done ? '<span></span>' : `<button class="btn-sm btn-icon" data-l="${k}" data-f="del" aria-label="Xoá dịch vụ">${icon('x', 14)}</button>`}</div>`;
        }).join('')}
        ${done ? '' : '<div><a href="#" data-addline>+ Thêm dịch vụ</a></div>'}
        <div class="qpay">
          <label class="field">Giảm giá<input data-f="giam" data-money class="input-money" value="${inv.giam ? money(inv.giam) : ''}" placeholder="0" ${done ? 'disabled' : ''}></label>
          <label class="field">Tiền mặt (TM)<input data-f="tm" data-money class="input-money" value="${inv.tm ? money(inv.tm) : ''}" placeholder="0" ${done ? 'disabled' : ''}></label>
          <label class="field">Chuyển khoản (CK)<input data-f="ck" data-money class="input-money" value="${inv.ck ? money(inv.ck) : ''}" placeholder="0" ${done ? 'disabled' : ''}></label>
          <label class="field">Quẹt thẻ (POS)<input data-f="pos" data-money class="input-money" value="${inv.pos ? money(inv.pos) : ''}" placeholder="0" ${done ? 'disabled' : ''}></label>
        </div>
        <div class="spread small"><span>Khách cần trả <b style="font-size:16px">${money(t)}</b> · đã nhập ${money(p)}</span>
          <span>${diff === 0 ? '<span class="badge ok">Khớp</span>' : diff < 0 ? `<span class="badge ${inv.khach || inv.name || inv.phone ? 'warn' : 'danger'}">Thiếu ${money(-diff)}${inv.khach || inv.name || inv.phone ? ' → ghi nợ' : ''}</span>` : `<span class="badge warn">Thừa ${money(diff)} → trả lại tiền mặt</span>`}
          ${!done && diff !== 0 ? `<button class="btn-sm" data-fix="tm">Đủ bằng TM</button><button class="btn-sm" data-fix="ck">Đủ bằng CK</button>` : ''}</span></div>
        ${inv.note.length && !done ? `<div class="small warn">${inv.note.map(esc).join(' · ')}</div>` : ''}
        ${inv.status === 'error' ? `<div class="small danger strong">Lỗi: ${esc(inv.error)}</div>` : ''}
      </div>`;
    };
    const summary = () => {
      const pend = quick.invoices.filter((x) => x.status !== 'done');
      foot.innerHTML = `<button id="qback" style="margin-right:auto">← Sửa lại văn bản</button>
        <span class="small">${pend.length} hoá đơn chờ · tổng <b>${money(pend.reduce((s, x) => s + due(x), 0))}</b> (TM ${money(pend.reduce((s, x) => s + x.tm, 0))} · CK ${money(pend.reduce((s, x) => s + x.ck, 0))} · POS ${money(pend.reduce((s, x) => s + x.pos, 0))})</span>
        ${pend.length ? `<button class="btn-primary" id="qpay">Thanh toán tất cả (${pend.length})</button>` : '<button class="btn-primary" id="qnew">Nhập đợt mới</button>'}`;
      foot.querySelector('#qback').onclick = () => { quick.invoices = quick.invoices.filter((x) => x.status !== 'done'); step1(); };
      const pay = foot.querySelector('#qpay'); if (pay) pay.onclick = payAll;
      const nw = foot.querySelector('#qnew'); if (nw) nw.onclick = () => { quick.invoices = []; quick.text = ''; step1(); };
    };
    const redrawOne = (n) => {
      const old = body.querySelector(`[data-q="${n}"]`);
      old.outerHTML = block(quick.invoices[n], n);
      bindOne(n); summary();
    };
    const bindOne = (n) => {
      const el = body.querySelector(`[data-q="${n}"]`), inv = quick.invoices[n];
      bindMoneyInputs(el);
      el.querySelectorAll('[data-f]').forEach((x) => x.onchange = async () => {
        const f = x.dataset.f, l = inv.lines[x.dataset.l];
        if (f === 'name') inv.name = x.value.trim();
        else if (f === 'phone') {
          inv.phone = x.value.replace(/\D/g, '');
          inv.khach = null; inv.cards = [];
          if (inv.phone) {
            const k = (await api('/api/customers?limit=5&q=' + inv.phone)).find((c) => c.sdt === inv.phone);
            if (k) { inv.khach = await api('/api/customers/' + k.id); inv.cards = inv.khach.the.filter((t) => t.trang_thai === 'dang_dung'); }
          }
          return redrawOne(n);
        } else if (f === 'item') {
          const it = items.find((i) => i.ten === x.value) || suggest(x.value, 1)[0];
          l.text = x.value; l.item_id = it ? it.id : null; l.guess = it ? it.ten !== x.value : false; l.don_gia = it ? it.gia_ban : 0; l.the_id = null;
          return redrawOne(n);
        } else if (f === 'gia') l.don_gia = parseMoney(x.value);
        else if (f === 'ktv') { l.ktv = x.value; return; }
        else if (f === 'card') { const c = inv.cards.find((cc) => cc.dich_vu_id === l.item_id); l.the_id = x.checked && c ? c.id : null; }
        else if (['giam', 'tm', 'ck', 'pos'].includes(f)) inv[f] = parseMoney(x.value);
        redrawOne(n);
      });
      el.querySelectorAll('[data-f="del"]').forEach((b) => b.onclick = () => { inv.lines.splice(Number(b.dataset.l), 1); redrawOne(n); });
      const add = el.querySelector('[data-addline]');
      if (add) add.onclick = (e) => { e.preventDefault(); inv.lines.push({ item_id: null, text: '', guess: false, don_gia: 0, so_luong: 1, ktv: '', the_id: null }); redrawOne(n); };
      el.querySelectorAll('[data-fix]').forEach((b) => b.onclick = () => {
        const t = due(inv), other = paid(inv) - inv[b.dataset.fix];
        inv[b.dataset.fix] = Math.max(0, t - other);
        if (paid(inv) > t) { inv.tm = b.dataset.fix === 'tm' ? t : 0; inv.ck = b.dataset.fix === 'ck' ? t : 0; inv.pos = 0; }
        redrawOne(n);
      });
      const rm = el.querySelector('[data-rm]');
      if (rm) rm.onclick = () => { quick.invoices.splice(n, 1); review(); };
      const pr = el.querySelector('[data-print]');
      if (pr) pr.onclick = () => printInvoice(inv.result);
    };
    async function payAll() {
      const pend = quick.invoices.map((x, n) => [x, n]).filter(([x]) => x.status !== 'done');
      const bad = pend.filter(([x]) => !x.lines.length || x.lines.some((l) => !l.item_id));
      if (bad.length) return toast(`Hoá đơn số ${bad.map(([, n]) => n + 1).join(', ')} còn dịch vụ chưa đúng tên trong danh mục (ô màu đỏ)`, 'error');
      const btn = foot.querySelector('#qpay'); btn.disabled = true; btn.textContent = 'Đang thanh toán…';
      let ok = 0;
      for (const [inv] of pend) {
        try {
          let kid = inv.khach ? inv.khach.id : null;
          if (!kid && (inv.name || inv.phone)) {
            kid = (await api('/api/customers', { ten: inv.name || 'Khách ' + inv.phone, sdt: inv.phone })).id;
            inv.khach = await api('/api/customers/' + kid);
          }
          inv.result = await api('/api/invoices', {
            khach_id: kid, giam_gia: inv.giam, tien_mat: inv.tm, chuyen_khoan: inv.ck, the: inv.pos, ghi_chu: 'Nhập nhanh',
            lines: inv.lines.map((l) => ({ hang_hoa_id: l.item_id, so_luong: l.so_luong, don_gia: l.don_gia, ktv_ids: l.ktv ? [Number(l.ktv)] : [], the_id: l.the_id })),
          });
          inv.status = 'done'; ok++;
        } catch (e) { inv.status = 'error'; inv.error = e.message; }
      }
      toast(`Đã thanh toán ${ok}/${pend.length} hoá đơn`, ok === pend.length ? '' : 'error');
      if (onDone) await onDone();
      review();
    }
    body.innerHTML = `<datalist id="qitems">${items.map((i) => `<option value="${esc(i.ten)}">${money(i.gia_ban)}đ</option>`).join('')}</datalist>
      <div class="small muted">Ô <span class="badge warn">vàng</span> là dịch vụ app đoán từ chữ bạn viết: kiểm tra lại. Ô <span class="badge danger">đỏ</span> là chưa tìm thấy, gõ lại tên để chọn.</div>
      <div class="stack" style="gap:10px">${quick.invoices.map(block).join('') || '<div class="empty">Không còn hoá đơn nào</div>'}</div>`;
    quick.invoices.forEach((_, n) => bindOne(n));
    summary();
  }
}

// Dùng cho kiểm thử
export const _test = { parseLine, parseAmount, parsePay, matchServices };
