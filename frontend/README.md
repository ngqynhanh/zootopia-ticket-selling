# ZooPass Frontend

Giao diện người dùng (SPA) cho hệ thống đặt vé và quản lý tham quan Thảo Cầm Viên **ZooPass**, xây dựng bằng **React + TypeScript + Vite + Tailwind CSS**.

## Tech Stack

- **Core:** React 19, TypeScript, Vite
- **Routing & State:** React Router DOM, React Context (`AuthContext`, `CartContext`)
- **Forms & Validation:** React Hook Form, Zod
- **HTTP Client:** Axios (tự động đính kèm JWT Access Token và xoay vòng Refresh Token qua HttpOnly Cookie)
- **Charts & Icons:** Chart.js (`AdminDashboardPage`), Lucide React
- **Styling & Quality:** Tailwind CSS, Oxlint

## Tính năng chính

- **Xác thực & Phân quyền (RBAC):** Đăng ký 3 bước kiểm tra email, xác thực email, quên/đặt lại mật khẩu, hồ sơ cá nhân, bảo vệ route theo 4 vai trò (`CUSTOMER`, `STAFF`, `MANAGER`, `ADMIN`).
- **Danh mục & Giỏ vé:** Trang chủ, bảng giá vé (lọc theo chiều cao, giá, loại vé), combo trải nghiệm (lọc thời lượng, quy mô, độ tuổi), giỏ hàng lưu `localStorage` hỗ trợ cả vé lẻ và combo.
- **Đặt vé & Thanh toán:** Đặt vé lẻ (`/checkout`), đăng ký vé đoàn theo chính sách động từ `GET /group-policies` kèm tải lên & xem trước minh chứng JPG/PNG/WEBP/PDF ≤ 5 MB (`/group-booking`), tích hợp VNPay Sandbox + trang xác thực `/payment/result`.
- **Vé của tôi & Vé điện tử QR (`/orders`):** Theo dõi trạng thái đơn, thanh toán đặt cọc/phần còn lại, bổ sung minh chứng, gửi duyệt lại đơn bị từ chối, xem/tải ảnh QR (`Blob` có JWT) và gửi lại email vé.
- **Quầy vé Nhân viên (`/staff`):** Hàng đợi duyệt từng tệp minh chứng có xem trước ảnh/PDF trực tiếp (bắt buộc lý do khi từ chối) và soát vé check-in theo 3 cổng (`NBK_MAIN`, `NBK_SIDE`, `NTMK`).
- **Quản trị & Thống kê (`/admin`):** Dashboard doanh thu trực quan bằng Chart.js + xuất CSV (UTF-8 BOM), CRUD & Soft Delete/Restore cho Loại vé, Combo, Quản lý tài khoản và Nhật ký hệ thống (Audit Logs).

## Cài đặt & Chạy Local

Yêu cầu: **Node.js 20+** và Backend Spring Boot đang chạy tại `http://localhost:8080`.

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev