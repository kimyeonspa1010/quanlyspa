// Nhập dữ liệu từ các file Excel xuất ra từ KiotViet Salon & Spa.
// Nhập lại nhiều lần không bị trùng: khách, hàng hoá, thẻ được cập nhật;
// hoá đơn và phiếu thu chi đã có thì bỏ qua.
'use strict';
const { db, tx } = require('./db');
const { readXlsx } = require('./xlsx');

const KINDS = {
  sanpham: 'Danh sách sản phẩm', banggia: 'Bảng giá', khach: 'Danh sách khách hàng',
  hoadon: 'Chi tiết hoá đơn', the: 'Danh sách thẻ dịch vụ', soquy: 'Sổ quỹ',
};
const ORDER = ['sanpham', 'banggia', 'khach', 'hoadon', 'the', 'soquy'];

function detect(rows) {
  const h = new Set(Object.keys(rows[0] || {}));
  if (h.has('Mã thẻ dịch vụ')) return 'the';
  if (h.has('Mã hóa đơn') && h.has('Mã hàng')) return 'hoadon';
  if (h.has('Mã phiếu') && h.has('Loại thu chi')) return 'soquy';
  if (h.has('Giá thiết lập')) return 'banggia';
  if (h.has('Loại hàng') && h.has('Tên hàng hóa')) return 'sanpham';
  if (h.has('Mã khách hàng') && h.has('Tên khách hàng') && h.has('Nợ cần thu hiện tại')) return 'khach';
  return null;
}

const str = (v) => (v == null ? '' : String(v).trim());
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n) : 0; };
const pad = (n) => String(n).padStart(2, '0');

// Ngày giờ: số kiểu Excel, hoặc chữ "28/11/2026 9:47:36 SA"
function toDate(v, withTime = true) {
  if (v == null || v === '') return null;
  let d;
  if (typeof v === 'number') {
    const ms = Math.round((v - 25569) * 86400000);
    const u = new Date(ms);
    d = [u.getUTCFullYear(), u.getUTCMonth() + 1, u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds()];
  } else {
    const m = String(v).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(SA|CH|AM|PM)?)?/i);
    if (!m) return null;
    let hh = Number(m[4] || 0);
    const ap = (m[7] || '').toUpperCase();
    if ((ap === 'CH' || ap === 'PM') && hh < 12) hh += 12;
    if ((ap === 'SA' || ap === 'AM') && hh === 12) hh = 0;
    d = [Number(m[3]), Number(m[2]), Number(m[1]), hh, Number(m[5] || 0), Number(m[6] || 0)];
  }
  const date = `${d[0]}-${pad(d[1])}-${pad(d[2])}`;
  return withTime ? `${date} ${pad(d[3])}:${pad(d[4])}:${pad(d[5])}` : date;
}

function phone(v) {
  let s = str(v).replace(/\D/g, '');
  if (!s) return null;
  if (!s.startsWith('0') && (s.length === 9 || s.length === 10)) s = '0' + s;
  return s;
}

const LOAI = { 'Dịch vụ': 'dich_vu', 'Hàng hóa': 'hang_hoa', 'Gói dịch vụ, liệu trình': 'goi', 'Thẻ tài khoản': 'the_tk' };

function ensureGroup(name) {
  name = str(name).split('>>').map((s) => s.trim()).filter(Boolean).pop() || '';
  if (!name) return null;
  db.prepare('INSERT INTO nhom_hang (ten) VALUES (?) ON CONFLICT(ten) DO NOTHING').run(name);
  return db.prepare('SELECT id FROM nhom_hang WHERE ten=?').get(name).id;
}

// Mã hàng đã xoá trong KiotViet có đuôi {DEL}: tạo thành hàng ngừng kinh doanh
function itemId(code, name, loai = 'dich_vu') {
  const raw = str(code);
  if (!raw) return null;
  const deleted = raw.includes('{DEL}');
  const ma = raw.replace('{DEL}', '').trim();
  const r = db.prepare('SELECT id FROM hang_hoa WHERE ma=?').get(ma);
  if (r) return r.id;
  return Number(db.prepare('INSERT INTO hang_hoa (ma, ten, loai, dang_kd) VALUES (?,?,?,?)').run(ma, str(name) || ma, loai, deleted ? 0 : 1).lastInsertRowid);
}

