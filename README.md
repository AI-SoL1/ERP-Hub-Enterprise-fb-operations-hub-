# ERP Hub Enterprise (fb-operations-hub)
> **Hệ thống Quản lý và Điều phối Vận hành F&B Đa Chi Nhánh Tự Động qua AI & Discord**

Hệ thống giải quyết bài toán cốt lõi của ngành F&B đa chi nhánh: Giúp nhân viên vận hành tại các cơ sở báo cáo số liệu kho (Nhập, Xuất, Hủy, Đặt hàng, Kiểm kê) chỉ bằng cách nhắn tin văn bản không cấu trúc trên Discord. Trợ lý AI sẽ tự động phân tích hành vi, làm sạch dữ liệu, chuẩn hóa danh mục và đồng bộ thời gian thực về hệ thống Sổ cái Master (Google Sheets) của tổng công ty.

---

## 🚀 Các Tính Năng Cốt Lõi (Core Features)

### 1. Phân Tích Ngôn Ngữ Tự Nhiên Bằng AI (AI-Powered Parsing)
* Sử dụng mô hình ngôn ngữ lớn **Llama 3.3 (70B Versatile)** qua hạ tầng Groq Cloud siêu tốc để bóc tách tin nhắn chat tự do của nhân viên thành cấu trúc JSON chuẩn xác.
* **Cơ chế chống bẫy số âm:** Tự động nhận diện và gọt sạch các ký tự gạch đầu dòng (`-`), dấu chấm tròn (`•`), dấu cộng (`+`) do nhân viên gõ theo thói quen liệt kê, đảm bảo số lượng nhập lên hệ thống luôn luôn là số dương chuẩn xác.

### 2. Định Tuyến Đa Chi Nhánh Linh Hoạt (Multi-store Routing via cfg)
* Hệ thống đọc file cấu hình động `stores.cfg` để tự động ánh xạ (mapping) từng Kênh Chat của Discord với Cơ sở dữ liệu và Web App URL riêng biệt của chi nhánh đó. Dễ dàng mở rộng lên hàng trăm cơ sở mà không cần sửa code.

### 3. Chuẩn Hóa Danh Mục & Khớp Mờ (Fuzzy Matching Engine)
* Tự động so khớp tên sản phẩm nhân viên gõ với danh mục chuẩn trên hệ thống (Mã `NVL_`, `BTP_`, `ITEM-`).
* Phát hiện lệch đơn vị tính (DVT) và đưa ra cảnh báo trực quan bằng Emoji/Màu sắc ngay trên Discord nếu nhân viên báo sai đơn vị gốc của kế toán.

### 4. Hệ Thống Tự Học Nâng Cao (Real-time Machine Learning via Commands)
* **Dạy từ điển viết tắt (`!day`):** Cho phép Admin/Quản lý dạy Bot học các từ viết tắt của nhân viên (Ví dụ: `sd`, `sua dac` ➔ `Sữa đặc`) ngay trên kênh chat mà không cần khởi động lại Server.
* **Dạy bộ quy đổi đơn vị tính (`!quydoi`):** Thiết lập hệ số nhân tự động khi nhân viên nhập hàng theo Thùng/Két/Lốc về đơn vị tính chuẩn (g, ml, hộp) trên Google Sheet.

### 5. Cơ Chế Dự Phòng Cứu Cánh (Failover & High Availability)
* **Xoay vòng API Keys (Key Rotation):** Tự động luân chuyển giữa danh sách nhiều API Keys khi gặp lỗi cạn hạn ngạch (Rate Limit 429).
* **Hạ tầng Regex dự phòng (Regex Engine Fallback):** Nếu toàn bộ hệ thống AI gặp sự cố, Bot tự động kích hoạt bộ lọc Regex cấp tốc để xử lý thô tin nhắn, đồng thời bắn DM (Direct Message) khẩn cấp cảnh báo cho Admin IT.

---

## 🛠️ Cấu Trúc Thư Mục Dự Án

```text
fb-operations-hub/
├── src/
│   ├── bot.js                  # Điểm khởi chạy hệ thống, tiếp nhận và điều phối sự kiện
│   └── services/
│       ├── aiParser.js          # Khối xử lý AI (Groq SDK, prompt tối cao, bộ lọc âm, failover regex)
│       ├── fuzzyMatcher.js      # Khối khớp mờ danh mục, lưu cache RAM, xử lý từ điển và quy đổi
│       └── googleWorkspace.js   # Khối kết nối và đẩy dữ liệu qua Google Sheet Web App
├── stores.cfg                  # File cấu hình định tuyến luồng dữ liệu của các chi nhánh
├── tudien.json                 # Cơ sở dữ liệu từ điển viết tắt được cập nhật động
└── .env                        # File lưu trữ các biến môi trường và cấu hình bảo mật
