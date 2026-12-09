// Thiết lập: thông tin spa, tài khoản ngân hàng (mã QR), sao lưu, nhập dữ liệu KiotViet
import { api, state, esc, fmtDate, toast, reloadData, confirmBox, openModal, logout, BANKS } from '../core.js';
import { renderExport, renderKiotvietExport } from './export.js';


export async function renderSettings(view) {
  const s = state.data.settings;
  const f = (k, label, ph = '') => `<label class="field">${label}<input data-k="${k}" value="${esc(s[k] || '')}" placeholder="${esc(ph)}"></label>`;
  view.innerHTML = `<div class="page-head"><h1>Thiết lập</h1></div>
    <div class="cols"><div class="main stack">
      <section class="card"><h2>Thông tin in trên bill</h2><div class="form-grid">
        ${f('ten_spa', 'Tên spa', 'Ví dụ: Kim Yeon Beauty')}${f('sdt', 'Số điện thoại')}${f('dia_chi', 'Địa chỉ')}${f('loi_cam_on', 'Lời cảm ơn cuối bill', 'Cảm ơn quý khách, hẹn gặp lại!')}</div></section>
      <section class="card"><h2>Tài khoản nhận chuyển khoản (tạo mã QR)</h2><div class="form-grid">
        <label class="field">Ngân hàng<select data-k="ngan_hang"><option value="">— Chọn —</option>${BANKS.map(([c, n]) => `<option value="${c}" ${s.ngan_hang === c ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        ${f('so_tai_khoan', 'Số tài khoản')}${f('chu_tai_khoan', 'Tên chủ tài khoản', 'VIẾT HOA KHÔNG DẤU')}</div>
        <label class="row small" style="gap:8px;margin-top:12px"><input type="checkbox" id="qrbill" ${s.in_qr_bill !== '0' ? 'checked' : ''} style="height:auto">In mã QR chuyển khoản trên bill</label>
        <p class="small muted" style="margin-bottom:0">Mã QR có sẵn số tiền, hiện ở màn Bán hàng khi chọn chuyển khoản và in trên bill. App tự tạo mã, không cần Internet.</p></section>
      <section class="card" id="gdrive"><h2>Đồng bộ Google Drive (đăng nhập Gmail)</h2><div class="muted">Đang kiểm tra…</div></section>
      <section class="card"><h2>Sao lưu trên máy</h2>
        <p style="margin-top:0">App tự sao lưu mỗi ngày vào thư mục <code>data/sao-luu</code> và giữ 30 bản gần nhất. Có thể chép thêm vào một thư mục khác (ổ USB, ổ mạng).</p>
        ${f('thu_muc_sao_luu', 'Thư mục sao lưu thêm', 'Ví dụ: E:\\SaoLuuSpa')}
        <div class="row" style="margin-top:10px"><button id="bk">Sao lưu ngay</button><span class="small muted">Lần gần nhất: ${s.sao_luu_cuoi ? fmtDate(s.sao_luu_cuoi, true) : 'chưa có'}</span></div></section>
      <div><button class="btn-primary btn-lg" id="save">Lưu thiết lập</button></div>
      <section class="card" id="export"></section>
      <section class="card" id="export-kv"></section>
    </div>
    <aside class="side stack">
      <section class="card"><h2>Nhập dữ liệu từ KiotViet</h2>
        <p style="margin-top:0" class="small">Chọn một hoặc nhiều file Excel xuất từ KiotViet: <b>Danh sách sản phẩm, Bảng giá, Danh sách khách hàng, Chi tiết hoá đơn, Danh sách thẻ dịch vụ, Sổ quỹ</b>. App tự nhận ra loại file và nhập theo đúng thứ tự. Nhập lại nhiều lần không bị trùng.</p>
        <input type="file" id="files" multiple accept=".xlsx" style="height:auto;padding:8px;width:100%">
        <button class="btn-primary" id="imp" style="width:100%;margin-top:10px">Nhập dữ liệu</button>
        <div id="imp-res" class="stack" style="gap:6px;margin-top:10px"></div></section>
      <section class="card"><h2>Dùng trên máy thứ hai</h2><p class="small" style="margin-top:0">Trên máy thứ hai (cùng wifi), mở trình duyệt và gõ địa chỉ:</p>
        ${(state.data.lan || []).map((u) => `<div class="strong" style="font-size:17px">${esc(u)}</div>`).join('') || '<div class="muted small">Máy chính chưa kết nối wifi / mạng LAN</div>'}</section>
      <section class="card"><h2>Phiên bản ${esc(state.data.version || '')}</h2><p class="small" style="margin-top:0">Tắt app trên máy chính (máy thứ hai sẽ không dùng được cho tới khi mở lại).</p>
        <button class="btn-danger" id="shutdown">Tắt app</button></section>
    </aside></div>`;
  renderGoogle(view.querySelector('#gdrive'));
  renderExport(view.querySelector('#export'));
  renderKiotvietExport(view.querySelector('#export-kv'));
  view.querySelector('#shutdown').onclick = async () => {
    if (!(await confirmBox('Tắt app', 'Tắt app trên máy chính? Muốn dùng lại thì mở biểu tượng Quản lý Spa.', 'Tắt app'))) return;
    try { await api('/api/shutdown', {}); } catch {}
    document.getElementById('app').innerHTML = '<div class="login"><div class="card"><h1>App đã tắt</h1><p class="muted">Mở lại bằng biểu tượng Quản lý Spa trên máy chính.</p></div></div>';
  };
  view.querySelector('#save').onclick = async () => {
    const body = {};
    view.querySelectorAll('[data-k]').forEach((el) => { body[el.dataset.k] = el.value; });
    body.in_qr_bill = view.querySelector('#qrbill').checked ? '1' : '0';
    try {
      await api('/api/settings', body); await reloadData(); toast('Đã lưu thiết lập');
      const name = state.data.settings.ten_spa || 'Spa của bạn';
      document.querySelector('.brand-name').textContent = name;
      document.querySelector('.brand-logo').textContent = name.trim()[0].toUpperCase();
    } catch (e) { toast(e.message, 'error'); }
  };
  view.querySelector('#bk').onclick = async () => {
    try {
      const r = await api('/api/backup', {});
      toast(r.errors.length ? 'Lỗi sao lưu: ' + r.errors.join('; ') : 'Đã sao lưu: ' + r.done.length + ' nơi', r.errors.length ? 'error' : '');
      await reloadData();
    } catch (e) { toast(e.message, 'error'); }
  };
  view.querySelector('#imp').onclick = async () => {
    const files = [...view.querySelector('#files').files];
    if (!files.length) return toast('Chọn file Excel trước', 'error');
    const btn = view.querySelector('#imp'); btn.disabled = true; btn.textContent = 'Đang nhập…';
    try {
      const payload = await Promise.all(files.map(async (fl) => {
        const buf = new Uint8Array(await fl.arrayBuffer());
        let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        return { name: fl.name, data: btoa(bin) };
      }));
      const r = await api('/api/import', { files: payload });
      view.querySelector('#imp-res').innerHTML = r.results.map((x) => `<div class="small"><span class="badge ${x.ok ? 'ok' : 'danger'}">${x.ok ? 'Xong' : 'Lỗi'}</span> <b>${esc(x.kind || x.file)}</b>: ${esc(x.message)}</div>`).join('');
      await reloadData();
      toast('Đã nhập dữ liệu');
    } catch (e) { toast(e.message, 'error'); }
    btn.disabled = false; btn.textContent = 'Nhập dữ liệu';
  };
}

// ---------- Đồng bộ Google Drive ----------
const onMainPc = () => ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB');

async function renderGoogle(box) {
  let g;
  try { g = await api('/api/google/status'); } catch (e) { box.innerHTML = `<h2>Đồng bộ Google Drive</h2><div class="danger">${esc(e.message)}</div>`; return; }
  const guide = `<details ${g.configured ? '' : 'open'} style="margin-bottom:12px"><summary class="strong" style="cursor:pointer">Cài đặt lần đầu (khoảng 10 phút, làm một lần)</summary>
    <ol class="small" style="line-height:1.7;padding-left:20px;margin:8px 0 0">
      <li>Vào <a href="https://console.cloud.google.com" target="_blank" rel="noopener">console.cloud.google.com</a>, đăng nhập Gmail của spa, tạo dự án mới (ví dụ "Quan ly Spa").</li>
      <li>Vào <b>APIs &amp; Services → Library</b>, tìm <b>Google Drive API</b>, bấm <b>Enable</b>.</li>
      <li>Vào <b>Google Auth Platform</b> (OAuth consent screen): chọn <b>External</b>, điền tên app và email. Ở mục <b>Audience</b>, bấm <b>Publish app</b> để quyền không tự hết hạn sau 7 ngày.</li>
      <li>Vào <b>Clients → Create client</b>, chọn loại <b>Desktop app</b>, bấm Create. Sao chép <b>Client ID</b> và <b>Client secret</b> dán vào hai ô bên dưới, bấm <b>Lưu</b>.</li>
      <li>Bấm <b>Đăng nhập Google</b> (làm trên máy chính ở quầy). Nếu Google báo "chưa xác minh", bấm <b>Nâng cao → Đi tới app</b>: đây là app của chính bạn.</li>
    </ol></details>`;
  const cfg = `<div class="form-grid"><label class="field">Client ID<input id="gd-id" value="${esc(g.client_id || '')}" placeholder="…apps.googleusercontent.com"></label>
      <label class="field">Client secret<input id="gd-secret" type="password" placeholder="${g.configured ? 'Đã lưu (để trống = giữ nguyên)' : 'GOCSPX-…'}"></label></div>
    <div class="row" style="margin-top:10px"><button id="gd-save">Lưu</button>
      ${g.configured && !g.connected && !g.builtin ? '<button class="btn-primary" id="gd-login">Đăng nhập Google</button>' : ''}</div>`;
  const who = (g.allowed_emails || []).join(', ');
  if (!g.connected && g.builtin) {
    // Bản cài đã có sẵn Client ID và secret: chỉ cần đăng nhập đúng Gmail của spa
    box.innerHTML = `<h2>Đồng bộ Google Drive (đăng nhập Gmail)</h2>
      <p style="margin-top:0">App <b>tự đẩy dữ liệu lên Google Drive</b> mỗi 15 phút khi có thay đổi, giữ 30 bản theo ngày, và cho bản web trên điện thoại dùng được.</p>
      <button class="btn-primary btn-lg" id="gd-login">Đăng nhập Google</button>
      <p class="small muted" style="margin-bottom:0">${who ? `Chỉ đăng nhập được bằng <b>${esc(who)}</b>. ` : ''}Ở màn hình Google hỏi quyền, nhớ <b>tích ô Google Drive</b>.</p>
      ${g.last_error ? `<div class="small danger" style="margin-top:8px">${esc(g.last_error)}</div>` : ''}
      <details style="margin-top:12px"><summary class="small muted" style="cursor:pointer">Dùng Client ID / secret khác</summary>${cfg}</details>`;
  } else if (!g.connected) {
    box.innerHTML = `<h2>Đồng bộ Google Drive (đăng nhập Gmail)</h2>
      <p style="margin-top:0">Kết nối Gmail của spa để app <b>tự đẩy dữ liệu lên Google Drive</b> mỗi 15 phút khi có thay đổi, và giữ 30 bản theo ngày. Máy hỏng hay đổi máy thì cài app, đăng nhập cùng Gmail và khôi phục lại toàn bộ dữ liệu.</p>
      ${guide}${cfg}${g.last_error ? `<div class="small danger" style="margin-top:8px">${esc(g.last_error)}</div>` : ''}`;
  } else {
    box.innerHTML = `<h2>Đồng bộ Google Drive</h2>
      <div class="spread" style="flex-wrap:wrap"><div><span class="badge ok">Đã kết nối</span> <b>${esc(g.email)}</b>
        <div class="small muted" style="margin-top:4px">Lần đồng bộ gần nhất: ${g.last_sync ? fmtDate(g.last_sync, true) : 'chưa có'} · thư mục "Quan ly Spa" trên Google Drive</div></div>
        <label class="row small" style="gap:6px"><input type="checkbox" id="gd-auto" ${g.auto ? 'checked' : ''} style="height:auto">Tự đồng bộ mỗi 15 phút</label></div>
      ${g.last_error ? `<div class="small danger" style="margin-top:8px">Lỗi gần nhất: ${esc(g.last_error)}</div>` : ''}
      <div class="row" style="margin-top:12px"><button class="btn-primary" id="gd-sync">Đồng bộ ngay</button><button id="gd-list">Các bản trên Google Drive / khôi phục</button>
        <button class="btn-danger" id="gd-off" style="margin-left:auto">Ngắt kết nối</button></div>
      ${g.builtin ? '' : `<details style="margin-top:12px"><summary class="small muted" style="cursor:pointer">Đổi Client ID / secret</summary>${cfg}</details>`}`;
  }
  const $ = (id) => box.querySelector('#' + id);
  const again = () => renderGoogle(box);
  if ($('gd-save')) $('gd-save').onclick = async () => {
    try { await api('/api/google/config', { client_id: $('gd-id').value, client_secret: $('gd-secret').value }); toast('Đã lưu'); again(); } catch (e) { toast(e.message, 'error'); }
  };
  if ($('gd-login')) $('gd-login').onclick = async () => {
    if (!onMainPc()) return toast('Hãy đăng nhập Google trên máy chính (máy đang chạy app), mở app bằng địa chỉ http://localhost:3000', 'error');
    try { location.href = (await api('/api/google/auth-url', {})).url; } catch (e) { toast(e.message, 'error'); }
  };
  if ($('gd-auto')) $('gd-auto').onchange = async (e) => { await api('/api/google/config', { auto: e.target.checked }); toast(e.target.checked ? 'Đã bật tự đồng bộ' : 'Đã tắt tự đồng bộ'); };
  if ($('gd-sync')) $('gd-sync').onclick = async () => {
    const b = $('gd-sync'); b.disabled = true; b.textContent = 'Đang đồng bộ…';
    try { const r = await api('/api/google/sync', {}); toast('Đã đồng bộ lên Google Drive (' + kb(r.size) + ')'); } catch (e) { toast(e.message, 'error'); }
    again();
  };
  if ($('gd-off')) $('gd-off').onclick = async () => {
    if (!(await confirmBox('Ngắt kết nối Google', 'App sẽ ngừng đồng bộ. Dữ liệu đã lưu trên Google Drive vẫn còn nguyên.', 'Ngắt kết nối'))) return;
    await api('/api/google/disconnect', {}); again();
  };
  if ($('gd-list')) $('gd-list').onclick = async () => {
    let files;
    try { files = await api('/api/google/backups'); } catch (e) { return toast(e.message, 'error'); }
    const m = openModal({ title: 'Dữ liệu trên Google Drive', wide: true,
      body: `<p style="margin:0" class="small">Khôi phục sẽ <b>thay toàn bộ dữ liệu hiện tại</b> bằng bản bạn chọn (dữ liệu hiện tại vẫn được giữ một bản trong thư mục <code>data</code>). App sẽ tự khởi động lại.</p>
        <div class="table-wrap"><table><thead><tr><th>Bản</th><th>Cập nhật lúc</th><th class="num">Dung lượng</th><th></th></tr></thead><tbody>
        ${files.map((f) => `<tr><td>${f.name === 'spa-moi-nhat.db' ? '<b>Bản mới nhất</b>' : esc(f.name)}</td><td>${new Date(f.modifiedTime).toLocaleString('vi-VN')}</td>
          <td class="num">${kb(Number(f.size || 0))}</td><td><button class="btn-sm" data-r="${esc(f.id)}">Khôi phục</button></td></tr>`).join('') || '<tr><td colspan="4" class="empty">Chưa có bản nào</td></tr>'}</tbody></table></div>` });
    m.el.querySelectorAll('[data-r]').forEach((b) => b.onclick = async () => {
      if (!(await confirmBox('Khôi phục dữ liệu', 'Thay toàn bộ dữ liệu trên máy này bằng bản đã chọn?', 'Khôi phục'))) return;
      try {
        await api('/api/google/restore', { id: b.dataset.r });
        m.close();
        toast('Đã tải bản sao lưu. App đang khởi động lại…');
        for (let i = 0; i < 30; i++) {
          await new Promise((r) => setTimeout(r, 1000));
          try { const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); if (r.status === 400) break; } catch {}
        }
        logout();
      } catch (e) { toast(e.message, 'error'); }
    });
  };
}