function staffId(name) {
  let n = str(name);
  if (!n || /^chưa xác định$/i.test(n)) return null;
  const left = /\(Đã nghỉ\)/i.test(n);
  n = n.replace(/\(Đã nghỉ\)/i, '').trim();
  db.prepare('INSERT INTO nhan_vien (ten, vai_tro, dang_lam) VALUES (?,?,?) ON CONFLICT(ten) DO NOTHING').run(n, 'ktv', left ? 0 : 1);
  return db.prepare('SELECT id FROM nhan_vien WHERE ten=?').get(n).id;
}

function customerId(code, name, sdt) {
  const ma = str(code);
  if (!ma) return null;
  const r = db.prepare('SELECT id FROM khach_hang WHERE ma=?').get(ma);
  if (r) return r.id;
  return Number(db.prepare('INSERT INTO khach_hang (ma, ten, sdt) VALUES (?,?,?)').run(ma, str(name) || ma, phone(sdt)).lastInsertRowid);
}

function importSanPham(rows) {
  const up = db.prepare(`INSERT INTO hang_hoa (ma, ten, loai, nhom_id, gia_ban, gia_von, ton, thoi_luong, menh_gia, dang_kd)
    VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(ma) DO UPDATE SET ten=excluded.ten, loai=excluded.loai, nhom_id=excluded.nhom_id,
    gia_ban=excluded.gia_ban, gia_von=CASE WHEN excluded.gia_von>0 THEN excluded.gia_von ELSE hang_hoa.gia_von END,
    thoi_luong=excluded.thoi_luong, menh_gia=excluded.menh_gia, dang_kd=excluded.dang_kd`);
  let n = 0;
  for (const r of rows) {
    const ma = str(r['Mã hàng']); if (!ma) continue;
    up.run(ma, str(r['Tên hàng hóa']), LOAI[str(r['Loại hàng'])] || 'hang_hoa', ensureGroup(r['Nhóm hàng(3 Cấp)']),
      num(r['Giá bán']), num(r['Giá vốn']), num(r['Tồn kho']), num(r['Thời lượng']), num(r['Mệnh giá']), num(r['Đang kinh doanh'] ?? 1) ? 1 : 0);
    n++;
  }
  // Thành phần gói: "SP000104:10" = 10 buổi dịch vụ SP000104
  for (const r of rows) {
    const comp = str(r['Dịch vụ/Thành phần']); if (!comp) continue;
    const goi = db.prepare('SELECT id FROM hang_hoa WHERE ma=?').get(str(r['Mã hàng']));
    db.prepare('DELETE FROM goi_thanh_phan WHERE goi_id=?').run(goi.id);
    for (const part of comp.split(/[,;|]/)) {
      const [code, qty] = part.split(':').map((s) => s.trim());
      if (!code) continue;
      db.prepare('INSERT OR REPLACE INTO goi_thanh_phan (goi_id, dich_vu_id, so_buoi) VALUES (?,?,?)').run(goi.id, itemId(code, code), num(qty) || 1);
    }
  }
  return `${n} hàng hoá / dịch vụ`;
}

function importBangGia(rows) {
  const up = db.prepare('UPDATE hang_hoa SET gia_ban=?, gia_von=CASE WHEN ?>0 THEN ? ELSE gia_von END WHERE ma=?');
  let n = 0;
  for (const r of rows) { const g = num(r['Giá vốn']); if (up.run(num(r['Giá thiết lập']), g, g, str(r['Mã hàng hóa'])).changes) n++; }
  return `cập nhật giá ${n} mã`;
}

