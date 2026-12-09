// Cơ sở dữ liệu SQLite (có sẵn trong Node.js, không cần cài thêm)
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.SPA_DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'spa.db');
const RESTORE_FILE = path.join(DATA_DIR, 'khoi-phuc.db');

// Khôi phục từ Google Drive: file tải về được thay vào trước khi mở cơ sở dữ liệu
if (fs.existsSync(RESTORE_FILE)) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  if (fs.existsSync(DB_FILE)) fs.renameSync(DB_FILE, path.join(DATA_DIR, `spa-truoc-khoi-phuc-${stamp}.db`));
  for (const ext of ['-wal', '-shm']) if (fs.existsSync(DB_FILE + ext)) fs.unlinkSync(DB_FILE + ext);
  fs.renameSync(RESTORE_FILE, DB_FILE);
  console.log('Đã khôi phục dữ liệu từ bản tải về Google Drive. Dữ liệu cũ được giữ lại trong thư mục data.');
}

const db = new DatabaseSync(DB_FILE);
// Hàm kd(): bỏ dấu tiếng Việt, để tìm "cat toc" ra "Cắt tóc", "nguyen" ra "Nguyễn"
try { db.function('kd', { deterministic: true }, (s) => (s == null ? null : String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase())); } catch { /* bản Node cũ: tìm có dấu như trước */ }
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS cai_dat (khoa TEXT PRIMARY KEY, gia_tri TEXT);

CREATE TABLE IF NOT EXISTS nhom_hang (id INTEGER PRIMARY KEY, ten TEXT UNIQUE NOT NULL);

