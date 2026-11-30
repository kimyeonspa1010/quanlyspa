// Các chức năng của app (API). Mỗi hàm nhận (req, user, params, body) và trả về dữ liệu JSON.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { db, DB_FILE, DATA_DIR, now, tx, getSetting, setSetting, nextCode } = require('./db');
const { importFiles } = require('./import-kiotviet');
const google = require('./google');

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg) => { throw new HttpError(400, msg); };
const int = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : 0; };
const q = (sql, ...a) => db.prepare(sql).all(...a);
const one = (sql, ...a) => db.prepare(sql).get(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);

// ---------- Đăng nhập ----------
const sessions = new Map();
function login(_req, _u, _p, b) {
  const pin = String(b.pin || '').trim();
  if (!pin) bad('Nhập mã PIN');
  const u = one("SELECT id, ten, vai_tro FROM nhan_vien WHERE ma_pin=? AND dang_lam=1 AND vai_tro IN ('chu','thu_ngan')", pin);
  if (!u) throw new HttpError(401, 'Mã PIN không đúng');
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, { ...u });
  return { token, user: u };
}
function userFromToken(token) { return token ? sessions.get(token) : null; }

// ---------- Dữ liệu dùng chung ----------
function bootstrap() {
  return {
    // Không gửi khoá bí mật của Google xuống trình duyệt
    settings: Object.fromEntries(q("SELECT khoa, gia_tri FROM cai_dat WHERE khoa NOT LIKE 'gd\\_%' ESCAPE '\\'").map((r) => [r.khoa, r.gia_tri])),
    groups: q('SELECT id, ten FROM nhom_hang ORDER BY ten'),
    staff: q('SELECT id, ten, vai_tro, dang_lam FROM nhan_vien ORDER BY dang_lam DESC, ten'),
    items: listItems(),
    // Địa chỉ để máy thứ hai mở app qua wifi
    lan: Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => `http://${i.address}:${process.env.PORT || 3000}`),
    version: require('../package.json').version,
  };
}
function listItems() {
  const items = q(`SELECT h.*, n.ten AS nhom FROM hang_hoa h LEFT JOIN nhom_hang n ON n.id=h.nhom_id ORDER BY h.dang_kd DESC, h.ten`);
  const comps = q('SELECT g.goi_id, g.dich_vu_id, g.so_buoi, h.ten FROM goi_thanh_phan g JOIN hang_hoa h ON h.id=g.dich_vu_id');
  for (const it of items) it.thanh_phan = comps.filter((c) => c.goi_id === it.id);
  return items;
}