function importKhach(rows) {
  const up = db.prepare(`INSERT INTO khach_hang (ma, ten, sdt, ngay_sinh, gioi_tinh, dia_chi, nguon, ghi_chu, cong_no, ngay_tao)
    VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(ma) DO UPDATE SET ten=excluded.ten, sdt=excluded.sdt,
    ngay_sinh=COALESCE(excluded.ngay_sinh, khach_hang.ngay_sinh), gioi_tinh=COALESCE(excluded.gioi_tinh, khach_hang.gioi_tinh),
    dia_chi=COALESCE(excluded.dia_chi, khach_hang.dia_chi), nguon=excluded.nguon, cong_no=excluded.cong_no, ngay_tao=excluded.ngay_tao`);
  let n = 0;
  for (const r of rows) {
    const ma = str(r['Mã khách hàng']); if (!ma) continue;
    const addr = [str(r['Địa chỉ']), str(r['Xã/Phường']), str(r['Tỉnh/Thành phố'])].filter(Boolean).join(', ') || null;
    up.run(ma, str(r['Tên khách hàng']), phone(r['Điện thoại']), toDate(r['Ngày sinh'], false), str(r['Giới tính']) || null, addr,
      str(r['Nguồn khách']) || null, str(r['Ghi chú']) || null, num(r['Nợ cần thu hiện tại']), toDate(r['Ngày tạo']));
    n++;
  }
  return `${n} khách hàng`;
}

function importHoaDon(rows) {
  const groups = new Map();
  for (const r of rows) {
    const ma = str(r['Mã hóa đơn']); if (!ma) continue;
    if (!groups.has(ma)) groups.set(ma, []);
    groups.get(ma).push(r);
  }
  const insHd = db.prepare(`INSERT INTO hoa_don (ma, thoi_gian, khach_id, thu_ngan_id, tong_tien_hang, giam_gia, khach_can_tra, khach_da_tra,
    con_no, tien_mat, chuyen_khoan, the, trang_thai, ghi_chu, nguon) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'kiotviet')`);
  const insCt = db.prepare('INSERT INTO chi_tiet_hoa_don (hoa_don_id, hang_hoa_id, ten, so_luong, don_gia, giam_gia, thanh_tien) VALUES (?,?,?,?,?,?,?)');
  const insHh = db.prepare('INSERT INTO hoa_hong (chi_tiet_id, nhan_vien_id, vai_tro, doanh_so) VALUES (?,?,?,?)');
  let n = 0, skip = 0;
  for (const [ma, lines] of groups) {
    if (db.prepare('SELECT 1 FROM hoa_don WHERE ma=?').get(ma)) { skip++; continue; }
    const h = lines[0];
    const st = str(h['Trạng thái']);
    const hdId = Number(insHd.run(ma, toDate(h['Thời gian']), customerId(h['Mã khách hàng'], h['Tên khách hàng'], h['Số điện thoại']),
      staffId(h['Thu ngân']), num(h['Tổng tiền hàng']), num(h['Giảm giá hóa đơn']), num(h['Khách cần trả']), num(h['Khách đã trả']),
      num(h['Còn nợ']), num(h['Tiền mặt']), num(h['Chuyển khoản']), num(h['Thẻ']) + num(h['Ví điện tử']),
      st === 'Đã hủy' ? 'da_huy' : 'hoan_thanh', str(h['Ghi chú']) || null).lastInsertRowid);
    for (const l of lines) {
      const tt = num(l['Thành tiền']);
      const ctId = Number(insCt.run(hdId, itemId(l['Mã hàng'], l['Tên hàng']), str(l['Tên hàng']), num(l['Số lượng']) || 1,
        num(l['Đơn giá']), num(l['Giảm giá']), tt).lastInsertRowid);
      const doers = str(l['Nhân viên làm dịch vụ']).split(',').map((s) => s.trim()).filter(Boolean);
      for (const d of doers) insHh.run(ctId, staffId(d), 'lam', Math.round(tt / doers.length));
      const adv = str(l['Nhân viên tư vấn bán']).split(',').map((s) => s.trim()).filter(Boolean);
      for (const a of adv) insHh.run(ctId, staffId(a), 'tu_van', Math.round(tt / adv.length));
    }
    n++;
  }
  return `${n} hoá đơn mới` + (skip ? `, bỏ qua ${skip} đã có` : '');
}

