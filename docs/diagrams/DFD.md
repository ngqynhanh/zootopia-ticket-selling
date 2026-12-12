# ZooPass – Data Flow Diagrams

Ký hiệu: hình chữ nhật = thực thể ngoài, hình tròn bo = process, hình trụ = data store (bảng PostgreSQL).
Dán từng khối vào https://mermaid.live để xuất PNG/SVG.

## DFD Level 0 (Context Diagram)

```mermaid
flowchart LR
    V[Visitor / Customer]
    S[Staff]
    M[Manager / Admin]
    VNP[VNPay Sandbox]
    SMTP[Email Server SMTP]

    Z(("0<br/>ZooPass<br/>Ticketing System"))

    V -- "đăng ký, đăng nhập, đơn đặt vé,<br/>hồ sơ đoàn + giấy tờ" --> Z
    Z -- "vé QR, trạng thái đơn,<br/>kết quả duyệt hồ sơ" --> V
    S -- "mã QR quét tại cổng, thu tiền mặt,<br/>duyệt / từ chối giấy tờ" --> Z
    Z -- "kết quả check-in, hàng đợi hồ sơ" --> S
    M -- "vé, combo, người dùng" --> Z
    Z -- "báo cáo doanh thu, audit log" --> M
    Z -- "yêu cầu thanh toán (đã ký HMAC)" --> VNP
    VNP -- "kết quả thanh toán (return / IPN)" --> Z
    Z -- "email xác nhận, biên lai, đặt lại mật khẩu" --> SMTP
```

## DFD Level 1

```mermaid
flowchart TB
    %% External entities
    V[Visitor / Customer]
    S[Staff]
    M[Manager / Admin]
    VNP[VNPay Sandbox]
    SMTP[Email Server]

    %% Processes
    P1(("1.0<br/>Xác thực &<br/>quản lý tài khoản"))
    P2(("2.0<br/>Tra cứu catalog<br/>& FAQ"))
    P3(("3.0<br/>Đặt vé &<br/>tính giá"))
    P4(("4.0<br/>Thanh toán"))
    P5(("5.0<br/>Đặt vé đoàn &<br/>duyệt giấy tờ"))
    P6(("6.0<br/>Phát vé QR &<br/>check-in"))
    P7(("7.0<br/>Báo cáo &<br/>quản trị"))

    %% Data stores
    D1[("D1 users, user_tokens")]
    D2[("D2 ticket_types, combos, zones,<br/>animals, activities, faqs")]
    D3[("D3 orders, order_items")]
    D4[("D4 payments")]
    D5[("D5 group_bookings, group_policies,<br/>verifications + file storage")]
    D6[("D6 tickets, check_ins")]
    D7[("D7 audit_logs, system_settings")]

    %% 1.0 Auth
    V -- "thông tin đăng ký / đăng nhập" --> P1
    P1 -- "access token + refresh cookie" --> V
    P1 <-- "tài khoản, hash mật khẩu,<br/>hash refresh token" --> D1
    P1 -- "email xác thực / reset" --> SMTP

    %% 2.0 Catalog
    V -- "từ khoá tìm kiếm, bộ lọc" --> P2
    D2 -- "vé, combo, khu vực, FAQ" --> P2
    P2 -- "danh sách kết quả" --> V

    %% 3.0 Order
    V -- "giỏ hàng, ngày tham quan" --> P3
    D2 -- "giá vé / combo" --> P3
    P3 -- "đơn PENDING_PAYMENT" --> D3
    P3 -- "mã đơn, tổng tiền" --> V

    %% 4.0 Payment
    D3 -- "đơn cần thanh toán" --> P4
    P4 -- "URL thanh toán đã ký" --> VNP
    VNP -- "kết quả giao dịch" --> P4
    S -- "tiền mặt tại quầy" --> P4
    P4 -- "bản ghi thanh toán" --> D4
    P4 -- "trạng thái PAID / đã cọc" --> D3
    P4 -- "biên lai" --> SMTP

    %% 5.0 Group booking
    V -- "thông tin đoàn, file giấy tờ" --> P5
    D1 -.-> P5
    D5 -- "chính sách giá đoàn" --> P5
    P5 -- "hồ sơ đoàn, giấy tờ" --> D5
    S -- "quyết định duyệt / từ chối" --> P5
    P5 -- "hàng đợi hồ sơ chờ duyệt" --> S
    P5 -- "đơn cọc sau khi duyệt" --> D3
    P5 -- "email kết quả duyệt" --> SMTP

    %% 6.0 Tickets & check-in
    D3 -- "đơn đã thanh toán (event)" --> P6
    P6 -- "vé + qr_token" --> D6
    P6 -- "vé QR" --> V
    S -- "mã QR quét, cổng, số người" --> P6
    D6 -- "lượt vào còn lại" --> P6
    P6 -- "hợp lệ / từ chối" --> S

    %% 7.0 Reports & admin
    M -- "khoảng ngày, thay đổi catalog,<br/>người dùng" --> P7
    D3 -- "đơn" --> P7
    D4 -- "thanh toán" --> P7
    P7 -- "cập nhật" --> D2
    P7 -- "cập nhật vai trò" --> D1
    D7 -- "audit log" --> P7
    D7 -- "cài đặt công khai" --> P2
    P7 -- "báo cáo doanh thu, biểu đồ" --> M
```

Ghi chú: mũi tên `<-->` nghĩa là process vừa đọc vừa ghi store đó. `D1 -.-> P5`: process 5.0 chỉ đọc
người dùng đang đăng nhập.
Bảng `promotions` có dữ liệu mẫu nhưng chưa được áp dụng khi checkout, nên không vẽ vào DFD.