// ---------- Khách hàng ----------
function listCustomers(req) {
  const s = (req.query.get('q') || '').trim();
  const lim = Math.min(int(req.query.get('limit')) || 50, 500);
  const like = `%${s}%`;
  return q(`SELECT k.*, (SELECT COALESCE(SUM(tong_buoi-da_dung-da_hoan),0) FROM the_lieu_trinh t WHERE t.khach_id=k.id AND t.trang_thai='dang_dung') AS buoi_con,
      (SELECT MAX(thoi_gian) FROM hoa_don h WHERE h.khach_id=k.id AND h.trang_thai='hoan_thanh') AS lan_cuoi
    FROM khach_hang k WHERE (?='' OR k.ten LIKE ? OR k.sdt LIKE ? OR k.ma LIKE ?)
    ORDER BY lan_cuoi IS NULL, lan_cuoi DESC LIMIT ?`, s, like, like, like, lim);
}
function getCustomer(_r, _u, p) {
  const k = one('SELECT * FROM khach_hang WHERE id=?', int(p.id));
  if (!k) throw new HttpError(404, 'Không tìm thấy khách');
  k.the = q(`SELECT t.*, d.ten AS dich_vu FROM the_lieu_trinh t LEFT JOIN hang_hoa d ON d.id=t.dich_vu_id WHERE t.khach_id=?
    ORDER BY t.trang_thai!='dang_dung', t.ngay_ban DESC`, k.id);
  k.hoa_don = q(`SELECT h.id, h.ma, h.thoi_gian, h.khach_can_tra, h.con_no, h.trang_thai,
      (SELECT GROUP_CONCAT(c.ten || CASE WHEN c.so_luong>1 THEN ' x' || c.so_luong ELSE '' END, ', ') FROM chi_tiet_hoa_don c WHERE c.hoa_don_id=h.id) AS noi_dung
    FROM hoa_don h WHERE h.khach_id=? ORDER BY h.thoi_gian DESC LIMIT 100`, k.id);
  k.tong_chi = one("SELECT COALESCE(SUM(khach_can_tra),0) s, COUNT(*) n FROM hoa_don WHERE khach_id=? AND trang_thai='hoan_thanh'", k.id);
  k.lich_su_the = q(`SELECT x.*, t.ten FROM hoan_huy_the x JOIN the_lieu_trinh t ON t.id=x.the_id WHERE t.khach_id=? ORDER BY x.thoi_gian DESC`, k.id);
  return k;
}
function saveCustomer(_r, _u, _p, b) {
  const ten = String(b.ten || '').trim();
  if (!ten) bad('Nhập tên khách');
  const sdt = String(b.sdt || '').replace(/\D/g, '') || null;
  if (sdt) {
    const dup = one('SELECT id, ten FROM khach_hang WHERE sdt=? AND id!=?', sdt, int(b.id));
    if (dup) bad(`Số điện thoại đã có ở khách "${dup.ten}"`);
  }
  const f = [ten, sdt, b.ngay_sinh || null, b.gioi_tinh || null, b.dia_chi || null, b.nguon || null, b.loai_da || null, b.van_de_da || null, b.di_ung || null, b.ghi_chu || null];
  if (b.id) {
    run(`UPDATE khach_hang SET ten=?, sdt=?, ngay_sinh=?, gioi_tinh=?, dia_chi=?, nguon=?, loai_da=?, van_de_da=?, di_ung=?, ghi_chu=? WHERE id=?`, ...f, int(b.id));
    return { id: int(b.id) };
  }
  const id = Number(run(`INSERT INTO khach_hang (ma, ten, sdt, ngay_sinh, gioi_tinh, dia_chi, nguon, loai_da, van_de_da, di_ung, ghi_chu, ngay_tao)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, nextCode('khach_hang', 'KH'), ...f, now()).lastInsertRowid);
  return { id };
}
function payDebt(_r, u, p, b) {
  return tx(() => {
    const k = one('SELECT * FROM khach_hang WHERE id=?', int(p.id));
    const tien = int(b.so_tien);
    if (!k) bad('Không tìm thấy khách');
    if (tien <= 0 || tien > k.cong_no) bad('Số tiền thu nợ không hợp lệ');
    run('UPDATE khach_hang SET cong_no=cong_no-? WHERE id=?', tien, k.id);
    run(`INSERT INTO phieu_thu_chi (ma, thoi_gian, loai, danh_muc, phuong_thuc, so_tien, doi_tuong, khach_id, nguoi_tao)
      VALUES (?,?,?,?,?,?,?,?,?)`, nextCode('phieu_thu_chi', 'PT'), now(), 'thu', 'Thu nợ khách', b.phuong_thuc || 'Tiền mặt', tien, k.ten, k.id, u.ten);
    return { ok: true };
  });
}

// ---------- Hoa hồng ----------
function findRule(item, vaiTro, truThe) {
  const scopes = truThe ? ['loai:tru_the', `hang:${item.id}`, `nhom:${item.nhom_id}`] : [`hang:${item.id}`, `nhom:${item.nhom_id}`, `loai:${item.loai}`];
  for (const s of scopes) {
    const r = one('SELECT * FROM bang_hoa_hong WHERE pham_vi=? AND vai_tro=?', s, vaiTro);
    if (r && !(truThe && r.kieu === 'phan_tram' && s !== 'loai:tru_the')) return r;
  }
  return null;
}
function commission(rule, doanhSo, qty) {
  if (!rule) return 0;
  return Math.round(rule.kieu === 'phan_tram' ? (doanhSo * rule.gia_tri) / 100 : rule.gia_tri * qty);
}

// ---------- Bán hàng ----------
function createInvoice(_r, u, _p, b) {
  const lines = Array.isArray(b.lines) ? b.lines : [];
  if (!lines.length) bad('Hoá đơn chưa có dịch vụ / sản phẩm nào');
  return tx(() => {
    const khach = b.khach_id ? one('SELECT * FROM khach_hang WHERE id=?', int(b.khach_id)) : null;
    if (b.khach_id && !khach) bad('Không tìm thấy khách');
    const t = now();
    const prepared = lines.map((l) => {
      const item = one('SELECT * FROM hang_hoa WHERE id=?', int(l.hang_hoa_id));
      if (!item) bad('Có dòng hàng không tồn tại');
      const sl = Math.max(1, int(l.so_luong));
      let card = null, donGia = int(l.don_gia), giam = Math.max(0, int(l.giam_gia));
      if (l.the_id) {
        card = one('SELECT * FROM the_lieu_trinh WHERE id=?', int(l.the_id));
        if (!card || !khach || card.khach_id !== khach.id) bad('Thẻ liệu trình không thuộc khách này');
        if (card.trang_thai !== 'dang_dung') bad(`Thẻ ${card.ma} không còn dùng được`);
        if (card.tong_buoi - card.da_dung - card.da_hoan < sl) bad(`Thẻ ${card.ma} không đủ buổi`);
        donGia = 0; giam = 0;
      }
      if (item.loai === 'goi' && !khach) bad('Bán gói liệu trình cần chọn khách hàng');
      const thanhTien = Math.max(0, donGia * sl - giam);
      return { l, item, sl, donGia, giam, thanhTien, card };
    });
    const tongHang = prepared.reduce((s, x) => s + x.thanhTien, 0);
    const giamHd = Math.min(Math.max(0, int(b.giam_gia)), tongHang);
    const canTra = tongHang - giamHd;
    let tm = Math.max(0, int(b.tien_mat)), ck = Math.max(0, int(b.chuyen_khoan)), th = Math.max(0, int(b.the));
    let daTra = tm + ck + th;
    if (daTra > canTra) { tm = Math.max(0, tm - (daTra - canTra)); daTra = tm + ck + th; } // tiền thừa trả lại khách
    if (daTra > canTra) bad('Số tiền chuyển khoản / thẻ lớn hơn số khách cần trả');
    const conNo = canTra - daTra;
    if (conNo > 0 && !khach) bad('Khách lẻ phải trả đủ. Chọn khách hàng nếu muốn ghi nợ');
    const ma = nextCode('hoa_don', 'BH'); // mã riêng của app, không trùng mã HD của KiotViet
    const hdId = Number(run(`INSERT INTO hoa_don (ma, thoi_gian, khach_id, thu_ngan_id, tong_tien_hang, giam_gia, khach_can_tra, khach_da_tra, con_no,
      tien_mat, chuyen_khoan, the, ghi_chu) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ma, t, khach ? khach.id : null, u.id, tongHang, giamHd, canTra, daTra, conNo, tm, ck, th, b.ghi_chu || null).lastInsertRowid);
    const ratio = tongHang ? canTra / tongHang : 1; // phân bổ giảm giá hoá đơn cho từng dòng khi tính hoa hồng
    for (const x of prepared) {
      const ctId = Number(run(`INSERT INTO chi_tiet_hoa_don (hoa_don_id, hang_hoa_id, ten, so_luong, don_gia, giam_gia, thanh_tien, the_id)
        VALUES (?,?,?,?,?,?,?,?)`, hdId, x.item.id, x.item.ten + (x.card ? ` (trừ thẻ ${x.card.ma})` : ''), x.sl, x.donGia, x.giam, x.thanhTien, x.card ? x.card.id : null).lastInsertRowid);
      let doanhSo = Math.round(x.thanhTien * ratio);
      if (x.card) {
        const perSession = x.card.tong_buoi ? Math.round(x.card.gia_ban / x.card.tong_buoi) : 0;
        doanhSo = perSession * x.sl;
        const left = x.card.tong_buoi - x.card.da_dung - x.card.da_hoan - x.sl;
        run(`UPDATE the_lieu_trinh SET da_dung=da_dung+?, gia_tri_con_lai=MAX(0, gia_tri_con_lai-?), trang_thai=?, lan_dung_cuoi=? WHERE id=?`,
          x.sl, doanhSo, left <= 0 ? 'het' : 'dang_dung', t.slice(0, 10), x.card.id);
      }
      if (x.item.loai === 'hang_hoa') run('UPDATE hang_hoa SET ton=ton-? WHERE id=?', x.sl, x.item.id);
      if (x.item.loai === 'goi') {
        const comps = q('SELECT g.*, h.ten FROM goi_thanh_phan g JOIN hang_hoa h ON h.id=g.dich_vu_id WHERE goi_id=?', x.item.id);
        if (!comps.length) bad(`Gói "${x.item.ten}" chưa khai báo dịch vụ bên trong (vào Hàng hoá để thêm)`);
        const totalSessions = comps.reduce((s, c) => s + c.so_buoi, 0);
        for (let i = 0; i < x.sl; i++) {
          for (const c of comps) {
            const value = Math.round(((x.thanhTien / x.sl) * ratio * c.so_buoi) / totalSessions);
            run(`INSERT INTO the_lieu_trinh (ma, khach_id, goi_id, dich_vu_id, ten, tong_buoi, gia_ban, gia_tri_con_lai, ngay_ban, hoa_don_id)
              VALUES (?,?,?,?,?,?,?,?,?,?)`, nextCode('the_lieu_trinh', 'C'), khach.id, x.item.id, c.dich_vu_id,
              comps.length > 1 ? `${x.item.ten} – ${c.ten}` : x.item.ten, c.so_buoi, value, value, t.slice(0, 10), hdId);
          }
        }
      }
      const ktv = [...new Set((x.l.ktv_ids || []).map(int).filter(Boolean))];
      const tip = Math.max(0, int(x.l.tip));
      if (ktv.length) {
        const rule = findRule(x.item, 'lam', !!x.card);
        const each = Math.round(commission(rule, doanhSo, x.sl) / ktv.length);
        for (const id of ktv) run('INSERT INTO hoa_hong (chi_tiet_id, nhan_vien_id, vai_tro, doanh_so, tien, tip) VALUES (?,?,?,?,?,?)',
          ctId, id, 'lam', Math.round(doanhSo / ktv.length), each, Math.round(tip / ktv.length));
      }
      const tv = int(x.l.tu_van_id);
      if (tv && !x.card) {
        const rule = findRule(x.item, 'tu_van', false);
        run('INSERT INTO hoa_hong (chi_tiet_id, nhan_vien_id, vai_tro, doanh_so, tien) VALUES (?,?,?,?,?)', ctId, tv, 'tu_van', doanhSo, commission(rule, doanhSo, x.sl));
      }
    }
    for (const [pt, amt, suffix] of [['Tiền mặt', tm, ''], ['Chuyển khoản', ck, '-CK'], ['Thẻ', th, '-THE']]) {
      if (amt > 0) run(`INSERT INTO phieu_thu_chi (ma, thoi_gian, loai, danh_muc, phuong_thuc, so_tien, doi_tuong, khach_id, hoa_don_id, nguoi_tao)
        VALUES (?,?,?,?,?,?,?,?,?,?)`, 'TT' + ma + suffix, t, 'thu', 'Tiền khách trả', pt, amt, khach ? khach.ten : 'Khách lẻ', khach ? khach.id : null, hdId, u.ten);
    }
    if (conNo > 0) run('UPDATE khach_hang SET cong_no=cong_no+? WHERE id=?', conNo, khach.id);
    return getInvoice(null, u, { id: hdId });
  });
}
function getInvoice(_r, _u, p) {
  const h = one(`SELECT h.*, k.ten AS khach, k.sdt, k.ma AS ma_khach, n.ten AS thu_ngan FROM hoa_don h
    LEFT JOIN khach_hang k ON k.id=h.khach_id LEFT JOIN nhan_vien n ON n.id=h.thu_ngan_id WHERE h.id=?`, int(p.id));
  if (!h) throw new HttpError(404, 'Không tìm thấy hoá đơn');
  h.lines = q('SELECT * FROM chi_tiet_hoa_don WHERE hoa_don_id=? ORDER BY id', h.id);
  const staff = q(`SELECT x.chi_tiet_id, x.vai_tro, n.ten FROM hoa_hong x JOIN nhan_vien n ON n.id=x.nhan_vien_id
    WHERE x.chi_tiet_id IN (SELECT id FROM chi_tiet_hoa_don WHERE hoa_don_id=?)`, h.id);
  for (const l of h.lines) {
    l.ktv = staff.filter((s) => s.chi_tiet_id === l.id && s.vai_tro === 'lam').map((s) => s.ten).join(', ');
    l.tu_van = staff.filter((s) => s.chi_tiet_id === l.id && s.vai_tro === 'tu_van').map((s) => s.ten).join(', ');
    const card = l.the_id ? one('SELECT tong_buoi, da_dung, da_hoan FROM the_lieu_trinh WHERE id=?', l.the_id) : null;
    if (card) l.con_lai = card.tong_buoi - card.da_dung - card.da_hoan;
  }
  h.the_moi = q('SELECT ma, ten, tong_buoi FROM the_lieu_trinh WHERE hoa_don_id=?', h.id);
  return h;
}
function listInvoices(req) {
  const from = req.query.get('from') || '0000', to = req.query.get('to') || '9999';
  const s = (req.query.get('q') || '').trim(), like = `%${s}%`;
  return q(`SELECT h.id, h.ma, h.thoi_gian, h.khach_can_tra, h.khach_da_tra, h.con_no, h.trang_thai, h.tien_mat, h.chuyen_khoan, h.the,
      COALESCE(k.ten,'Khách lẻ') AS khach, k.sdt
    FROM hoa_don h LEFT JOIN khach_hang k ON k.id=h.khach_id
    WHERE substr(h.thoi_gian,1,10) BETWEEN ? AND ? AND (?='' OR h.ma LIKE ? OR k.ten LIKE ? OR k.sdt LIKE ?)
    ORDER BY h.thoi_gian DESC LIMIT 300`, from, to, s, like, like, like);
}
function cancelInvoice(_r, u, p, b) {
  const lyDo = String(b.ly_do || '').trim();
  if (!lyDo) bad('Nhập lý do huỷ hoá đơn');
  return tx(() => {
    const h = getInvoice(null, u, p);
    if (h.trang_thai === 'da_huy') bad('Hoá đơn đã huỷ trước đó');
    const sold = q('SELECT * FROM the_lieu_trinh WHERE hoa_don_id=?', h.id);
    if (sold.some((c) => c.da_dung > 0 || c.trang_thai === 'da_hoan')) bad('Thẻ liệu trình bán trong hoá đơn này đã được dùng, không huỷ được. Hãy hoàn thẻ thay vì huỷ hoá đơn');
    for (const c of sold) run("UPDATE the_lieu_trinh SET trang_thai='da_huy', gia_tri_con_lai=0 WHERE id=?", c.id);
    for (const l of h.lines) {
      const item = one('SELECT * FROM hang_hoa WHERE id=?', l.hang_hoa_id);
      if (item && item.loai === 'hang_hoa') run('UPDATE hang_hoa SET ton=ton+? WHERE id=?', l.so_luong, item.id);
      if (l.the_id) {
        const c = one('SELECT * FROM the_lieu_trinh WHERE id=?', l.the_id);
        const per = c.tong_buoi ? Math.round(c.gia_ban / c.tong_buoi) : 0;
        run("UPDATE the_lieu_trinh SET da_dung=MAX(0,da_dung-?), gia_tri_con_lai=MIN(gia_ban, gia_tri_con_lai+?), trang_thai=CASE WHEN trang_thai='het' THEN 'dang_dung' ELSE trang_thai END WHERE id=?",
          l.so_luong, per * l.so_luong, c.id);
      }
    }
    if (h.con_no > 0 && h.khach_id) run('UPDATE khach_hang SET cong_no=MAX(0,cong_no-?) WHERE id=?', h.con_no, h.khach_id);
    if (h.khach_da_tra > 0) run(`INSERT INTO phieu_thu_chi (ma, thoi_gian, loai, danh_muc, phuong_thuc, so_tien, doi_tuong, khach_id, hoa_don_id, ghi_chu, nguoi_tao)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`, nextCode('phieu_thu_chi', 'PC'), now(), 'chi', 'Hoàn tiền huỷ hoá đơn', h.chuyen_khoan > 0 ? 'Chuyển khoản' : 'Tiền mặt',
      h.khach_da_tra, h.khach || 'Khách lẻ', h.khach_id, h.id, lyDo, u.ten);
    run("UPDATE hoa_don SET trang_thai='da_huy', ghi_chu=COALESCE(ghi_chu || ' | ','') || ? WHERE id=?", 'Huỷ: ' + lyDo, h.id);
    run('UPDATE hoa_hong SET tien=0, tip=0 WHERE chi_tiet_id IN (SELECT id FROM chi_tiet_hoa_don WHERE hoa_don_id=?)', h.id);
    return { ok: true };
  });
}