CREATE TABLE IF NOT EXISTS hang_hoa (
  id INTEGER PRIMARY KEY, ma TEXT UNIQUE NOT NULL, ten TEXT NOT NULL,
  loai TEXT NOT NULL DEFAULT 'dich_vu',          -- dich_vu | hang_hoa | goi | the_tk
  nhom_id INTEGER REFERENCES nhom_hang(id),
  gia_ban INTEGER NOT NULL DEFAULT 0, gia_von INTEGER NOT NULL DEFAULT 0,
  ton INTEGER NOT NULL DEFAULT 0, thoi_luong INTEGER DEFAULT 0,
  menh_gia INTEGER DEFAULT 0, dang_kd INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS goi_thanh_phan (
  goi_id INTEGER NOT NULL REFERENCES hang_hoa(id) ON DELETE CASCADE,
  dich_vu_id INTEGER NOT NULL REFERENCES hang_hoa(id),
  so_buoi INTEGER NOT NULL, PRIMARY KEY (goi_id, dich_vu_id)
);

CREATE TABLE IF NOT EXISTS khach_hang (
  id INTEGER PRIMARY KEY, ma TEXT UNIQUE NOT NULL, ten TEXT NOT NULL, sdt TEXT,
  ngay_sinh TEXT, gioi_tinh TEXT, dia_chi TEXT, nguon TEXT,
  loai_da TEXT, van_de_da TEXT, di_ung TEXT, ghi_chu TEXT,
  cong_no INTEGER NOT NULL DEFAULT 0, ngay_tao TEXT
);
CREATE INDEX IF NOT EXISTS idx_kh_sdt ON khach_hang(sdt);

CREATE TABLE IF NOT EXISTS nhan_vien (
  id INTEGER PRIMARY KEY, ten TEXT UNIQUE NOT NULL,
  vai_tro TEXT NOT NULL DEFAULT 'ktv',             -- chu | thu_ngan | ktv
  ma_pin TEXT, dang_lam INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS hoa_don (
  id INTEGER PRIMARY KEY, ma TEXT UNIQUE NOT NULL, thoi_gian TEXT NOT NULL,
  khach_id INTEGER REFERENCES khach_hang(id), thu_ngan_id INTEGER REFERENCES nhan_vien(id),
  tong_tien_hang INTEGER NOT NULL DEFAULT 0, giam_gia INTEGER NOT NULL DEFAULT 0,
  khach_can_tra INTEGER NOT NULL DEFAULT 0, khach_da_tra INTEGER NOT NULL DEFAULT 0,
  con_no INTEGER NOT NULL DEFAULT 0,
  tien_mat INTEGER NOT NULL DEFAULT 0, chuyen_khoan INTEGER NOT NULL DEFAULT 0, the INTEGER NOT NULL DEFAULT 0,
  trang_thai TEXT NOT NULL DEFAULT 'hoan_thanh',   -- hoan_thanh | da_huy
  ghi_chu TEXT, nguon TEXT DEFAULT 'app'
);
CREATE INDEX IF NOT EXISTS idx_hd_tg ON hoa_don(thoi_gian);
CREATE INDEX IF NOT EXISTS idx_hd_kh ON hoa_don(khach_id);

CREATE TABLE IF NOT EXISTS the_lieu_trinh (
  id INTEGER PRIMARY KEY, ma TEXT UNIQUE NOT NULL,
  khach_id INTEGER NOT NULL REFERENCES khach_hang(id),
  goi_id INTEGER REFERENCES hang_hoa(id), dich_vu_id INTEGER REFERENCES hang_hoa(id),
  ten TEXT, tong_buoi INTEGER NOT NULL, da_dung INTEGER NOT NULL DEFAULT 0, da_hoan INTEGER NOT NULL DEFAULT 0,
  gia_ban INTEGER NOT NULL DEFAULT 0, gia_tri_con_lai INTEGER NOT NULL DEFAULT 0,
  trang_thai TEXT NOT NULL DEFAULT 'dang_dung',    -- dang_dung | het | da_hoan | da_huy
  ngay_ban TEXT, hoa_don_id INTEGER REFERENCES hoa_don(id), lan_dung_cuoi TEXT
);
CREATE INDEX IF NOT EXISTS idx_the_kh ON the_lieu_trinh(khach_id);

CREATE TABLE IF NOT EXISTS chi_tiet_hoa_don (
  id INTEGER PRIMARY KEY, hoa_don_id INTEGER NOT NULL REFERENCES hoa_don(id) ON DELETE CASCADE,
  hang_hoa_id INTEGER REFERENCES hang_hoa(id), ten TEXT NOT NULL,
  so_luong INTEGER NOT NULL DEFAULT 1, don_gia INTEGER NOT NULL DEFAULT 0,
  giam_gia INTEGER NOT NULL DEFAULT 0, thanh_tien INTEGER NOT NULL DEFAULT 0,
  the_id INTEGER REFERENCES the_lieu_trinh(id)      -- dòng trừ buổi vào thẻ
);
CREATE INDEX IF NOT EXISTS idx_ct_hd ON chi_tiet_hoa_don(hoa_don_id);

CREATE TABLE IF NOT EXISTS hoa_hong (
  id INTEGER PRIMARY KEY, chi_tiet_id INTEGER NOT NULL REFERENCES chi_tiet_hoa_don(id) ON DELETE CASCADE,
  nhan_vien_id INTEGER NOT NULL REFERENCES nhan_vien(id),
  vai_tro TEXT NOT NULL,                            -- lam | tu_van
  doanh_so INTEGER NOT NULL DEFAULT 0, tien INTEGER NOT NULL DEFAULT 0, tip INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_hh_ct ON hoa_hong(chi_tiet_id);

CREATE TABLE IF NOT EXISTS bang_hoa_hong (
  id INTEGER PRIMARY KEY,
  pham_vi TEXT NOT NULL,       -- 'hang:<id>' | 'nhom:<id>' | 'loai:dich_vu|hang_hoa|goi|tru_the'
  vai_tro TEXT NOT NULL,       -- lam | tu_van
  kieu TEXT NOT NULL,          -- phan_tram | tien
  gia_tri REAL NOT NULL, UNIQUE (pham_vi, vai_tro)
);

CREATE TABLE IF NOT EXISTS phieu_thu_chi (
  id INTEGER PRIMARY KEY, ma TEXT UNIQUE NOT NULL, thoi_gian TEXT NOT NULL,
  loai TEXT NOT NULL,          -- thu | chi
  danh_muc TEXT NOT NULL, phuong_thuc TEXT NOT NULL DEFAULT 'Tiền mặt',
  so_tien INTEGER NOT NULL,    -- luôn dương
  doi_tuong TEXT, khach_id INTEGER REFERENCES khach_hang(id), hoa_don_id INTEGER REFERENCES hoa_don(id),
  ghi_chu TEXT, nguoi_tao TEXT
);
CREATE INDEX IF NOT EXISTS idx_ptc_tg ON phieu_thu_chi(thoi_gian);

-- Phiếu chờ gửi từ bản web (điện thoại) qua Google Drive
CREATE TABLE IF NOT EXISTS hang_cho_da_xu_ly (
  op_id TEXT PRIMARY KEY, thoi_gian TEXT NOT NULL, nguoi_gui TEXT, mo_ta TEXT, ket_qua TEXT, loi TEXT
);
CREATE TABLE IF NOT EXISTS hang_cho_ma_tam (tam TEXT PRIMARY KEY, that INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS hoan_huy_the (
  id INTEGER PRIMARY KEY, the_id INTEGER NOT NULL REFERENCES the_lieu_trinh(id),
  kieu TEXT NOT NULL, so_buoi INTEGER NOT NULL, so_tien INTEGER NOT NULL DEFAULT 0,
  ly_do TEXT NOT NULL, nguoi_duyet TEXT, thoi_gian TEXT NOT NULL, phieu_id INTEGER REFERENCES phieu_thu_chi(id)
);
`);

// Tài khoản chủ spa mặc định cho lần chạy đầu tiên
if (!db.prepare("SELECT 1 FROM nhan_vien WHERE vai_tro='chu' AND ma_pin IS NOT NULL").get()) {
  db.prepare("INSERT INTO nhan_vien (ten, vai_tro, ma_pin) VALUES ('Chủ spa','chu','1234') ON CONFLICT(ten) DO UPDATE SET vai_tro='chu', ma_pin='1234'").run();
}

function now() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

function getSetting(k, def = '') {
  const r = db.prepare('SELECT gia_tri FROM cai_dat WHERE khoa=?').get(k);
  return r ? r.gia_tri : def;
}
function setSetting(k, v) {
  db.prepare('INSERT INTO cai_dat (khoa, gia_tri) VALUES (?,?) ON CONFLICT(khoa) DO UPDATE SET gia_tri=excluded.gia_tri').run(k, String(v ?? ''));
}

// Sinh mã tiếp theo, ví dụ HD002001
function nextCode(table, prefix) {
  const rows = db.prepare(`SELECT ma FROM ${table} WHERE ma LIKE ?`).all(prefix + '%');
  let max = 0;
  for (const r of rows) { const n = Number(r.ma.slice(prefix.length)); if (Number.isFinite(n) && n > max) max = n; }
  return prefix + String(max + 1).padStart(6, '0');
}

module.exports = { db, DB_FILE, DATA_DIR, RESTORE_FILE, now, tx, getSetting, setSetting, nextCode };
