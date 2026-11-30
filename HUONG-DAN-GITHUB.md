# Đưa website và bản cài lên GitHub (miễn phí)

GitHub cho miễn phí ba thứ:
- chỗ chứa mã nguồn của app,
- máy chủ tự đóng gói bản cài Windows (.exe) và macOS (.dmg),
- website ở địa chỉ `https://TÊN-TÀI-KHOẢN.github.io/quan-ly-spa/`.

Làm một lần, khoảng 15–20 phút. Không cần biết lập trình.

## Bước 1. Tạo tài khoản GitHub

1. Vào https://github.com/signup, đăng ký bằng Gmail của spa (kimyeonspa1010@gmail.com).
2. Chọn tên tài khoản (username). Tên này sẽ nằm trong địa chỉ website, ví dụ chọn `kimyeonspa` thì website là `https://kimyeonspa.github.io/quan-ly-spa/`.
3. Chọn gói **Free**.

## Bước 2. Tạo kho chứa (repository)

1. Bấm dấu **+** ở góc trên bên phải → **New repository**.
2. **Repository name**: `quan-ly-spa`.
3. Chọn **Public**. Website miễn phí chỉ chạy với kho Public. Mã nguồn sẽ công khai, nhưng **không có dữ liệu khách** (thư mục `data` không bao giờ được tải lên) và không có mật khẩu nào.
4. Bấm **Create repository**.

## Bước 3. Tải toàn bộ file lên

1. Trong kho vừa tạo, bấm dòng chữ **uploading an existing file**.
2. Mở thư mục `spa-app` trên máy. Chọn **tất cả** file và thư mục bên trong (Ctrl+A), trừ thư mục `data` nếu có, rồi kéo thả vào trang GitHub.
   Nhớ kéo cả hai thư mục `.github` và `.vscode`. Thư mục `.github` chứa lệnh đóng gói, bắt buộc phải có.
3. Chờ tải xong, kéo xuống bấm **Commit changes**.

> Nếu không thấy thư mục `.github` trong cửa sổ Windows: vào tab **Xem (View)** của cửa sổ thư mục, tích **Mục bị ẩn (Hidden items)**.

**Kiểm tra**: sau khi Commit, trang chính của kho phải có thư mục `.github`. Đôi khi trình duyệt bỏ sót thư mục bắt đầu bằng dấu chấm. Nếu thiếu, tạo tay 2 file:
1. Bấm **Add file → Create new file**.
2. Ô tên file gõ đúng `.github/workflows/release.yml` (gõ dấu `/` thì GitHub tự tạo thư mục).
3. Mở file `.github/workflows/release.yml` trên máy bằng Notepad, chép toàn bộ nội dung, dán vào ô lớn, bấm **Commit changes**.
4. Làm lại như vậy với `.github/workflows/pages.yml`.

## Bước 4. Bật website

1. Trong kho, vào **Settings** → menu trái **Pages**.
2. Ở **Build and deployment → Source**, chọn **GitHub Actions**.
3. Vào tab **Actions** → chọn **Website** → **Run workflow** → **Run workflow**.
4. Chờ khoảng 1 phút, khi có dấu tích xanh là website đã chạy ở `https://TÊN-TÀI-KHOẢN.github.io/quan-ly-spa/`.

## Bước 5. Tạo bản cài Windows và macOS

1. Tab **Actions** → chọn **Phat hanh ban cai** → **Run workflow**.
2. Ô số phiên bản để `0.2.0` (các lần sau tăng lên: 0.2.1, 0.3.0…), bấm **Run workflow**.
3. Chờ khoảng 5–10 phút. Khi có dấu tích xanh, ba file cài đặt nằm ở mục **Releases** (cột phải trang chính của kho). Các nút "Tải về" trên website tự trỏ tới bản mới nhất.

Lần sau sửa app: tải file mới lên kho (giống bước 3), rồi chạy lại bước 5 với số phiên bản mới.

## Bước 6 (tuỳ chọn). Điền vào trang Branding của Google

Trong Google Cloud → Google Auth Platform → Branding, có thể điền:
- Application home page: `https://TÊN-TÀI-KHOẢN.github.io/quan-ly-spa/`
- Application privacy policy link: `https://TÊN-TÀI-KHOẢN.github.io/quan-ly-spa/privacy.html`
- Application terms of service link: `https://TÊN-TÀI-KHOẢN.github.io/quan-ly-spa/terms.html`

Không bắt buộc. Nếu điền, Google có thể yêu cầu xác minh tên miền. Để trống thì app vẫn đăng nhập Google bình thường.

## Chuyển dữ liệu đang dùng sang bản cài mới

Bản cài lưu dữ liệu ở chỗ riêng, để cài lại hay cập nhật app không bị mất:
- Windows: `%APPDATA%\QuanLySpa\data` (dán dòng này vào thanh địa chỉ của cửa sổ thư mục)
- macOS: `~/Library/Application Support/QuanLySpa/data`

Có hai cách mang dữ liệu đang có trong thư mục `spa-app\data` sang:
1. **Qua Google Drive** (dễ nhất): ở app cũ bấm **Đồng bộ ngay**, tắt app cũ. Mở app mới, kết nối cùng Gmail rồi **Khôi phục** bản mới nhất.
2. **Chép file**: tắt cả hai app, chép `spa-app\data\spa.db` vào thư mục dữ liệu ở trên (ghi đè), rồi mở app mới.
