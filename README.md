# App quản lý Spa – bản 0.2

> **Bản cài Windows / macOS và website**: xem `HUONG-DAN-GITHUB.md` để đưa lên GitHub (miễn phí). Bản cài kèm sẵn Node.js, người dùng không cần cài thêm gì; dữ liệu nằm ở `%APPDATA%\QuanLySpa` (Windows) hoặc `~/Library/Application Support/QuanLySpa` (macOS).

Web app quản lý spa chăm sóc da, chạy trên máy tính tại quầy. Máy thứ hai trong spa dùng chung dữ liệu qua wifi, chỉ cần mở trình duyệt.
Không cần Internet, không mất phí máy chủ. App không cần cài thêm thư viện nào, chỉ cần Node.js.

## 1. Chạy trực tiếp từ thư mục mã nguồn (không dùng bản cài)

1. Tải **Node.js** bản **LTS** tại https://nodejs.org và cài như phần mềm bình thường (bấm Next đến hết).
2. Giải nén thư mục `spa-app` vào một chỗ cố định, ví dụ `D:\spa-app`.
3. Bấm đúp file **`KHOI-DONG.bat`**. Một cửa sổ đen hiện lên, sau đó trình duyệt tự mở app.
   - Lần đầu, Windows có thể hỏi về tường lửa (Firewall): chọn **Allow / Cho phép**, để máy thứ hai kết nối được.
4. Đăng nhập bằng mã PIN **1234** (tài khoản Chủ spa). Sau đó vào **Nhân viên & hoa hồng → Danh sách nhân viên** để đổi PIN.

Giữ cửa sổ đen mở trong lúc dùng. Đóng cửa sổ đen là tắt app.

## 2. Dùng trên máy thứ hai

Cửa sổ đen ở máy chính sẽ hiện một dòng dạng `Từ máy khác (wifi): http://192.168.1.20:3000`.
Trên máy thứ hai (cùng wifi), mở Chrome hoặc Edge, gõ đúng địa chỉ đó, rồi lưu thành dấu trang.

## 3. Chuyển dữ liệu từ KiotViet

Vào **Thiết lập → Nhập dữ liệu từ KiotViet**, chọn cùng lúc các file Excel xuất từ KiotViet:
Danh sách sản phẩm, Bảng giá, Danh sách khách hàng, Chi tiết hoá đơn, Danh sách thẻ dịch vụ, Sổ quỹ.
App tự nhận ra loại file và nhập theo đúng thứ tự. Nhập lại nhiều lần cũng không bị trùng.

Kết quả thử với dữ liệu ngày 28/11/2026: 1.055 khách, 124 hàng hoá, 1.847 hoá đơn (tổng 886.789.099đ),
67 thẻ liệu trình (30 thẻ còn 138 buổi), 1.738 phiếu thu chi. Số liệu khớp với KiotViet.

Sau khi nhập: vào **Dịch vụ & hàng hoá → Mỹ phẩm → Kiểm kho / nhập giá vốn** để điền giá vốn và số tồn thực tế.

## 4. Các chức năng

| Màn hình | Làm được gì |
| --- | --- |
| Bán hàng | Nhiều hoá đơn cùng lúc, tìm khách theo tên / SĐT, trừ buổi vào thẻ liệu trình, chọn KTV và người tư vấn cho từng dòng, giảm giá, tip, trả bằng tiền mặt / chuyển khoản (có mã QR) / thẻ, ghi nợ, in bill K80. Phím tắt: F3 tìm dịch vụ, F4 tìm khách, F9 thanh toán |
| Hoá đơn | Xem, in lại; chủ spa được huỷ hoá đơn (tự trả lại kho, trả lại buổi, tạo phiếu chi hoàn tiền) |
| Khách hàng | Hồ sơ, hồ sơ da, dị ứng, thẻ liệu trình (đã dùng / còn lại), lịch sử, công nợ và thu nợ, **hoàn thẻ** (tự tạo phiếu chi) và **huỷ thẻ** (chỉ chủ spa, bắt buộc ghi lý do) |
| Dịch vụ & hàng hoá | Dịch vụ, gói liệu trình (khai báo dịch vụ và số buổi trong gói), mỹ phẩm, kiểm kho, giá vốn |
| Sổ quỹ | Phiếu thu, phiếu chi theo loại, tồn quỹ theo tiền mặt / ngân hàng |
| Tổng quan & báo cáo | Doanh thu, thu – chi, lãi gộp, khách mới theo hôm nay / hôm qua, tuần / tháng / quý / năm này hoặc trước, tất cả thời gian, tuỳ chọn; dịch vụ bán chạy; tiền khách trả trước chưa dùng; công nợ |
| Lịch hẹn | Lịch kiểu Google Calendar theo ngày (mỗi người làm một cột), tuần, tháng, danh sách; danh sách khách đặt hôm nay và 7 ngày tới; đặt lịch tự tạo khách mới; bấm “Khách đến · Lập hoá đơn” để mở sẵn hoá đơn |
| Phân tích doanh thu | Doanh thu thuần, giá vốn, số hoá đơn, lợi nhuận gộp so với kỳ trước; theo hình thức thanh toán, loại, thứ trong tuần, giờ trong ngày |
| Phân tích khách hàng | Khách giao dịch, khách mới / quay lại, tỷ lệ rời bỏ, thời gian quay lại trung bình, giá trị trung bình mỗi khách, khách chi tiêu nhiều nhất |
| Xuất dữ liệu | Thiết lập → Xuất ra Excel: hoá đơn, sổ quỹ, hoa hồng (theo kỳ), khách hàng, thẻ liệu trình, hàng hoá |
| Nhân viên & hoa hồng | Mức hoa hồng do chủ spa tự đặt (% hoặc số tiền, cho người làm / người tư vấn, theo loại / nhóm / từng dịch vụ); báo cáo doanh số, hoa hồng, tip từng người |
| Thiết lập | Thông tin in bill, tài khoản ngân hàng cho mã QR, sao lưu, nhập dữ liệu KiotViet |

