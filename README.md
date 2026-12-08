# CineVite - Hệ Thống Đặt Vé Xem Phim Trực Tuyến

> Đồ án tốt nghiệp hệ thống website bán vé xem phim trực tuyến CineVite  
> Sinh viên thực hiện: **Chu Thiên Sơn** - MSSV: **523100111**

---

## 🛠️ Kiến Trúc & Công Nghệ
- **Frontend:** React 19, Vite 8, React Router v7, JSX, CSS Variables (`src/index.css`)
- **Backend:** Node.js, Express, `bcryptjs`, `jsonwebtoken` (`httpOnly` cookie), `helmet`, `express-rate-limit`, `joi`, `nodemailer`
- **Cơ sở dữ liệu:** MySQL 8.0 (`server/src/db/schema.sql`, hỗ trợ `DB_DRIVER=memory` khi chạy kiểm thử nhanh không cần daemon MySQL)
- **Bảo mật & Nghiệp vụ:**
  - Xác thực `bcrypt` + JWT trong cookie `httpOnly`, phân quyền RBAC ở middleware server.
  - Khóa ghế tạm thời TTL 5 phút ở server (`POST /api/bookings/hold-seats`), chống trùng ghế.
  - Tính giá vé + combo + khuyến mãi hoàn toàn ở server; kiểm tra hạn, `usageLimit` và `perUserLimit`.
  - Cổng thanh toán sandbox có chữ ký IPN (`pending` → `paid`).
  - Vé QR mang token ký HMAC-SHA256 (`CV1.<payload>.<sig>`), endpoint check-in chống quét lại.

---

## 🚀 Hướng Dẫn Cài Đặt & Khởi Chạy

### 1. Cấu hình biến môi trường
```bash
cp server/.env.example server/.env
```
Cập nhật thông tin kết nối MySQL 8.0 (hoặc đặt `DB_DRIVER=memory` để chạy chế độ in-memory trong môi trường dev/test) và các khóa bí mật `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `QR_HMAC_SECRET`, `PAYMENT_IPN_SECRET`.

### 2. Khởi tạo CSDL MySQL 8.0 & Seed dữ liệu (khi dùng `DB_DRIVER=mysql`)
```bash
mysql -u root -p < server/src/db/schema.sql
cd server && npm run seed
```

### 3. Khởi động Backend & Frontend
```bash
# Terminal 1 - Backend (port 5000)
cd server
npm install
npm run dev

# Terminal 2 - Frontend (port 5173, proxy /api -> localhost:5000)
npm install
npm run dev
```

---

## 🧪 Kiểm Thử Tự Động
```bash
# Chạy unit & integration test backend (Phase 1, 2, 3)
cd server
npm test

# Kiểm tra lint & build frontend
npm run lint
npm run build
```

---

## 🔑 Tạo Tài Khoản Thử Nghiệm
- Khách hàng có thể tự đăng ký qua `/auth?mode=register` (mật khẩu tối thiểu 8 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt).
- Trong môi trường phát triển (`DB_DRIVER=memory`), hệ thống khởi tạo tài khoản mẫu qua cấu hình seed nội bộ; không lưu mật khẩu quản trị thật trong mã nguồn công khai.
