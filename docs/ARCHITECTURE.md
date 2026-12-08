# Kiến Trúc & Quy Chuẩn Dự Án CineVite (Chốt Giai Đoạn 0)

Tài liệu này ghi nhận các quyết định kiến trúc đã thống nhất ở **Giai đoạn 0** làm chuẩn chung cho mã nguồn và báo cáo đồ án.

## 1. Hướng Phát Triển
- **Hướng B — Hệ thống Fullstack có Backend thật**: Xây dựng API server và cơ sở dữ liệu thực tế thay cho bản mô phỏng `localStorage` thuần frontend.
- Khung `server/` được khôi phục từ commit trước `9690bff` (`9690bff~1`) làm điểm khởi đầu (Express, JWT, bcrypt, helmet, Joi, multer, node-cron).

## 2. Stack Công Nghệ Thống Nhất
| Thành phần | Công nghệ chốt | Ghi chú đồng bộ báo cáo |
| :--- | :--- | :--- |
| **Frontend** | React 19, Vite 8, React Router v7, **JSX**, **CSS thuần** | Giữ nguyên codebase JSX + CSS thuần; cập nhật báo cáo cho khớp (không dùng TypeScript/Tailwind). |
| **Backend** | Node.js, Express 4 | Cấu trúc `server/src/{routes,controllers,repositories,middleware,validators,utils,config,db}`. |
| **Cơ sở dữ liệu** | **MySQL 8.0** (`mysql2`) | Đã hoàn tất chuyển đổi sang MySQL 8.0 (`mysql2` pool + transaction khóa dòng `FOR UPDATE`), bỏ hoàn toàn Mongoose; hỗ trợ `DB_DRIVER=memory` cho kiểm thử nhanh. |

## 3. Bảo Mật & Dữ Liệu Demo
- Không lưu thông tin cá nhân thật (email, số điện thoại cá nhân) trong mã nguồn hoặc `README.md`.
- Tài khoản demo chuẩn hóa (môi trường phát triển / seed):
  - Khách hàng: `khachhang@cinevite.demo` / `Demo@1234`
  - Nhân viên soát vé: `staff@cinevite.demo` / `Staff@1234`
  - Quản lý rạp: `manager@cinevite.demo` / `Manager@1234`
  - Quản trị viên: `admin@cinevite.demo` / `Admin@1234`
  - SĐT mẫu: `0900000000`

## 4. Lộ Trình Milestone (CP1–CP6)
- **CP1**: Khởi tạo & Thiết kế CSDL MySQL 8.0 (schema 12 bảng, seed dữ liệu phim/rạp/ghế).
- **CP2**: Backend Auth & Phân quyền (đăng ký, đăng nhập, JWT `httpOnly`, quên/đặt lại mật khẩu, RBAC).
- **CP3**: Backend Phim, Rạp, Suất chiếu & Giữ ghế thời gian thực (lock ghế TTL 5 phút, cron giải phóng ghế hết hạn).
- **CP4**: Backend Đặt vé, Thanh toán sandbox IPN, Khuyến mãi & Mã QR soát vé.
- **CP5**: Kết nối Frontend JSX với API thật & Trang Quản trị (Admin dashboard, CRUD, thống kê).
- **CP6**: Kiểm thử tích hợp (memory + MySQL concurrency), tối ưu bảo mật (`helmet`, validation), cập nhật báo cáo khớp 100% với code.
