// Các truy vấn chỉ đọc, dùng chung cho máy chủ ở quầy (node:sqlite) và bản web xem từ xa (sql.js trong trình duyệt).
// q(sql, ...args) trả về mảng dòng; one(sql, ...args) trả về một dòng; p là URLSearchParams.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.makeSpaQueries = factory;
})(typeof self !== 'undefined' ? self : this, function makeQueries({ q, one, notFound }) {
  const int = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : 0; };

  function bootstrap() {
    return {
      // Không gửi khoá bí mật của Google xuống trình duyệt
      settings: Object.fromEntries(q("SELECT khoa, gia_tri FROM cai_dat WHERE khoa NOT LIKE 'gd\\_%' ESCAPE '\\'").map((r) => [r.khoa, r.gia_tri])),
      groups: q('SELECT id, ten FROM nhom_hang ORDER BY ten'),
      staff: q('SELECT id, ten, vai_tro, dang_lam FROM nhan_vien ORDER BY dang_lam DESC, ten'),
      items: listItems(),
    };
  }
  function listItems() {
    const items = q(`SELECT h.*, n.ten AS nhom FROM hang_hoa h LEFT JOIN nhom_hang n ON n.id=h.nhom_id ORDER BY h.dang_kd DESC, h.ten`);
    const comps = q('SELECT g.goi_id, g.dich_vu_id, g.so_buoi, h.ten FROM goi_thanh_phan g JOIN hang_hoa h ON h.id=g.dich_vu_id');
    for (const it of items) it.thanh_phan = comps.filter((c) => c.goi_id === it.id);
    return items;
  }


  function listCustomers(p) {
    const s = (p.get('q') || '').trim();
    const lim = Math.min(int(p.get('limit')) || 50, 500);
    const like = `%${s}%`;
    return q(`SELECT k.*, (SELECT COALESCE(SUM(tong_buoi-da_dung-da_hoan),0) FROM the_lieu_trinh t WHERE t.khach_id=k.id AND t.trang_thai='dang_dung') AS buoi_con,
        (SELECT MAX(thoi_gian) FROM hoa_don h WHERE h.khach_id=k.id AND h.trang_thai='hoan_thanh') AS lan_cuoi
      FROM khach_hang k WHERE (?='' OR k.ten LIKE ? OR k.sdt LIKE ? OR k.ma LIKE ?)
      ORDER BY lan_cuoi IS NULL, lan_cuoi DESC LIMIT ?`, s, like, like, like, lim);
  }
  function getCustomer(id) {
    const k = one('SELECT * FROM khach_hang WHERE id=?', int(id));
    if (!k) throw notFound('Không tìm thấy khách');
    k.the = q(`SELECT t.*, d.ten AS dich_vu FROM the_lieu_trinh t LEFT JOIN hang_hoa d ON d.id=t.dich_vu_id WHERE t.khach_id=?
      ORDER BY t.trang_thai!='dang_dung', t.ngay_ban DESC`, k.id);
    k.hoa_don = q(`SELECT h.id, h.ma, h.thoi_gian, h.khach_can_tra, h.con_no, h.trang_thai,
        (SELECT GROUP_CONCAT(c.ten || CASE WHEN c.so_luong>1 THEN ' x' || c.so_luong ELSE '' END, ', ') FROM chi_tiet_hoa_don c WHERE c.hoa_don_id=h.id) AS noi_dung
      FROM hoa_don h WHERE h.khach_id=? ORDER BY h.thoi_gian DESC LIMIT 100`, k.id);
    k.tong_chi = one("SELECT COALESCE(SUM(khach_can_tra),0) s, COUNT(*) n FROM hoa_don WHERE khach_id=? AND trang_thai='hoan_thanh'", k.id);
    k.lich_su_the = q(`SELECT x.*, t.ten FROM hoan_huy_the x JOIN the_lieu_trinh t ON t.id=x.the_id WHERE t.khach_id=? ORDER BY x.thoi_gian DESC`, k.id);
    k.lich_hen = q(`SELECT l.*, n.ten AS nhan_vien_ten FROM lich_hen l LEFT JOIN nhan_vien n ON n.id=l.nhan_vien_id
      WHERE l.khach_id=? ORDER BY l.thoi_gian DESC LIMIT 20`, k.id).map(apptRow);
    return k;
  }

  function getInvoice(id) {
    const h = one(`SELECT h.*, k.ten AS khach, k.sdt, k.ma AS ma_khach, n.ten AS thu_ngan FROM hoa_don h
      LEFT JOIN khach_hang k ON k.id=h.khach_id LEFT JOIN nhan_vien n ON n.id=h.thu_ngan_id WHERE h.id=?`, int(id));
    if (!h) throw notFound('Không tìm thấy hoá đơn');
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
  function listInvoices(p) {
    const from = p.get('from') || '0000', to = p.get('to') || '9999';
    const s = (p.get('q') || '').trim(), like = `%${s}%`;
    return q(`SELECT h.id, h.ma, h.thoi_gian, h.khach_can_tra, h.khach_da_tra, h.con_no, h.trang_thai, h.tien_mat, h.chuyen_khoan, h.the,
        COALESCE(k.ten,'Khách lẻ') AS khach, k.sdt
      FROM hoa_don h LEFT JOIN khach_hang k ON k.id=h.khach_id
      WHERE substr(h.thoi_gian,1,10) BETWEEN ? AND ? AND (?='' OR h.ma LIKE ? OR k.ten LIKE ? OR k.sdt LIKE ?)
      ORDER BY h.thoi_gian DESC LIMIT 5000`, from, to, s, like, like, like);
  }

  function cashbook(p) {
    const from = p.get('from') || '0000-00-00', to = p.get('to') || '9999-12-31';
    const before = one(`SELECT COALESCE(SUM(CASE loai WHEN 'thu' THEN so_tien ELSE -so_tien END),0) s FROM phieu_thu_chi WHERE substr(thoi_gian,1,10) < ?`, from).s;
    const rows = q(`SELECT * FROM phieu_thu_chi WHERE substr(thoi_gian,1,10) BETWEEN ? AND ? ORDER BY thoi_gian DESC LIMIT 5000`, from, to);
    const sum = q(`SELECT loai, phuong_thuc, SUM(so_tien) s FROM phieu_thu_chi WHERE substr(thoi_gian,1,10) BETWEEN ? AND ? GROUP BY loai, phuong_thuc`, from, to);
    const all = q(`SELECT phuong_thuc, SUM(CASE loai WHEN 'thu' THEN so_tien ELSE -so_tien END) s FROM phieu_thu_chi WHERE substr(thoi_gian,1,10) <= ? GROUP BY phuong_thuc`, to);
    const categories = q('SELECT DISTINCT danh_muc FROM phieu_thu_chi ORDER BY danh_muc').map((r) => r.danh_muc);
    // Quỹ đầu kỳ của từng quỹ tiền (tiền mặt, chuyển khoản…)
    const dau_ky_pt = q(`SELECT phuong_thuc, SUM(CASE loai WHEN 'thu' THEN so_tien ELSE -so_tien END) s FROM phieu_thu_chi WHERE substr(thoi_gian,1,10) < ? GROUP BY phuong_thuc`, from);
    const methods = q('SELECT phuong_thuc, COUNT(*) n FROM phieu_thu_chi GROUP BY phuong_thuc ORDER BY n DESC').map((r) => r.phuong_thuc);
    return { dau_ky: before, dau_ky_pt, methods, rows, sum, ton_theo_phuong_thuc: all, categories };
  }

  const BUCKET = {
    day: "substr(X,1,10)", week: "strftime('%Y-T%W', X)", month: "substr(X,1,7)",
    quarter: "substr(X,1,4) || '-Q' || ((CAST(substr(X,6,2) AS INTEGER)+2)/3)", year: "substr(X,1,4)",
  };
  function report(p) {
    const from = p.get('from'), to = p.get('to');
    const g = BUCKET[p.get('group')] || BUCKET.day;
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
    const lichHen = one("SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN trang_thai='dat' THEN 1 ELSE 0 END),0) cho FROM lich_hen WHERE substr(thoi_gian,1,10)=date('now','localtime') AND trang_thai!='huy'");
    return { series, tong: { ...tot, ...cashTot, khach_moi: newCus, gia_von_hang: cogs, buoi_tru_the: usedSessions }, top, chi_theo_muc: chiDm, prepaid, debt, lowStock, negStock, birthdays, lichHen };
  }


  function staffReport(p) {
    const from = p.get('from'), to = p.get('to');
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
  function staffDetail(id, p) {
    const from = p.get('from'), to = p.get('to');
    return q(`SELECT d.thoi_gian, d.ma, c.ten, c.so_luong, x.vai_tro, x.doanh_so, x.tien, x.tip, COALESCE(k.ten,'Khách lẻ') khach
      FROM hoa_hong x JOIN chi_tiet_hoa_don c ON c.id=x.chi_tiet_id JOIN hoa_don d ON d.id=c.hoa_don_id LEFT JOIN khach_hang k ON k.id=d.khach_id
      WHERE x.nhan_vien_id=? AND d.trang_thai='hoan_thanh' AND substr(d.thoi_gian,1,10) BETWEEN ? AND ? ORDER BY d.thoi_gian DESC LIMIT 300`, int(id), from, to);
  }
  function getRules() { return q('SELECT * FROM bang_hoa_hong ORDER BY pham_vi, vai_tro'); }

  // ---------- Phân tích doanh thu và khách hàng, so với kỳ trước ----------
  // p: from, to (kỳ đang xem), pfrom, pto (kỳ trước để so sánh, có thể trống), group (cách gộp biểu đồ)
  const HD = "trang_thai='hoan_thanh' AND substr(thoi_gian,1,10) BETWEEN ? AND ?";
  function revTotals(f, t) {
    const r = one(`SELECT COALESCE(SUM(khach_can_tra),0) dt, COUNT(*) n, COUNT(DISTINCT khach_id) kh, COALESCE(SUM(CASE WHEN khach_id IS NULL THEN 1 END),0) le,
        COALESCE(SUM(tien_mat),0) tm, COALESCE(SUM(chuyen_khoan),0) ck, COALESCE(SUM(the),0) pos, COALESCE(SUM(con_no),0) no
      FROM hoa_don WHERE ${HD}`, f, t);
    r.gv = one(`SELECT COALESCE(SUM(c.so_luong*h.gia_von),0) s FROM chi_tiet_hoa_don c JOIN hoa_don d ON d.id=c.hoa_don_id JOIN hang_hoa h ON h.id=c.hang_hoa_id
      WHERE d.trang_thai='hoan_thanh' AND substr(d.thoi_gian,1,10) BETWEEN ? AND ? AND h.loai='hang_hoa'`, f, t).s;
    r.ln = r.dt - r.gv;
    return r;
  }
  // Khách ghé lần đầu tiên trong kỳ (tính trên toàn bộ lịch sử)
  const FIRST = "SELECT khach_id, MIN(substr(thoi_gian,1,10)) f FROM hoa_don WHERE trang_thai='hoan_thanh' AND khach_id IS NOT NULL GROUP BY khach_id";
  function cusTotals(f, t) {
    const r = one(`SELECT COUNT(DISTINCT khach_id) kh FROM hoa_don WHERE ${HD} AND khach_id IS NOT NULL`, f, t);
    r.moi = one(`SELECT COUNT(*) n FROM (${FIRST}) WHERE f BETWEEN ? AND ?`, f, t).n;
    r.cu = r.kh - r.moi;
    r.dt = one(`SELECT COALESCE(SUM(khach_can_tra),0) s FROM hoa_don WHERE ${HD}`, f, t).s;
    r.dt_moi = one(`SELECT COALESCE(SUM(h.khach_can_tra),0) s FROM hoa_don h JOIN (${FIRST}) x ON x.khach_id=h.khach_id
      WHERE h.trang_thai='hoan_thanh' AND substr(h.thoi_gian,1,10) BETWEEN ? AND ? AND x.f BETWEEN ? AND ?`, f, t, f, t).s;
    // Số ngày trung bình giữa hai lần ghé liên tiếp của cùng một khách (lần ghé nằm trong kỳ)
    r.quay_lai = one(`SELECT AVG(gap) g FROM (SELECT d, julianday(d) - julianday(LAG(d) OVER (PARTITION BY khach_id ORDER BY d)) gap
      FROM (SELECT DISTINCT khach_id, substr(thoi_gian,1,10) d FROM hoa_don WHERE trang_thai='hoan_thanh' AND khach_id IS NOT NULL))
      WHERE gap IS NOT NULL AND d BETWEEN ? AND ?`, f, t).g;
    return r;
  }
  function analytics(p) {
    const from = p.get('from'), to = p.get('to'), pf = p.get('pfrom'), pt = p.get('pto');
    const g = BUCKET[p.get('group')] || BUCKET.day;
    const b = (col) => g.replaceAll('X', col);
    const hasPrev = !!(pf && pt);

    // Doanh thu
    const cur = revTotals(from, to), prev = hasPrev ? revTotals(pf, pt) : null;
    const sales = q(`SELECT ${b('thoi_gian')} k, SUM(khach_can_tra) dt, COUNT(*) n FROM hoa_don WHERE ${HD} GROUP BY k ORDER BY k`, from, to);
    const cogs = q(`SELECT ${b('d.thoi_gian')} k, SUM(c.so_luong*h.gia_von) gv FROM chi_tiet_hoa_don c JOIN hoa_don d ON d.id=c.hoa_don_id JOIN hang_hoa h ON h.id=c.hang_hoa_id
      WHERE d.trang_thai='hoan_thanh' AND substr(d.thoi_gian,1,10) BETWEEN ? AND ? AND h.loai='hang_hoa' GROUP BY k`, from, to);
    const series = sales.map((s) => { const gv = (cogs.find((c) => c.k === s.k) || {}).gv || 0; return { k: s.k, dt: s.dt, n: s.n, gv, ln: s.dt - gv }; });
    const daily = q(`SELECT substr(thoi_gian,1,10) k, SUM(khach_can_tra) dt, COUNT(*) n, COUNT(DISTINCT khach_id) kh FROM hoa_don WHERE ${HD} GROUP BY k ORDER BY k`, from, to);
    const byType = q(`SELECT COALESCE(h.loai,'khac') loai, SUM(c.thanh_tien) tt, SUM(c.so_luong) sl FROM chi_tiet_hoa_don c JOIN hoa_don d ON d.id=c.hoa_don_id
      LEFT JOIN hang_hoa h ON h.id=c.hang_hoa_id WHERE d.trang_thai='hoan_thanh' AND substr(d.thoi_gian,1,10) BETWEEN ? AND ? GROUP BY 1 ORDER BY tt DESC`, from, to);
    const byWeekday = q(`SELECT CAST(strftime('%w', thoi_gian) AS INTEGER) w, SUM(khach_can_tra) dt, COUNT(*) n FROM hoa_don WHERE ${HD} GROUP BY w`, from, to);
    const byHour = q(`SELECT CAST(substr(thoi_gian,12,2) AS INTEGER) h, SUM(khach_can_tra) dt, COUNT(*) n FROM hoa_don WHERE ${HD} AND length(thoi_gian)>=13 GROUP BY h ORDER BY h`, from, to);
    const top = q(`SELECT c.ten, h.loai, SUM(c.so_luong) sl, SUM(c.thanh_tien) tt FROM chi_tiet_hoa_don c JOIN hoa_don d ON d.id=c.hoa_don_id
      LEFT JOIN hang_hoa h ON h.id=c.hang_hoa_id WHERE d.trang_thai='hoan_thanh' AND substr(d.thoi_gian,1,10) BETWEEN ? AND ? AND c.the_id IS NULL AND c.thanh_tien>0
      GROUP BY c.hang_hoa_id ORDER BY tt DESC LIMIT 10`, from, to);

    // Khách hàng
    const ccur = cusTotals(from, to), cprev = hasPrev ? cusTotals(pf, pt) : null;
    if (hasPrev) {
      // Khách có giao dịch kỳ trước nhưng kỳ này chưa quay lại
      const lost = one(`SELECT COUNT(*) n FROM (SELECT DISTINCT khach_id FROM hoa_don WHERE ${HD} AND khach_id IS NOT NULL)
        WHERE khach_id NOT IN (SELECT khach_id FROM hoa_don WHERE ${HD} AND khach_id IS NOT NULL)`, pf, pt, from, to).n;
      ccur.roi_bo = cprev.kh ? lost / cprev.kh : null;
      ccur.roi_bo_n = lost;
    }
    // Gộp theo khách trong từng kỳ: một khách ghé nhiều ngày trong cùng kỳ chỉ đếm một lần
    const cusSeries2 = q(`SELECT k, COUNT(*) kh, SUM(CASE WHEN f BETWEEN ? AND ? AND ${b('f')}=k THEN 1 ELSE 0 END) moi FROM (
        SELECT DISTINCT ${b('h.thoi_gian')} k, h.khach_id, x.f FROM hoa_don h JOIN (${FIRST}) x ON x.khach_id=h.khach_id
        WHERE h.trang_thai='hoan_thanh' AND substr(h.thoi_gian,1,10) BETWEEN ? AND ?) GROUP BY k ORDER BY k`, from, to, from, to);
    const topCus = q(`SELECT k.id, k.ten, k.sdt, COUNT(*) n, SUM(h.khach_can_tra) dt, MAX(h.thoi_gian) cuoi FROM hoa_don h JOIN khach_hang k ON k.id=h.khach_id
      WHERE h.trang_thai='hoan_thanh' AND substr(h.thoi_gian,1,10) BETWEEN ? AND ? GROUP BY k.id ORDER BY dt DESC LIMIT 10`, from, to);
    // Số lần ghé của khách trong kỳ: 1 lần, 2 lần, 3 lần trở lên
    const freq = q(`SELECT CASE WHEN n>=3 THEN 3 ELSE n END lan, COUNT(*) kh FROM (SELECT khach_id, COUNT(DISTINCT substr(thoi_gian,1,10)) n FROM hoa_don
      WHERE ${HD} AND khach_id IS NOT NULL GROUP BY khach_id) GROUP BY lan ORDER BY lan`, from, to);
    const source = q(`SELECT COALESCE(NULLIF(TRIM(k.nguon),''),'Chưa ghi') nguon, COUNT(*) kh FROM (${FIRST}) x JOIN khach_hang k ON k.id=x.khach_id
      WHERE x.f BETWEEN ? AND ? GROUP BY 1 ORDER BY kh DESC LIMIT 8`, from, to);

    return { rev: { cur, prev, series, daily, byType, byWeekday, byHour, top }, cus: { cur: ccur, prev: cprev, series: cusSeries2, top: topCus, freq, source } };
  }

  // ---------- Xuất dữ liệu ra Excel: trả về tên trang, cột và các dòng ----------
  const EXPORTS = {
    'khach-hang': () => ({ name: 'Khách hàng', cols: ['Mã', 'Tên khách', 'Số điện thoại', 'Ngày sinh', 'Giới tính', 'Địa chỉ', 'Nguồn', 'Ghi chú', 'Số lần ghé', 'Tổng chi tiêu', 'Lần ghé cuối', 'Buổi thẻ còn lại', 'Công nợ'],
      rows: q(`SELECT k.ma, k.ten, k.sdt, k.ngay_sinh, k.gioi_tinh, k.dia_chi, k.nguon, k.ghi_chu,
          (SELECT COUNT(*) FROM hoa_don h WHERE h.khach_id=k.id AND h.trang_thai='hoan_thanh') n,
          (SELECT COALESCE(SUM(khach_can_tra),0) FROM hoa_don h WHERE h.khach_id=k.id AND h.trang_thai='hoan_thanh') s,
          (SELECT MAX(thoi_gian) FROM hoa_don h WHERE h.khach_id=k.id AND h.trang_thai='hoan_thanh') c,
          (SELECT COALESCE(SUM(tong_buoi-da_dung-da_hoan),0) FROM the_lieu_trinh t WHERE t.khach_id=k.id AND t.trang_thai='dang_dung') b, k.cong_no
        FROM khach_hang k ORDER BY k.ma`).map(Object.values) }),
    'hoa-don': (f, t) => ({ name: 'Chi tiết hoá đơn', cols: ['Mã hoá đơn', 'Thời gian', 'Khách', 'Số điện thoại', 'Dịch vụ / hàng', 'Số lượng', 'Đơn giá', 'Giảm giá dòng', 'Thành tiền', 'Trừ thẻ', 'Khách cần trả (cả hoá đơn)', 'Tiền mặt', 'Chuyển khoản', 'POS / thẻ', 'Còn nợ', 'Trạng thái'],
      rows: q(`SELECT h.ma, h.thoi_gian, COALESCE(k.ten,'Khách lẻ') AS khach, k.sdt, c.ten AS dv, c.so_luong, c.don_gia, c.giam_gia, c.thanh_tien, CASE WHEN c.the_id IS NOT NULL THEN 'Có' ELSE '' END,
          h.khach_can_tra, h.tien_mat, h.chuyen_khoan, h.the, h.con_no, CASE h.trang_thai WHEN 'da_huy' THEN 'Đã huỷ' ELSE 'Hoàn thành' END
        FROM hoa_don h LEFT JOIN khach_hang k ON k.id=h.khach_id JOIN chi_tiet_hoa_don c ON c.hoa_don_id=h.id
        WHERE substr(h.thoi_gian,1,10) BETWEEN ? AND ? ORDER BY h.thoi_gian, c.id`, f, t).map(Object.values) }),
    'so-quy': (f, t) => ({ name: 'Sổ quỹ', cols: ['Mã phiếu', 'Thời gian', 'Loại', 'Hạng mục', 'Hình thức', 'Số tiền', 'Người nộp / nhận', 'Ghi chú'],
      rows: q(`SELECT ma, thoi_gian, CASE loai WHEN 'thu' THEN 'Thu' ELSE 'Chi' END, danh_muc, phuong_thuc, CASE loai WHEN 'thu' THEN so_tien ELSE -so_tien END, doi_tuong, ghi_chu
        FROM phieu_thu_chi WHERE substr(thoi_gian,1,10) BETWEEN ? AND ? ORDER BY thoi_gian`, f, t).map(Object.values) }),
    'hang-hoa': () => ({ name: 'Dịch vụ & hàng hoá', cols: ['Mã', 'Tên', 'Loại', 'Nhóm', 'Giá bán', 'Giá vốn', 'Tồn kho', 'Đang kinh doanh'],
      rows: q(`SELECT h.ma, h.ten, h.loai, n.ten AS nhom, h.gia_ban, h.gia_von, CASE WHEN h.loai='hang_hoa' THEN h.ton END, CASE WHEN h.dang_kd=1 THEN 'Có' ELSE 'Ngừng' END
        FROM hang_hoa h LEFT JOIN nhom_hang n ON n.id=h.nhom_id ORDER BY h.loai, h.ten`).map((r) => { const v = Object.values(r); v[2] = ({ dich_vu: 'Dịch vụ', hang_hoa: 'Mỹ phẩm / hàng hoá', goi: 'Gói liệu trình', the_tk: 'Thẻ tài khoản' })[v[2]] || v[2]; return v; }) }),
    'the': () => ({ name: 'Thẻ liệu trình', cols: ['Mã thẻ', 'Khách', 'Số điện thoại', 'Tên thẻ', 'Ngày bán', 'Tổng buổi', 'Đã dùng', 'Đã hoàn', 'Còn lại', 'Giá trị còn lại', 'Trạng thái'],
      rows: q(`SELECT t.ma, k.ten AS khach, k.sdt, t.ten AS the, t.ngay_ban, t.tong_buoi, t.da_dung, t.da_hoan, t.tong_buoi-t.da_dung-t.da_hoan, t.gia_tri_con_lai,
          CASE t.trang_thai WHEN 'dang_dung' THEN 'Đang dùng' WHEN 'het' THEN 'Hết buổi' WHEN 'da_hoan' THEN 'Đã hoàn' WHEN 'da_huy' THEN 'Đã huỷ' ELSE t.trang_thai END
        FROM the_lieu_trinh t JOIN khach_hang k ON k.id=t.khach_id ORDER BY t.trang_thai!='dang_dung', t.ngay_ban DESC`).map(Object.values) }),
    'hoa-hong': (f, t) => ({ name: 'Hoa hồng nhân viên', cols: ['Nhân viên', 'Thời gian', 'Mã hoá đơn', 'Khách', 'Dịch vụ / hàng', 'Vai trò', 'Doanh số', 'Hoa hồng', 'Tip'],
      rows: q(`SELECT n.ten AS nv, d.thoi_gian, d.ma, COALESCE(k.ten,'Khách lẻ') AS khach, c.ten AS dv, CASE x.vai_tro WHEN 'lam' THEN 'Làm' ELSE 'Tư vấn' END, x.doanh_so, x.tien, x.tip
        FROM hoa_hong x JOIN nhan_vien n ON n.id=x.nhan_vien_id JOIN chi_tiet_hoa_don c ON c.id=x.chi_tiet_id JOIN hoa_don d ON d.id=c.hoa_don_id LEFT JOIN khach_hang k ON k.id=d.khach_id
        WHERE d.trang_thai='hoan_thanh' AND substr(d.thoi_gian,1,10) BETWEEN ? AND ? ORDER BY n.ten, d.thoi_gian`, f, t).map(Object.values) }),
  };
  function exportRows(p) {
    const fn = EXPORTS[p.get('kind')];
    if (!fn) throw notFound('Không có loại dữ liệu này');
    return fn(p.get('from') || '0000-00-00', p.get('to') || '9999-12-31');
  }

  // ---------- Lịch hẹn ----------
  const APPT = `SELECT l.*, k.ten AS khach_ten, k.sdt AS khach_sdt, k.ma AS khach_ma, n.ten AS nhan_vien_ten, h.ma AS hoa_don_ma
    FROM lich_hen l LEFT JOIN khach_hang k ON k.id=l.khach_id LEFT JOIN nhan_vien n ON n.id=l.nhan_vien_id LEFT JOIN hoa_don h ON h.id=l.hoa_don_id`;
  function apptRow(r) { if (r) { try { r.dich_vu_ids = JSON.parse(r.dich_vu_ids || '[]'); } catch { r.dich_vu_ids = []; } } return r; }
  function listAppointments(p) {
    const from = p.get('from') || '0000-00-00', to = p.get('to') || '9999-12-31';
    return q(`${APPT} WHERE substr(l.thoi_gian,1,10) BETWEEN ? AND ? ORDER BY l.thoi_gian`, from, to).map(apptRow);
  }
  function getAppointment(id) {
    const r = one(`${APPT} WHERE l.id=?`, Number(id));
    if (!r) throw notFound('Không tìm thấy lịch hẹn');
    return apptRow(r);
  }

  return { bootstrap, listItems, listCustomers, getCustomer, getInvoice, listInvoices, cashbook, report, staffReport, staffDetail, getRules, analytics, exportRows, listAppointments, getAppointment };
});