Quyền: **Chủ spa** dùng được mọi thứ. **Thu ngân** chỉ bán hàng, xem hoá đơn, khách hàng, hàng hoá, sổ quỹ. **Kỹ thuật viên** không đăng nhập.

## 5. Dữ liệu, sao lưu và đồng bộ Google Drive

- Toàn bộ dữ liệu nằm trong một file: `data/spa.db`.
- App tự sao lưu mỗi ngày vào `data/sao-luu` và giữ 30 bản gần nhất.
- **Đồng bộ Google Drive (đăng nhập Gmail)**: vào **Thiết lập → Đồng bộ Google Drive**, làm theo 5 bước hướng dẫn ngay trên màn hình
  (tạo "Client ID" loại *Desktop app* trong Google Cloud Console, bật Google Drive API, rồi bấm **Đăng nhập Google** trên máy chính).
  Sau đó app tự đẩy dữ liệu lên thư mục **Quan ly Spa** trong Google Drive mỗi 15 phút khi có thay đổi, giữ 30 bản theo ngày.
  App chỉ có quyền với các file do chính nó tạo, không đọc được file khác trong Drive.
- **Đổi máy / máy hỏng**: cài app trên máy mới, nhập cùng Client ID và secret, đăng nhập cùng Gmail,
  bấm **Các bản trên Google Drive / khôi phục**, chọn bản cần lấy. App tự khởi động lại với dữ liệu đó
  (dữ liệu cũ trên máy vẫn được giữ một bản `spa-truoc-khoi-phuc-….db` trong thư mục `data`).
  Việc tự khởi động lại chỉ hoạt động khi chạy bằng `KHOI-DONG.bat`; nếu chạy bằng VS Code thì tắt và chạy lại.
- Khôi phục thủ công từ bản trên máy: tắt app, chép bản sao lưu đè lên `data/spa.db`, rồi mở lại app.

## 6. Dùng từ xa trên điện thoại (bản web)

Mở `https://kimyeonspa1010.github.io/quanlyspa/app/`, đăng nhập Gmail của spa (nhớ tích ô Google Drive).
- Bản web tải dữ liệu máy quầy đã đồng bộ lên Google Drive, chạy ngay trong trình duyệt.
- Bán hàng, nhập nhanh, thêm / sửa khách, thu nợ, hoàn / huỷ thẻ, huỷ hoá đơn, phiếu thu chi, sửa hàng hoá, nhân viên, mức hoa hồng: làm được như ở quầy.
- Mỗi thao tác được gửi thành "phiếu chờ" lên Google Drive. Máy quầy kiểm tra mỗi phút, chạy phiếu bằng chính chức năng ở quầy và cấp mã hoá đơn chính thức, rồi đồng bộ lại. Hai bên không ghi đè nhau.
- Thao tác bị máy quầy từ chối (ví dụ thẻ đã hết buổi) hiện ở thanh trên cùng của bản web, kèm lý do.
- Máy quầy phải bật app (bản 0.3.0 trở lên) và kết nối Google Drive thì phiếu mới được nhận.
- Không làm được từ xa: nhập dữ liệu KiotViet, thiết lập, sao lưu, đổi mã PIN.

## 7. Mở và sửa bằng Visual Studio Code

Mở VS Code → **File → Open Folder** → chọn thư mục `spa-app`. Bấm **F5** để chạy app ngay trong VS Code (cấu hình có sẵn trong `.vscode/launch.json`).

```
spa-app/
├─ KHOI-DONG.bat            Bấm đúp để chạy app trên Windows (không cần bản cài)
├─ HUONG-DAN-GITHUB.md      Đưa website + bản cài lên GitHub
├─ site/                    Website giới thiệu, chính sách bảo mật, điều khoản
├─ build/                   Biểu tượng, kịch bản đóng gói Windows (Inno Setup) và macOS
├─ .github/workflows/       GitHub tự đóng gói bản cài và đưa website lên mạng
├─ server/
│  ├─ index.js              Máy chủ web (cổng 3000)
│  ├─ db.js                 Cơ sở dữ liệu SQLite: các bảng
│  ├─ api.js                Các chức năng: bán hàng, thẻ, hoa hồng, báo cáo…
│  ├─ google.js             Đăng nhập Gmail, đồng bộ / khôi phục Google Drive, đọc phiếu chờ
│  ├─ queue.js              Chạy phiếu chờ gửi từ bản web
│  ├─ queries.js            Truy vấn đọc (dùng chung với bản web)
│  ├─ actions.js            Thao tác ghi: bán hàng, thẻ, sổ quỹ… (dùng chung với bản web)
│  ├─ import-kiotviet.js    Nhập file Excel từ KiotViet
│  └─ xlsx.js               Bộ đọc file Excel
├─ public/                  Giao diện (HTML, CSS, JavaScript)
│  ├─ app.css               Màu sắc, kiểu chữ
│  ├─ app.js                Menu, đăng nhập, hàm dùng chung
│  └─ views/                Từng màn hình
└─ data/                    Dữ liệu thật (tự tạo khi chạy, không chia sẻ)
```

Đổi màu chính: sửa `--primary` ở đầu file `public/app.css`.

## 8. Chưa làm trong bản này

Hoá đơn điện tử, lịch hẹn, khuyến mãi tặng buổi, nhắc khách quay lại, điểm tích luỹ, voucher.
