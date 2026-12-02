// Chạy các phiếu chờ gửi từ bản web (điện thoại) qua Google Drive.
// Mỗi phiếu là đúng một lần bấm trên bản web: { id, method, path, body, creates?, desc, by }.
// Phiếu được chạy bằng chính các chức năng của máy quầy, nên tiền, thẻ, kho, hoa hồng tính giống hệt khi bấm ở quầy.
'use strict';
const { db, now } = require('./db');
const google = require('./google');

// Chỉ những thao tác này được phép gửi từ xa
const ALLOWED = [
  /^\/api\/customers$/, /^\/api\/customers\/[^/]+\/pay-debt$/,
  /^\/api\/invoices$/, /^\/api\/invoices\/[^/]+\/cancel$/,
  /^\/api\/cards\/[^/]+\/refund$/,
  /^\/api\/items$/, /^\/api\/cashbook$/, /^\/api\/staff$/, /^\/api\/commission-rules$/,
  /^\/api\/settings$/, /^\/api\/appointments$/,
];

class QueueError extends Error {}

// Mã tạm "tmp:…" (khách vừa tạo trên điện thoại) → mã thật trên máy quầy
function resolveTmp(value) {
  if (typeof value === 'string' && value.startsWith('tmp:')) {
    const r = db.prepare('SELECT that FROM hang_cho_ma_tam WHERE tam=?').get(value);
    if (!r) throw new QueueError('Phiếu tham chiếu tới dữ liệu tạo trên điện thoại nhưng chưa được máy quầy nhận');
    return r.that;
  }
  if (Array.isArray(value)) return value.map(resolveTmp);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveTmp(v)]));
  return value;
}

function makeApplier(compiledRoutes) {
  const done = db.prepare('SELECT 1 FROM hang_cho_da_xu_ly WHERE op_id=?');
  const record = db.prepare('INSERT OR REPLACE INTO hang_cho_da_xu_ly (op_id, thoi_gian, nguoi_gui, mo_ta, ket_qua, loi) VALUES (?,?,?,?,?,?)');
  return function apply(op) {
    const id = String(op && op.id || '');
    if (!id || done.get(id)) return;
    const desc = String(op.desc || op.path || '').slice(0, 300);
    const by = String(op.by || 'Điện thoại').slice(0, 100);
    try {
      if (op.bad) throw new QueueError(op.bad);
      if (op.method !== 'POST' || !ALLOWED.some((re) => re.test(String(op.path)))) throw new QueueError('Thao tác này không được phép gửi từ xa');
      const path = String(op.path).split('/').map((seg) => String(resolveTmp(decodeURIComponent(seg)))).join('/');
      const body = resolveTmp(op.body || {});
      if (path === '/api/staff') delete body.ma_pin; // không đổi mã PIN từ xa
      if (path === '/api/settings') delete body.thu_muc_sao_luu; // thư mục sao lưu chỉ đặt ở quầy
      const route = compiledRoutes.find((r) => r.method === 'POST' && r.re.test(path));
      if (!route) throw new QueueError('Không có chức năng ' + path);
      const m = path.match(route.re);
      const params = Object.fromEntries(route.keys.map((k, i) => [k, m[i + 1]]));
      const owner = db.prepare("SELECT id FROM nhan_vien WHERE vai_tro='chu' ORDER BY dang_lam DESC, id LIMIT 1").get();
      const user = { id: owner ? owner.id : null, ten: `${by} (từ xa)`, vai_tro: 'chu' };
      const result = route.fn({ query: new URLSearchParams() }, user, params, body);
      if (op.creates && result && result.id) db.prepare('INSERT OR REPLACE INTO hang_cho_ma_tam (tam, that) VALUES (?,?)').run(String(op.creates), result.id);
      record.run(id, now(), by, desc, result && result.ma ? result.ma : 'ok', null);
      console.log(`Phiếu từ xa: ${desc} → ${result && result.ma ? result.ma : 'xong'}`);
    } catch (e) {
      record.run(id, now(), by, desc, null, e.message);
      console.log(`Phiếu từ xa bị từ chối: ${desc} → ${e.message}`);
    }
  };
}

// Kiểm tra Google Drive mỗi phút
function start(compiledRoutes) {
  const apply = makeApplier(compiledRoutes);
  const tick = () => google.pollQueue(apply)
    .then((n) => { if (n) console.log(`Đã nhận ${n} phiếu từ bản web lúc ${now()}`); })
    .catch((e) => console.log('Lỗi nhận phiếu từ bản web:', e.message));
  setInterval(tick, 60 * 1000);
  setTimeout(tick, 5000);
}

module.exports = { start, makeApplier };