const TT_THE = { 'Đang hoạt động': 'dang_dung', 'Đã dùng hết': 'het', 'Đã hủy': 'da_huy', 'Đã trả': 'da_hoan' };
function importThe(rows) {
  const up = db.prepare(`INSERT INTO the_lieu_trinh (ma, khach_id, goi_id, dich_vu_id, ten, tong_buoi, da_dung, da_hoan, gia_ban,
    gia_tri_con_lai, trang_thai, ngay_ban, hoa_don_id, lan_dung_cuoi) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(ma) DO UPDATE SET tong_buoi=excluded.tong_buoi, da_dung=excluded.da_dung, da_hoan=excluded.da_hoan,
    gia_tri_con_lai=excluded.gia_tri_con_lai, trang_thai=excluded.trang_thai, lan_dung_cuoi=excluded.lan_dung_cuoi`);
  let n = 0;
  for (const r of rows) {
    const ma = str(r['Mã thẻ dịch vụ']); if (!ma) continue;
    const svc = str(r['Tổng dịch vụ còn lại']).split(/[,;|]/)[0].split(':')[0];
    const hd = db.prepare('SELECT id FROM hoa_don WHERE ma=?').get(str(r['Hóa đơn bán']));
    const conLai = num(r['Còn lại']);
    up.run(ma, customerId(r['Mã KH'], r['Khách hàng'], r['Điện thoại']), itemId(r['Mã hàng'], r['Tên thẻ dịch vụ'], 'goi'),
      svc ? itemId(svc, r['Dịch vụ trong gói']) : null, str(r['Tên thẻ dịch vụ']), num(r['Tổng']), num(r['Đã dùng']), num(r['Đã trả']),
      num(r['Giá bán']), num(r['Giá trị còn lại']), TT_THE[str(r['Trạng thái'])] || (conLai > 0 ? 'dang_dung' : 'het'),
      toDate(r['Ngày bán'], false), hd ? hd.id : null, toDate(r['SD gần nhất'], false));
    n++;
  }
  return `${n} thẻ liệu trình`;
}

function importSoQuy(rows) {
  const ins = db.prepare(`INSERT INTO phieu_thu_chi (ma, thoi_gian, loai, danh_muc, phuong_thuc, so_tien, doi_tuong, khach_id, hoa_don_id, nguoi_tao)
    VALUES (?,?,?,?,?,?,?,?,?, 'KiotViet') ON CONFLICT(ma) DO NOTHING`);
  let n = 0;
  for (const r of rows) {
    const ma = str(r['Mã phiếu']); if (!ma) continue; // bỏ các dòng tổng cuối file
    const tien = num(r['Số tiền']);
    const loai = tien < 0 ? 'chi' : 'thu';
    const dm = str(r['Loại thu chi']).replace(/^Phiếu (thu|chi)\s*/i, '') || 'Khác';
    const maKh = str(r['Mã người nộp/nhận']);
    const kh = maKh.startsWith('KH') ? db.prepare('SELECT id FROM khach_hang WHERE ma=?').get(maKh) : null;
    const hdMa = ma.startsWith('TTHD') ? ma.slice(2) : null;
    const hd = hdMa ? db.prepare('SELECT id FROM hoa_don WHERE ma=?').get(hdMa) : null;
    if (ins.run(ma, toDate(r['Thời gian']), loai, dm, str(r['Phương thức']) || 'Tiền mặt', Math.abs(tien), str(r['Người nộp/nhận']) || null,
      kh ? kh.id : null, hd ? hd.id : null).changes) n++;
  }
  return `${n} phiếu thu chi mới`;
}

const RUN = { sanpham: importSanPham, banggia: importBangGia, khach: importKhach, hoadon: importHoaDon, the: importThe, soquy: importSoQuy };

// files: [{ name, buffer }]
function importFiles(files) {
  const parsed = files.map((f) => {
    try {
      const rows = readXlsx(f.buffer);
      return { name: f.name, rows, kind: detect(rows) };
    } catch (e) { return { name: f.name, error: e.message }; }
  });
  parsed.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const results = [];
  for (const p of parsed) {
    if (p.error) { results.push({ file: p.name, ok: false, message: p.error }); continue; }
    if (!p.kind) { results.push({ file: p.name, ok: false, message: 'Không nhận ra loại file KiotViet này' }); continue; }
    try {
      const msg = tx(() => RUN[p.kind](p.rows));
      results.push({ file: p.name, ok: true, kind: KINDS[p.kind], message: msg });
    } catch (e) { results.push({ file: p.name, ok: false, kind: KINDS[p.kind], message: e.message }); }
  }
  return results;
}

module.exports = { importFiles, toDate };