// ---------- Hoàn / huỷ thẻ liệu trình ----------
function refundCard(_r, u, p, b) {
  const kieu = b.kieu === 'huy' ? 'huy' : 'hoan';
  const lyDo = String(b.ly_do || '').trim();
  if (!lyDo) bad('Bắt buộc ghi lý do');
  return tx(() => {
    const c = one('SELECT t.*, k.ten AS khach FROM the_lieu_trinh t JOIN khach_hang k ON k.id=t.khach_id WHERE t.id=?', int(p.id));
    if (!c) bad('Không tìm thấy thẻ');
    if (c.trang_thai !== 'dang_dung') bad('Thẻ này không còn hoạt động');
    const buoi = c.tong_buoi - c.da_dung - c.da_hoan;
    const tien = kieu === 'hoan' ? Math.max(0, int(b.so_tien)) : 0;
    if (kieu === 'hoan' && tien <= 0) bad('Nhập số tiền hoàn cho khách');
    let phieuId = null;
    if (tien > 0) phieuId = Number(run(`INSERT INTO phieu_thu_chi (ma, thoi_gian, loai, danh_muc, phuong_thuc, so_tien, doi_tuong, khach_id, ghi_chu, nguoi_tao)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, nextCode('phieu_thu_chi', 'PC'), now(), 'chi', 'Hoàn thẻ liệu trình', b.phuong_thuc || 'Tiền mặt', tien, c.khach, c.khach_id,
      `${c.ma} – ${lyDo}`, u.ten).lastInsertRowid);
    run('UPDATE the_lieu_trinh SET da_hoan=da_hoan+?, gia_tri_con_lai=0, trang_thai=? WHERE id=?', buoi, kieu === 'hoan' ? 'da_hoan' : 'da_huy', c.id);
    run('INSERT INTO hoan_huy_the (the_id, kieu, so_buoi, so_tien, ly_do, nguoi_duyet, thoi_gian, phieu_id) VALUES (?,?,?,?,?,?,?,?)',
      c.id, kieu, buoi, tien, lyDo, u.ten, now(), phieuId);
    return { ok: true };
  });
}

// ---------- Hàng hoá ----------
function saveItem(_r, _u, _p, b) {
  const ten = String(b.ten || '').trim();
  if (!ten) bad('Nhập tên');
  const loai = ['dich_vu', 'hang_hoa', 'goi', 'the_tk'].includes(b.loai) ? b.loai : 'dich_vu';
  let nhom = null;
  if (b.nhom) { run('INSERT INTO nhom_hang (ten) VALUES (?) ON CONFLICT(ten) DO NOTHING', String(b.nhom).trim()); nhom = one('SELECT id FROM nhom_hang WHERE ten=?', String(b.nhom).trim()).id; }
  return tx(() => {
    const f = [ten, loai, nhom, int(b.gia_ban), int(b.gia_von), int(b.ton), int(b.thoi_luong), b.dang_kd === false || b.dang_kd === 0 ? 0 : 1];
    let id = int(b.id);
    if (id) run('UPDATE hang_hoa SET ten=?, loai=?, nhom_id=?, gia_ban=?, gia_von=?, ton=?, thoi_luong=?, dang_kd=? WHERE id=?', ...f, id);
    else id = Number(run('INSERT INTO hang_hoa (ten, loai, nhom_id, gia_ban, gia_von, ton, thoi_luong, dang_kd, ma) VALUES (?,?,?,?,?,?,?,?,?)', ...f, nextCode('hang_hoa', 'SP')).lastInsertRowid);
    if (loai === 'goi' && Array.isArray(b.thanh_phan)) {
      run('DELETE FROM goi_thanh_phan WHERE goi_id=?', id);
      for (const c of b.thanh_phan) if (int(c.dich_vu_id) && int(c.so_buoi) > 0) run('INSERT OR REPLACE INTO goi_thanh_phan VALUES (?,?,?)', id, int(c.dich_vu_id), int(c.so_buoi));
    }
    return { id };
  });
}

// ---------- Sổ quỹ ----------
function cashbook(req) {
  const from = req.query.get('from') || '0000-00-00', to = req.query.get('to') || '9999-12-31';
  const before = one(`SELECT COALESCE(SUM(CASE loai WHEN 'thu' THEN so_tien ELSE -so_tien END),0) s FROM phieu_thu_chi WHERE substr(thoi_gian,1,10) < ?`, from).s;
  const rows = q(`SELECT * FROM phieu_thu_chi WHERE substr(thoi_gian,1,10) BETWEEN ? AND ? ORDER BY thoi_gian DESC LIMIT 5000`, from, to);
  const sum = q(`SELECT loai, phuong_thuc, SUM(so_tien) s FROM phieu_thu_chi WHERE substr(thoi_gian,1,10) BETWEEN ? AND ? GROUP BY loai, phuong_thuc`, from, to);
  const all = q(`SELECT phuong_thuc, SUM(CASE loai WHEN 'thu' THEN so_tien ELSE -so_tien END) s FROM phieu_thu_chi WHERE substr(thoi_gian,1,10) <= ? GROUP BY phuong_thuc`, to);
  const categories = q('SELECT DISTINCT danh_muc FROM phieu_thu_chi ORDER BY danh_muc').map((r) => r.danh_muc);
  return { dau_ky: before, rows, sum, ton_theo_phuong_thuc: all, categories };
}
function addVoucher(_r, u, _p, b) {
  const loai = b.loai === 'chi' ? 'chi' : 'thu';
  const tien = int(b.so_tien);
  if (tien <= 0) bad('Nhập số tiền');
  const dm = String(b.danh_muc || '').trim();
  if (!dm) bad('Chọn hoặc nhập loại thu / chi');
  const id = Number(run(`INSERT INTO phieu_thu_chi (ma, thoi_gian, loai, danh_muc, phuong_thuc, so_tien, doi_tuong, ghi_chu, nguoi_tao) VALUES (?,?,?,?,?,?,?,?,?)`,
    nextCode('phieu_thu_chi', loai === 'thu' ? 'PT' : 'PC'), b.thoi_gian ? String(b.thoi_gian).replace('T', ' ').slice(0, 16) + ':00' : now(), loai, dm,
    b.phuong_thuc || 'Tiền mặt', tien, b.doi_tuong || null, b.ghi_chu || null, u.ten).lastInsertRowid);
  return { id };
}

// ---------- Báo cáo ----------
const BUCKET = {
  day: "substr(X,1,10)", week: "strftime('%Y-T%W', X)", month: "substr(X,1,7)",
  quarter: "substr(X,1,4) || '-Q' || ((CAST(substr(X,6,2) AS INTEGER)+2)/3)", year: "substr(X,1,4)",
};
function report(req) {
  const from = req.query.get('from'), to = req.query.get('to');
  const g = BUCKET[req.query.get('group')] || BUCKET.day;
  const b = (col) => g.replaceAll('X', col);
  const hd = "trang_thai='hoan_thanh' AND substr(thoi_gian,1,10) BETWEEN ? AND ?";
  const sales = q(`SELECT ${b('thoi_gian')} k, SUM(khach_can_tra) dt, COUNT(*) n FROM hoa_don WHERE ${hd} GROUP BY k`, from, to);
  const cash = q(`SELECT ${b('thoi_gian')} k, SUM(CASE loai WHEN 'thu' THEN so_tien END) thu, SUM(CASE loai WHEN 'chi' THEN so_tien END) chi
    FROM phieu_thu_chi WHERE substr(thoi_gian,1,10) BETWEEN ? AND ? GROUP BY k`, from, to);
  const keys = [...new Set([...sales.map((r) => r.k), ...cash.map((r) => r.k)])].sort();
  const series = keys.map((k) => {
    const s = sales.find((r) => r.k === k) || {}, c = cash.find((r) => r.k === k) || {};
    return { k, doanh_thu: s.dt || 0, hoa_don: s.n || 0, thu: c.thu || 0, chi: c.chi || 0 };
  });
  const tot = one(`SELECT COALESCE(SUM(khach_can_tra),0) dt, COUNT(*) n, COUNT(DISTINCT khach_id) kh, COALESCE(SUM(con_no),0) no FROM hoa_don WHERE ${hd}`, from, to);
  const cashTot = one(`SELECT COALESCE(SUM(CASE loai WHEN 'thu' THEN so_tien END),0) thu, COALESCE(SUM(CASE loai WHEN 'chi' THEN so_tien END),0) chi
    FROM phieu_thu_chi WHERE substr(thoi_gian,1,10) BETWEEN ? AND ?`, from, to);
  const newCus = one(`SELECT COUNT(*) n FROM (SELECT khach_id, MIN(thoi_gian) f FROM hoa_don WHERE trang_thai='hoan_thanh' AND khach_id IS NOT NULL GROUP BY khach_id)
    WHERE substr(f,1,10) BETWEEN ? AND ?`, from, to).n;
  const cogs = one(`SELECT COALESCE(SUM(c.so_luong*h.gia_von),0) s FROM chi_tiet_hoa_don c JOIN hoa_don d ON d.id=c.hoa_don_id JOIN hang_hoa h ON h.id=c.hang_hoa_id
    WHERE d.trang_thai='hoan_thanh' AND substr(d.thoi_gian,1,10) BETWEEN ? AND ? AND h.loai='hang_hoa'`, from, to).s;
  const top = q(`SELECT c.ten, h.loai, SUM(c.so_luong) sl, SUM(c.thanh_tien) tt FROM chi_tiet_hoa_don c JOIN hoa_don d ON d.id=c.hoa_don_id
    LEFT JOIN hang_hoa h ON h.id=c.hang_hoa_id WHERE d.trang_thai='hoan_thanh' AND substr(d.thoi_gian,1,10) BETWEEN ? AND ? AND c.the_id IS NULL
    GROUP BY c.hang_hoa_id ORDER BY tt DESC LIMIT 10`, from, to);
  const chiDm = q(`SELECT danh_muc, SUM(so_tien) s FROM phieu_thu_chi WHERE loai='chi' AND substr(thoi_gian,1,10) BETWEEN ? AND ? GROUP BY danh_muc ORDER BY s DESC`, from, to);
  const usedSessions = one(`SELECT COALESCE(SUM(c.so_luong),0) n FROM chi_tiet_hoa_don c JOIN hoa_don d ON d.id=c.hoa_don_id LEFT JOIN hang_hoa h ON h.id=c.hang_hoa_id
    WHERE d.trang_thai='hoan_thanh' AND substr(d.thoi_gian,1,10) BETWEEN ? AND ? AND (c.the_id IS NOT NULL OR (c.thanh_tien=0 AND h.loai='dich_vu'))`, from, to).n;
  const prepaid = one("SELECT COALESCE(SUM(gia_tri_con_lai),0) v, COALESCE(SUM(tong_buoi-da_dung-da_hoan),0) b, COUNT(*) n FROM the_lieu_trinh WHERE trang_thai='dang_dung'");
  const debt = one('SELECT COALESCE(SUM(cong_no),0) s, COUNT(CASE WHEN cong_no>0 THEN 1 END) n FROM khach_hang');
  const lowStock = q("SELECT ten, ton FROM hang_hoa WHERE loai='hang_hoa' AND dang_kd=1 AND ton BETWEEN 0 AND 3 AND gia_ban>0 ORDER BY ton LIMIT 10");
  const negStock = one("SELECT COUNT(*) n FROM hang_hoa WHERE loai='hang_hoa' AND dang_kd=1 AND ton<0").n;
  const birthdays = q("SELECT id, ten, sdt FROM khach_hang WHERE substr(ngay_sinh,6,5)=strftime('%m-%d','now','localtime')");
  return { series, tong: { ...tot, ...cashTot, khach_moi: newCus, gia_von_hang: cogs, buoi_tru_the: usedSessions }, top, chi_theo_muc: chiDm, prepaid, debt, lowStock, negStock, birthdays };
}

// ---------- Nhân viên & hoa hồng ----------
function saveStaff(_r, _u, _p, b) {
  const ten = String(b.ten || '').trim();
  if (!ten) bad('Nhập tên nhân viên');
  const vai = ['chu', 'thu_ngan', 'ktv'].includes(b.vai_tro) ? b.vai_tro : 'ktv';
  const pin = String(b.ma_pin || '').trim() || null;
  if (pin && !/^\d{4,8}$/.test(pin)) bad('Mã PIN gồm 4–8 chữ số');
  if (pin && one('SELECT 1 FROM nhan_vien WHERE ma_pin=? AND id!=?', pin, int(b.id))) bad('Mã PIN này đã có người dùng');
  if (b.id) {
    const keepPin = b.ma_pin === undefined;
    run(`UPDATE nhan_vien SET ten=?, vai_tro=?, dang_lam=?${keepPin ? '' : ', ma_pin=?'} WHERE id=?`, ...[ten, vai, b.dang_lam === false || b.dang_lam === 0 ? 0 : 1, ...(keepPin ? [] : [pin]), int(b.id)]);
    if (!one("SELECT 1 FROM nhan_vien WHERE vai_tro='chu' AND dang_lam=1 AND ma_pin IS NOT NULL")) bad('Phải còn ít nhất một chủ spa có mã PIN');
    return { id: int(b.id) };
  }
  return { id: Number(run('INSERT INTO nhan_vien (ten, vai_tro, ma_pin) VALUES (?,?,?)', ten, vai, pin).lastInsertRowid) };
}
function staffReport(req) {
  const from = req.query.get('from'), to = req.query.get('to');
  const rows = q(`SELECT n.id, n.ten, n.vai_tro, n.dang_lam,
      COUNT(CASE WHEN x.vai_tro='lam' THEN 1 END) buoi, COUNT(CASE WHEN x.vai_tro='lam' AND c.the_id IS NOT NULL THEN 1 END) buoi_the,
      COALESCE(SUM(CASE WHEN x.vai_tro='lam' THEN x.doanh_so END),0) ds_lam, COALESCE(SUM(CASE WHEN x.vai_tro='tu_van' THEN x.doanh_so END),0) ds_tv,
      COALESCE(SUM(CASE WHEN x.vai_tro='lam' THEN x.tien END),0) hh_lam, COALESCE(SUM(CASE WHEN x.vai_tro='tu_van' THEN x.tien END),0) hh_tv,
      COALESCE(SUM(x.tip),0) tip
    FROM nhan_vien n LEFT JOIN hoa_hong x ON x.nhan_vien_id=n.id
      AND x.chi_tiet_id IN (SELECT c2.id FROM chi_tiet_hoa_don c2 JOIN hoa_don d ON d.id=c2.hoa_don_id WHERE d.trang_thai='hoan_thanh' AND substr(d.thoi_gian,1,10) BETWEEN ? AND ?)
    LEFT JOIN chi_tiet_hoa_don c ON c.id=x.chi_tiet_id
    GROUP BY n.id ORDER BY n.dang_lam DESC, hh_lam+hh_tv DESC, ds_lam DESC`, from, to);
  return rows;
}
function staffDetail(req, _u, p) {
  const from = req.query.get('from'), to = req.query.get('to');
  return q(`SELECT d.thoi_gian, d.ma, c.ten, c.so_luong, x.vai_tro, x.doanh_so, x.tien, x.tip, COALESCE(k.ten,'Khách lẻ') khach
    FROM hoa_hong x JOIN chi_tiet_hoa_don c ON c.id=x.chi_tiet_id JOIN hoa_don d ON d.id=c.hoa_don_id LEFT JOIN khach_hang k ON k.id=d.khach_id
    WHERE x.nhan_vien_id=? AND d.trang_thai='hoan_thanh' AND substr(d.thoi_gian,1,10) BETWEEN ? AND ? ORDER BY d.thoi_gian DESC LIMIT 300`, int(p.id), from, to);
}
function getRules() { return q('SELECT * FROM bang_hoa_hong ORDER BY pham_vi, vai_tro'); }
function saveRules(_r, _u, _p, b) {
  const rules = Array.isArray(b.rules) ? b.rules : [];
  return tx(() => {
    run('DELETE FROM bang_hoa_hong');
    for (const r of rules) {
      if (!r.pham_vi || !['lam', 'tu_van'].includes(r.vai_tro)) continue;
      const v = Number(r.gia_tri);
      if (!Number.isFinite(v) || v <= 0) continue;
      run('INSERT OR REPLACE INTO bang_hoa_hong (pham_vi, vai_tro, kieu, gia_tri) VALUES (?,?,?,?)', r.pham_vi, r.vai_tro, r.kieu === 'tien' ? 'tien' : 'phan_tram', v);
    }
    return getRules();
  });
}

// ---------- Thiết lập, nhập dữ liệu, sao lưu ----------
const SETTING_KEYS = ['ten_spa', 'dia_chi', 'sdt', 'loi_cam_on', 'ngan_hang', 'so_tai_khoan', 'chu_tai_khoan', 'thu_muc_sao_luu'];
function saveSettings(_r, _u, _p, b) {
  for (const k of SETTING_KEYS) if (k in b) setSetting(k, String(b[k] ?? '').trim());
  return bootstrap().settings;
}
function doImport(_r, _u, _p, b) {
  const files = (b.files || []).map((f) => ({ name: f.name, buffer: Buffer.from(f.data, 'base64') }));
  if (!files.length) bad('Chưa chọn file');
  return { results: importFiles(files) };
}
function backupNow() {
  const stamp = now().replace(/[: ]/g, '-').slice(0, 16);
  const dirs = [path.join(DATA_DIR, 'sao-luu')];
  const extra = getSetting('thu_muc_sao_luu');
  if (extra) dirs.push(extra);
  const done = [], errors = [];
  for (const dir of dirs) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `spa-${stamp}.db`);
      if (fs.existsSync(file)) fs.unlinkSync(file);
      db.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
      done.push(file);
      const old = fs.readdirSync(dir).filter((f) => /^spa-.*\.db$/.test(f)).sort();
      for (const f of old.slice(0, Math.max(0, old.length - 30))) fs.unlinkSync(path.join(dir, f)); // giữ 30 bản gần nhất
    } catch (e) { errors.push(`${dir}: ${e.message}`); }
  }
  setSetting('sao_luu_cuoi', now());
  return { done, errors };
}
function autoBackup() {
  const last = getSetting('sao_luu_cuoi');
  if (!last || last.slice(0, 10) !== now().slice(0, 10)) {
    const r = backupNow();
    console.log('Sao lưu tự động:', r.done.join(', ') || r.errors.join('; '));
  }
}

// Bảng định tuyến: [phương thức, đường dẫn, hàm, quyền ('all' = mọi người đã đăng nhập, 'chu' = chỉ chủ spa)]
const routes = [
  ['POST', '/api/login', login, 'public'],
  ['GET', '/api/bootstrap', bootstrap, 'all'],
  ['GET', '/api/customers', listCustomers, 'all'],
  ['POST', '/api/customers', saveCustomer, 'all'],
  ['GET', '/api/customers/:id', getCustomer, 'all'],
  ['POST', '/api/customers/:id/pay-debt', payDebt, 'all'],
  ['POST', '/api/invoices', createInvoice, 'all'],
  ['GET', '/api/invoices', listInvoices, 'all'],
  ['GET', '/api/invoices/:id', getInvoice, 'all'],
  ['POST', '/api/invoices/:id/cancel', cancelInvoice, 'chu'],
  ['POST', '/api/cards/:id/refund', refundCard, 'chu'],
  ['GET', '/api/items', listItems, 'all'],
  ['POST', '/api/items', saveItem, 'chu'],
  ['GET', '/api/cashbook', cashbook, 'all'],
  ['POST', '/api/cashbook', addVoucher, 'all'],
  ['GET', '/api/report', report, 'chu'],
  ['POST', '/api/staff', saveStaff, 'chu'],
  ['GET', '/api/staff-report', staffReport, 'chu'],
  ['GET', '/api/staff/:id/detail', staffDetail, 'chu'],
  ['GET', '/api/commission-rules', getRules, 'chu'],
  ['POST', '/api/commission-rules', saveRules, 'chu'],
  ['POST', '/api/settings', saveSettings, 'chu'],
  ['POST', '/api/import', doImport, 'chu'],
  ['POST', '/api/backup', backupNow, 'chu'],
  ['POST', '/api/shutdown', () => ({ ok: true, shutdown: true }), 'chu'],
  ['GET', '/api/google/status', () => google.status(), 'chu'],
  ['POST', '/api/google/config', (_r, _u, _p, b) => google.saveConfig(b), 'chu'],
  ['POST', '/api/google/auth-url', () => google.authUrl(), 'chu'],
  ['POST', '/api/google/sync', () => google.syncNow(), 'chu'],
  ['GET', '/api/google/backups', () => google.listBackups(), 'chu'],
  ['POST', '/api/google/restore', (_r, _u, _p, b) => google.restore(String(b.id || '')), 'chu'],
  ['POST', '/api/google/disconnect', () => google.disconnect(), 'chu'],
];

module.exports = { routes, userFromToken, HttpError, autoBackup, DB_FILE };
