-- =====================================================================
-- ZooPass demo data. NOT part of the normal migrations: Flyway only runs this file when the
-- demo location is enabled, e.g. on Render / docker compose:
--   SPRING_FLYWAY_LOCATIONS=classpath:db/migration,classpath:db/demo
-- It is a repeatable migration (R__): it runs after the versioned ones, and again whenever this file changes.
-- Each of its three parts has its own guard, so running it again adds only what is missing:
--   1. accounts, visit information, 45 individual and 6 group orders (guard: orders ZPDEMO...);
--   2. promotions (guard: each code);
--   3. 5 group bookings with proof documents, one per review state (guard: orders ZPDEMOV...).
-- database/seed-data.sql loads the same file with psql.
--
-- Demo accounts (all email-verified; the passwords are public, change them on a real site):
--   admin@zoopass.test / Admin123!      manager@zoopass.test / Manager123!
--   staff@zoopass.test / Staff123!      customer@zoopass.test / Customer123!
--   khach01..khach30@zoopass.test / Customer123!
-- =====================================================================

DO $seed$
DECLARE
    v_admin    BIGINT;
    v_manager  BIGINT;
    v_staff    BIGINT;
    v_customer BIGINT;
    v_zone     BIGINT;
    v_user     BIGINT;
    v_order    BIGINT;
    v_ticket   BIGINT;
    v_policy   BIGINT;
    p_adult    NUMERIC := (SELECT price FROM ticket_types WHERE code = 'GATE_ADULT');
    p_child    NUMERIC := (SELECT price FROM ticket_types WHERE code = 'GATE_CHILD');
    p_train    NUMERIC := (SELECT price FROM ticket_types WHERE code = 'TRAIN_ADULT');
    p_guide    NUMERIC := (SELECT price FROM ticket_types WHERE code = 'GUIDE_VI');
    t_adult    BIGINT  := (SELECT id FROM ticket_types WHERE code = 'GATE_ADULT');
    t_child    BIGINT  := (SELECT id FROM ticket_types WHERE code = 'GATE_CHILD');
    t_train    BIGINT  := (SELECT id FROM ticket_types WHERE code = 'TRAIN_ADULT');
    t_guide    BIGINT  := (SELECT id FROM ticket_types WHERE code = 'GUIDE_VI');
    c_combo    BIGINT  := (SELECT id FROM combos WHERE code = 'COMBO_08');
    p_combo    NUMERIC := (SELECT price FROM combos WHERE code = 'COMBO_08');
    i          INT;
    n_adult    INT;
    n_child    INT;
    n_combo    INT;
    v_visit    DATE;
    v_created  TIMESTAMPTZ;
    v_total    NUMERIC;
    v_status   TEXT;
    v_people   INT;
    v_used     INT;
    v_deposit  NUMERIC;
    v_subtotal NUMERIC;
    v_discount NUMERIC;
    v_today    DATE := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
BEGIN
    IF t_adult IS NULL THEN
        RAISE EXCEPTION 'Reference data missing: start the backend once so Flyway creates the schema first';
    END IF;
    IF EXISTS (SELECT 1 FROM orders WHERE order_code LIKE 'ZPDEMO%') THEN
        RAISE NOTICE 'Demo data already loaded - nothing to do';
        RETURN;
    END IF;

    -- ------------------------------------------------------------ accounts
    INSERT INTO users (email, password_hash, full_name, phone, role, email_verified)
    SELECT a.email, a.hash, a.name, a.phone, a.role, TRUE
    FROM (VALUES
        ('admin@zoopass.test',    '$2a$10$K1Wp/Istga3RjGfp64x3kev//NvVNJOABvQV9pfofh1gs8pVvaJpu', 'Quản trị viên',  '0901000001', 'ADMIN'),
        ('manager@zoopass.test',  '$2a$10$dC8BCjMZM4oNeroYkoTc/u49pHpg8a7SPdMR/mDFAatxGQ/T9ZcqS', 'Quản lý',        '0901000002', 'MANAGER'),
        ('staff@zoopass.test',    '$2a$10$ZUXOHRaRQMW4yV0BtLhE2egeviZJ3E6svx2XOCPGphSjqaoQzXor2', 'Nhân viên quầy', '0901000003', 'STAFF'),
        ('customer@zoopass.test', '$2a$10$IT/a7VC.Mpyivhwwj3/noerh1Dn1a9c6coU5QSSijWjLlkE/uJpF2', 'Khách hàng',     '0901000004', 'CUSTOMER')
    ) AS a(email, hash, name, phone, role)
    WHERE NOT EXISTS (SELECT 1 FROM users u WHERE lower(u.email) = a.email);

    INSERT INTO users (email, password_hash, full_name, phone, role, email_verified, created_at)
    SELECT format('khach%s@zoopass.test', lpad(n::text, 2, '0')),
           '$2a$10$IT/a7VC.Mpyivhwwj3/noerh1Dn1a9c6coU5QSSijWjLlkE/uJpF2',
           (ARRAY['Nguyễn','Trần','Lê','Phạm','Hoàng','Võ','Đặng','Bùi','Đỗ','Huỳnh'])[1 + n % 10] || ' ' ||
           (ARRAY['Văn','Thị','Minh','Ngọc','Quốc','Thanh'])[1 + n % 6] || ' ' ||
           (ARRAY['An','Bình','Chi','Dũng','Giang','Hà','Khoa','Linh','Mai','Nam','Phúc','Quân','Trang','Vy','Yến'])[1 + n % 15],
           '09' || lpad((12345600 + n)::text, 8, '0'), 'CUSTOMER', TRUE,
           now() - make_interval(days => 70 - n)
    FROM generate_series(1, 30) AS n
    WHERE NOT EXISTS (SELECT 1 FROM users u WHERE lower(u.email) = format('khach%s@zoopass.test', lpad(n::text, 2, '0')));

    SELECT id INTO v_admin    FROM users WHERE lower(email) = 'admin@zoopass.test';
    SELECT id INTO v_manager  FROM users WHERE lower(email) = 'manager@zoopass.test';
    SELECT id INTO v_staff    FROM users WHERE lower(email) = 'staff@zoopass.test';
    SELECT id INTO v_customer FROM users WHERE lower(email) = 'customer@zoopass.test';

    -- ------------------------------------------------------------ visit information
    INSERT INTO zones (code, name, zone_type, description, highlights, map_x, map_y)
    SELECT * FROM (VALUES
        ('ZONE_ELEPHANT', 'Khu voi châu Á',       'ANIMAL',   'Chuồng voi rộng với hồ tắm.',              'Voi, giờ cho ăn buổi sáng', 30.0, 40.0),
        ('ZONE_BIGCAT',   'Khu thú lớn',          'ANIMAL',   'Hổ, sư tử, báo.',                           'Hổ Đông Dương',             45.0, 35.0),
        ('ZONE_PRIMATE',  'Khu linh trưởng',      'ANIMAL',   'Vượn, khỉ, đười ươi.',                      'Đười ươi',                  55.0, 50.0),
        ('ZONE_GIRAFFE',  'Khu hươu cao cổ',      'ANIMAL',   'Hươu cao cổ và ngựa vằn.',                  'Cho hươu ăn',               62.0, 30.0),
        ('ZONE_REPTILE',  'Nhà bò sát',           'ANIMAL',   'Trăn, rùa, cá sấu.',                        'Cá sấu nước ngọt',          40.0, 60.0),
        ('ZONE_BIRD',     'Vườn chim',            'ANIMAL',   'Chim công, hồng hạc, két.',                 'Hồng hạc',                  70.0, 55.0),
        ('ZONE_ORCHID',   'Vườn lan',             'PLANT',    'Hàng trăm loài lan nhiệt đới.',             'Lan rừng Việt Nam',         20.0, 65.0),
        ('ZONE_MUSEUM',   'Bảo tàng Lịch sử',     'HERITAGE', 'Công trình kiến trúc năm 1929.',            'Hiện vật cổ',               15.0, 20.0),
        ('ZONE_KIDS',     'Khu vui chơi thiếu nhi','PLAYGROUND','Sân chơi và nhà banh.',                    'Xe lửa thiếu nhi',          75.0, 75.0),
        ('ZONE_GATE_NBK', 'Cổng Nguyễn Bỉnh Khiêm','GATE',    'Cổng chính, quầy vé và gửi xe.',            'Quầy vé',                    5.0, 50.0)
    ) AS z(code, name, zone_type, description, highlights, map_x, map_y)
    WHERE NOT EXISTS (SELECT 1 FROM zones x WHERE x.code = z.code);

    INSERT INTO activities (zone_id, title, activity_type, description, start_time, end_time, days_of_week)
    SELECT (SELECT id FROM zones WHERE code = a.zone), a.title, a.kind, a.descr, a.s::time, a.e::time, a.days::smallint[]
    FROM (VALUES
        ('ZONE_ELEPHANT', 'Cho voi ăn',               'FEEDING',     'Xem voi ăn chuối, mía.',        '08:30', '09:00', '{1,2,3,4,5,6,7}'),
        ('ZONE_ELEPHANT', 'Voi tắm hồ',               'SHOW',        'Voi tắm và phun nước.',          '14:00', '14:30', '{6,7}'),
        ('ZONE_BIGCAT',   'Cho hổ ăn',                'FEEDING',     'Giờ ăn của hổ và sư tử.',        '15:30', '16:00', '{1,2,3,4,5,6,7}'),
        ('ZONE_PRIMATE',  'Đười ươi giải đố',         'INTERACTION', 'Trò chơi làm giàu môi trường.',  '10:00', '10:30', '{2,4,6}'),
        ('ZONE_GIRAFFE',  'Cho hươu cao cổ ăn',       'INTERACTION', 'Khách cho hươu ăn lá.',          '09:30', '10:30', '{1,2,3,4,5,6,7}'),
        ('ZONE_REPTILE',  'Giờ cho cá sấu ăn',        'FEEDING',     'Cá sấu ăn cá tươi.',             '11:00', '11:30', '{3,6}'),
        ('ZONE_BIRD',     'Chim trình diễn',          'SHOW',        'Két và vẹt biểu diễn.',          '09:00', '09:30', '{6,7}'),
        ('ZONE_BIRD',     'Cho hồng hạc ăn',          'FEEDING',     'Xem hồng hạc ăn tôm.',           '16:00', '16:20', '{1,2,3,4,5,6,7}'),
        ('ZONE_ORCHID',   'Tìm hiểu hoa lan',         'EVENT',       'Hướng dẫn chăm sóc lan.',        '08:00', '09:00', '{7}'),
        ('ZONE_KIDS',     'Nhà khoa học tí hon',      'EVENT',       'Hoạt động cho bé 5-10 tuổi.',    '09:00', '11:00', '{6,7}'),
        ('ZONE_MUSEUM',   'Tham quan bảo tàng có hướng dẫn','EVENT', 'Thuyết minh lịch sử 1h.',        '13:30', '14:30', '{2,3,4,5,6}'),
        ('ZONE_PRIMATE',  'Cho khỉ ăn',               'FEEDING',     'Khỉ ăn trái cây.',               '15:00', '15:20', '{1,2,3,4,5,6,7}')
    ) AS a(zone, title, kind, descr, s, e, days)
    WHERE NOT EXISTS (SELECT 1 FROM activities x WHERE x.title = a.title);

    INSERT INTO animals (zone_id, common_name, scientific_name, conservation_status, description)
    SELECT (SELECT id FROM zones WHERE code = a.zone), a.name, a.sci, a.iucn, a.descr
    FROM (VALUES
        ('ZONE_ELEPHANT', 'Voi châu Á',          'Elephas maximus',          'EN', 'Loài thú lớn nhất ở châu Á.'),
        ('ZONE_BIGCAT',   'Hổ Đông Dương',       'Panthera tigris corbetti', 'EN', 'Phân loài hổ ở Đông Nam Á.'),
        ('ZONE_BIGCAT',   'Sư tử châu Phi',      'Panthera leo',             'VU', 'Sống theo bầy.'),
        ('ZONE_BIGCAT',   'Báo hoa mai',         'Panthera pardus',          'VU', 'Leo cây giỏi.'),
        ('ZONE_PRIMATE',  'Đười ươi Borneo',     'Pongo pygmaeus',           'CR', 'Rất thông minh.'),
        ('ZONE_PRIMATE',  'Vượn đen má vàng',    'Nomascus gabriellae',      'EN', 'Loài vượn của Việt Nam.'),
        ('ZONE_PRIMATE',  'Khỉ đuôi dài',        'Macaca fascicularis',      'EN', 'Sống theo đàn lớn.'),
        ('ZONE_GIRAFFE',  'Hươu cao cổ',         'Giraffa camelopardalis',   'VU', 'Động vật cao nhất.'),
        ('ZONE_GIRAFFE',  'Ngựa vằn',            'Equus quagga',             'NT', 'Mỗi con có sọc riêng.'),
        ('ZONE_REPTILE',  'Cá sấu nước ngọt',    'Crocodylus siamensis',     'CR', 'Cá sấu Xiêm.'),
        ('ZONE_REPTILE',  'Trăn gấm',            'Malayopython reticulatus', 'LC', 'Loài trăn dài nhất.'),
        ('ZONE_REPTILE',  'Rùa núi vàng',        'Indotestudo elongata',     'CR', 'Rùa cạn bản địa.'),
        ('ZONE_BIRD',     'Hồng hạc',            'Phoenicopterus roseus',    'LC', 'Màu hồng nhờ thức ăn.'),
        ('ZONE_BIRD',     'Công xanh',           'Pavo muticus',             'EN', 'Chim công bản địa.'),
        ('ZONE_BIRD',     'Hồng hoàng',          'Buceros bicornis',         'VU', 'Mỏ lớn có mũ sừng.'),
        ('ZONE_ELEPHANT', 'Tê giác trắng',       'Ceratotherium simum',      'NT', 'Loài tê giác lớn nhất.'),
        ('ZONE_GIRAFFE',  'Linh dương',          'Taurotragus oryx',         'LC', 'Linh dương châu Phi.'),
        ('ZONE_BIGCAT',   'Gấu ngựa',            'Ursus thibetanus',         'VU', 'Có vệt trắng hình chữ V.'),
        ('ZONE_PRIMATE',  'Chà vá chân nâu',     'Pygathrix nemaeus',        'CR', 'Nữ hoàng linh trưởng.'),
        ('ZONE_BIRD',     'Sếu đầu đỏ',          'Antigone antigone',        'VU', 'Biểu tượng Đồng Tháp Mười.')
    ) AS a(zone, name, sci, iucn, descr)
    WHERE NOT EXISTS (SELECT 1 FROM animals x WHERE x.common_name = a.name);

    INSERT INTO faqs (category, question, answer, display_order)
    SELECT * FROM (VALUES
        ('TICKET',    'Giá vé vào cổng là bao nhiêu?', 'Người lớn (từ 1,3 m) 60.000 đ, trẻ em từ 1 m đến dưới 1,3 m 40.000 đ, dưới 1 m miễn phí.', 1),
        ('TICKET',    'Vé mua online có được hoàn tiền không?', 'Không. Vé online không hoàn tiền và không tách vé.', 2),
        ('TICKET',    'Mã QR dùng được mấy người?', 'Mỗi lần quét cho vào tối đa 4 người, đến khi hết số lượt đã mua.', 3),
        ('TICKET',    'Vé có hạn sử dụng bao lâu?', 'Vé có giá trị 30 ngày kể từ khi phát hành và không trước ngày tham quan.', 4),
        ('SERVICE',   'Có thuyết minh viên không?', 'Có, tiếng Việt hoặc tiếng Anh, tối đa 50 khách mỗi thuyết minh viên.', 5),
        ('SERVICE',   'Có xe lửa tham quan không?', 'Có xe lửa / xe điện chạy một vòng sở thú, mua kèm vé cổng.', 6),
        ('GROUP',     'Bao nhiêu người thì được tính là đoàn?', 'Từ 10 khách trở lên.', 7),
        ('GROUP',     'Đoàn đặt cọc bao nhiêu?', 'Đặt cọc 30% online; phần còn lại thanh toán tiền mặt tại quầy vào ngày tham quan.', 8),
        ('GROUP',     'Đoàn bảo trợ xã hội cần giấy tờ gì?', 'Giấy xác nhận của đơn vị và danh sách đối tượng, tải lên khi đặt vé.', 9),
        ('RULE',      'Có được mang thức ăn cho thú không?', 'Không. Chỉ cho thú ăn tại các hoạt động có nhân viên hướng dẫn.', 10),
        ('DIRECTION', 'Sở thú có mấy cổng?', 'Cổng chính và cổng phụ đường Nguyễn Bỉnh Khiêm, cổng Nguyễn Thị Minh Khai.', 11),
        ('DIRECTION', 'Đi metro đến được không?', 'Xuống ga Ba Son (tuyến số 1), đi bộ khoảng 10 phút.', 12)
    ) AS f(category, question, answer, display_order)
    WHERE NOT EXISTS (SELECT 1 FROM faqs x WHERE x.question = f.question);

    -- ------------------------------------------------------------ individual orders
    FOR i IN 1..45 LOOP
        SELECT id INTO v_user FROM users
        WHERE lower(email) = CASE WHEN i % 9 = 0 THEN 'customer@zoopass.test'
                                  ELSE format('khach%s@zoopass.test', lpad((1 + i % 30)::text, 2, '0')) END;
        v_visit   := v_today - 35 + i;              -- from 34 days ago to 10 days ahead
        v_created := ((v_visit - (1 + i % 5))::timestamp + make_interval(hours => 8 + i % 10)) AT TIME ZONE 'Asia/Ho_Chi_Minh';
        IF v_created > now() THEN v_created := now() - make_interval(hours => i); END IF;
        n_adult := 1 + i % 3;
        n_child := i % 3;
        n_combo := CASE WHEN i % 7 = 0 THEN 2 ELSE 0 END;
        v_total := n_adult * p_adult + n_child * p_child + n_combo * p_combo;
        v_status := CASE WHEN i % 15 = 0 THEN 'CANCELLED' WHEN i % 11 = 0 THEN 'EXPIRED' ELSE 'PAID' END;

        INSERT INTO orders (order_code, user_id, order_type, status, visit_date, subtotal, discount_amount,
                            total_amount, paid_amount, contact_email, contact_phone, policy_accepted_at,
                            payment_deadline, cancelled_at, cancel_reason, created_at, created_by)
        SELECT 'ZPDEMO' || lpad(i::text, 4, '0'), v_user, 'INDIVIDUAL', v_status, v_visit, v_total, 0, v_total,
               CASE WHEN v_status = 'PAID' THEN v_total ELSE 0 END, u.email, u.phone, v_created,
               v_created + interval '15 minutes',
               CASE WHEN v_status = 'CANCELLED' THEN v_created + interval '5 minutes' END,
               CASE WHEN v_status = 'CANCELLED' THEN 'Khách đổi lịch' END,
               v_created, v_user
        FROM users u WHERE u.id = v_user
        RETURNING id INTO v_order;

        INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, line_total)
        VALUES (v_order, t_adult, 'GENERAL', n_adult, p_adult, n_adult * p_adult);
        IF n_child > 0 THEN
            INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, line_total)
            VALUES (v_order, t_child, 'GENERAL', n_child, p_child, n_child * p_child);
        END IF;
        IF n_combo > 0 THEN
            INSERT INTO order_items (order_id, combo_id, visitor_group, quantity, unit_price, line_total)
            VALUES (v_order, c_combo, 'GENERAL', n_combo, p_combo, n_combo * p_combo);
        END IF;

        IF v_status = 'PAID' THEN
            INSERT INTO payments (order_id, amount, method, purpose, status, transaction_ref, gateway_txn_no, paid_at, created_at)
            VALUES (v_order, v_total, 'VNPAY', 'FULL', 'SUCCESS', 'ZPDEMO' || lpad(i::text, 4, '0') || '-PAY',
                    (14000000 + i)::text, v_created + interval '2 minutes', v_created + interval '1 minute');

            v_people := n_adult + n_child + n_combo;
            v_used := CASE WHEN v_visit < v_today THEN v_people ELSE 0 END;
            INSERT INTO tickets (order_id, qr_token, holder_name, total_entries, used_entries, status,
                                 valid_from, expires_at, issued_at, created_at)
            SELECT v_order, md5('zoopass-demo-ticket-' || i), u.full_name, v_people, v_used,
                   CASE WHEN v_used = v_people AND v_used > 0 THEN 'USED' ELSE 'ACTIVE' END,
                   v_visit, greatest(v_created + interval '30 days',
                                     (v_visit + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'),
                   v_created + interval '2 minutes', v_created + interval '2 minutes'
            FROM users u WHERE u.id = v_user
            RETURNING id INTO v_ticket;

            IF v_used > 0 THEN
                INSERT INTO check_ins (ticket_id, staff_id, people_count, gate, scanned_at)
                VALUES (v_ticket, v_staff, least(v_people, 4),
                        (ARRAY['NBK_MAIN','NBK_SIDE','NTMK'])[1 + i % 3],
                        (v_visit::timestamp + interval '8 hours 30 minutes') AT TIME ZONE 'Asia/Ho_Chi_Minh');
                IF v_people > 4 THEN
                    INSERT INTO check_ins (ticket_id, staff_id, people_count, gate, scanned_at)
                    VALUES (v_ticket, v_staff, v_people - 4, 'NBK_MAIN',
                            (v_visit::timestamp + interval '8 hours 31 minutes') AT TIME ZONE 'Asia/Ho_Chi_Minh');
                END IF;
            END IF;
        END IF;
    END LOOP;

    -- ------------------------------------------------------------ group bookings (no proof needed)
    FOR i IN 1..6 LOOP
        SELECT id INTO v_user FROM users WHERE lower(email) = format('khach%s@zoopass.test', lpad((20 + i)::text, 2, '0'));
        SELECT id INTO v_policy FROM group_policies
        WHERE group_category = CASE WHEN i % 2 = 0 THEN 'PRESCHOOL' ELSE 'STANDARD' END;
        v_visit   := v_today - 30 + i * 7;          -- some past, some upcoming
        v_created := now() - make_interval(days => 40 - i * 5);
        n_adult := 20 + i * 5;                       -- visitors (all adult gate tickets, 10% off)
        v_subtotal := n_adult * p_adult + p_guide;
        v_discount := round(n_adult * p_adult * 0.10);
        v_total := v_subtotal - v_discount;
        v_deposit := round(v_total * 0.30);
        v_status := CASE WHEN v_visit < v_today THEN 'PAID' WHEN i = 6 THEN 'AWAITING_DEPOSIT' ELSE 'CONFIRMED' END;

        INSERT INTO orders (order_code, user_id, order_type, status, visit_date, subtotal, discount_amount,
                            total_amount, paid_amount, contact_email, contact_phone, policy_accepted_at,
                            created_at, created_by)
        SELECT 'ZPDEMOG' || lpad(i::text, 3, '0'), v_user, 'GROUP', v_status, v_visit, v_subtotal, v_discount, v_total,
               CASE v_status WHEN 'PAID' THEN v_total WHEN 'CONFIRMED' THEN v_deposit ELSE 0 END,
               u.email, u.phone, v_created, v_created, v_user
        FROM users u WHERE u.id = v_user
        RETURNING id INTO v_order;

        INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, discount_percent, line_total)
        VALUES (v_order, t_adult, 'ADULT', n_adult, p_adult, 10, n_adult * p_adult * 0.90),
               (v_order, t_guide, 'GENERAL', 1, p_guide, 0, p_guide);

        INSERT INTO group_bookings (order_id, group_policy_id, organization_name, organization_address, contact_name,
                                    contact_phone, total_visitors, guide_count, guide_language, deposit_amount,
                                    verification_status, created_at, created_by)
        VALUES (v_order, v_policy,
                (ARRAY['Trường THCS Lê Lợi','Trường Mầm non Hoa Sen','Công ty TNHH Sao Mai',
                       'Trường Mầm non Sơn Ca','Đại học Quốc tế','Trường Mầm non Bông Hồng'])[i],
                'TP. Hồ Chí Minh', 'Người phụ trách ' || i, '0912000' || lpad(i::text, 3, '0'),
                n_adult, 1, 'VI', v_deposit, 'NOT_REQUIRED', v_created, v_user);

        IF v_status IN ('CONFIRMED', 'PAID') THEN
            INSERT INTO payments (order_id, amount, method, purpose, status, transaction_ref, gateway_txn_no, paid_at, created_at)
            VALUES (v_order, v_deposit, 'VNPAY', 'DEPOSIT', 'SUCCESS', 'ZPDEMOG' || lpad(i::text, 3, '0') || '-DEP',
                    (15000000 + i)::text, v_created + interval '1 hour', v_created + interval '59 minutes');
            INSERT INTO tickets (order_id, qr_token, holder_name, total_entries, used_entries, status,
                                 valid_from, expires_at, issued_at, created_at)
            VALUES (v_order, md5('zoopass-demo-group-' || i), 'Người phụ trách ' || i, n_adult,
                    CASE WHEN v_status = 'PAID' THEN n_adult ELSE 0 END,
                    CASE WHEN v_status = 'PAID' THEN 'USED' ELSE 'ACTIVE' END,
                    v_visit, greatest(v_created + interval '30 days',
                                      (v_visit + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'),
                    v_created + interval '1 hour', v_created + interval '1 hour')
            RETURNING id INTO v_ticket;
            IF v_status = 'PAID' THEN
                -- the group came through the main gate, 4 people per scan
                INSERT INTO check_ins (ticket_id, staff_id, people_count, gate, scanned_at)
                SELECT v_ticket, v_staff, least(4, n_adult - (k - 1) * 4), 'NBK_MAIN',
                       (v_visit::timestamp + interval '8 hours 15 minutes' + make_interval(secs => k * 20))
                           AT TIME ZONE 'Asia/Ho_Chi_Minh'
                FROM generate_series(1, (n_adult + 3) / 4) AS k;
            END IF;
        END IF;
        IF v_status = 'PAID' THEN
            INSERT INTO payments (order_id, amount, method, purpose, status, transaction_ref, paid_at, received_by, created_at)
            VALUES (v_order, v_total - v_deposit, 'CASH', 'REMAINING', 'SUCCESS', 'ZPDEMOG' || lpad(i::text, 3, '0') || '-CASH',
                    (v_visit::timestamp + interval '8 hours') AT TIME ZONE 'Asia/Ho_Chi_Minh', v_staff,
                    (v_visit::timestamp + interval '8 hours') AT TIME ZONE 'Asia/Ho_Chi_Minh');
        END IF;
    END LOOP;

    RAISE NOTICE 'Demo data loaded';
END
$seed$;

-- =====================================================================
-- Promotions. Each code is added only if it does not exist yet, so this part also reaches databases that
-- already had the demo data above (Flyway re-runs this repeatable migration whenever the file changes).
-- =====================================================================
INSERT INTO promotions (code, description, discount_type, discount_value, max_discount, min_order_amount,
                        max_uses, used_count, valid_from, valid_to, is_active, created_by)
SELECT v.code, v.description, v.discount_type, v.discount_value, v.max_discount, v.min_order_amount,
       v.max_uses, 0, v.valid_from, v.valid_to, v.is_active,
       (SELECT id FROM users WHERE lower(email) = 'manager@zoopass.test')
FROM (VALUES
    ('ZOOHELLO',   'Giảm 10% cho đơn đầu tiên (tối đa 50.000đ)', 'PERCENT', 10,    50000::numeric, 100000::numeric,
     NULL::int, now() - interval '200 days', now() + interval '200 days', TRUE),
    ('HE2026',     'Hè rực rỡ - giảm 15% (tối đa 80.000đ)',      'PERCENT', 15,    80000,          200000,
     500,       now() - interval '150 days', now() + interval '60 days',  TRUE),
    ('GIADINH50K', 'Giảm 50.000đ cho đơn gia đình từ 300.000đ',  'FIXED',   50000, NULL,           300000,
     100,       now() - interval '120 days', now() + interval '30 days',  TRUE),
    ('TET2026',    'Tết 2026 - giảm 20% (đã hết hạn)',           'PERCENT', 20,    100000,         0,
     NULL,      now() - interval '330 days', now() - interval '300 days', FALSE)
) AS v(code, description, discount_type, discount_value, max_discount, min_order_amount, max_uses,
       valid_from, valid_to, is_active)
WHERE NOT EXISTS (SELECT 1 FROM promotions p WHERE p.code = v.code);

-- =====================================================================
-- Group bookings that need proof documents (social welfare, revolutionary merit), one per state of the
-- review flow, so the staff review queue has work to show. Own guard (order codes ZPDEMOV...), for the same
-- reason as above. The files are not on disk: downloading one of these documents returns 404.
-- =====================================================================
DO $verified$
DECLARE
    v_staff    BIGINT := (SELECT id FROM users WHERE lower(email) = 'staff@zoopass.test');
    p_adult    NUMERIC := (SELECT price FROM ticket_types WHERE code = 'GATE_ADULT');
    p_guide    NUMERIC := (SELECT price FROM ticket_types WHERE code = 'GUIDE_VI');
    t_adult    BIGINT  := (SELECT id FROM ticket_types WHERE code = 'GATE_ADULT');
    t_guide    BIGINT  := (SELECT id FROM ticket_types WHERE code = 'GUIDE_VI');
    v_today    DATE := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
    g          RECORD;
    v_user     BIGINT;
    v_policy   RECORD;
    v_order    BIGINT;
    v_booking  BIGINT;
    v_created  TIMESTAMPTZ;
    v_reviewed TIMESTAMPTZ;
    v_visitors INT;
    v_staff_n  INT;
    v_subtotal NUMERIC;
    v_discount NUMERIC;
    v_total    NUMERIC;
    v_deposit  NUMERIC;
BEGIN
    IF v_staff IS NULL THEN
        RAISE NOTICE 'Demo accounts missing - group bookings with documents skipped';
        RETURN;
    END IF;
    IF EXISTS (SELECT 1 FROM orders WHERE order_code LIKE 'ZPDEMOV%') THEN
        RETURN;
    END IF;

    FOR g IN SELECT * FROM (VALUES
        -- n, category, organisation, beneficiaries, support staff, order status, review result, visit in days
        (1, 'SOCIAL_WELFARE',      'Mái ấm Thiên Ân',                    18, 4, 'PENDING_VERIFICATION', 'PENDING',  10),
        (2, 'REVOLUTIONARY_MERIT', 'Hội Cựu chiến binh phường Bến Nghé', 12, 2, 'PENDING_VERIFICATION', 'PENDING',  14),
        (3, 'SOCIAL_WELFARE',      'Lớp học tình thương Hy Vọng',        25, 5, 'APPROVED',             'APPROVED',  7),
        (4, 'REVOLUTIONARY_MERIT', 'Trung tâm Nuôi dưỡng người có công', 15, 3, 'CONFIRMED',            'APPROVED',  5),
        (5, 'SOCIAL_WELFARE',      'Trường Khuyết tật Ánh Dương',        20, 4, 'REJECTED',             'REJECTED', 12)
    ) AS t(n, category, org, beneficiaries, staff_n, status, review, visit_in)
    LOOP
        SELECT id INTO v_user FROM users WHERE lower(email) = format('khach%s@zoopass.test', lpad((10 + g.n)::text, 2, '0'));
        SELECT * INTO v_policy FROM group_policies WHERE group_category = g.category;
        v_created  := now() - make_interval(days => 6 - g.n);
        v_reviewed := v_created + interval '20 hours';
        v_staff_n  := g.staff_n;
        v_visitors := g.beneficiaries + v_staff_n;
        -- Same rule as GroupPolicyPricing: beneficiaries and support staff get their own gate discount.
        v_subtotal := v_visitors * p_adult + p_guide;
        v_discount := round(g.beneficiaries * p_adult * v_policy.beneficiary_discount_percent / 100
                            + v_staff_n * p_adult * v_policy.staff_discount_percent / 100);
        v_total    := v_subtotal - v_discount;
        v_deposit  := round(v_total * v_policy.deposit_percent / 100);

        INSERT INTO orders (order_code, user_id, order_type, status, visit_date, subtotal, discount_amount,
                            total_amount, paid_amount, contact_email, contact_phone, policy_accepted_at,
                            created_at, created_by)
        SELECT 'ZPDEMOV' || lpad(g.n::text, 3, '0'), v_user, 'GROUP', g.status, v_today + g.visit_in,
               v_subtotal, v_discount, v_total, CASE WHEN g.status = 'CONFIRMED' THEN v_deposit ELSE 0 END,
               u.email, u.phone, v_created, v_created, v_user
        FROM users u WHERE u.id = v_user
        RETURNING id INTO v_order;

        INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, discount_percent, line_total)
        VALUES (v_order, t_adult, 'BENEFICIARY', g.beneficiaries, p_adult, v_policy.beneficiary_discount_percent,
                g.beneficiaries * p_adult * (100 - v_policy.beneficiary_discount_percent) / 100),
               (v_order, t_adult, 'SUPPORT_STAFF', v_staff_n, p_adult, v_policy.staff_discount_percent,
                v_staff_n * p_adult * (100 - v_policy.staff_discount_percent) / 100),
               (v_order, t_guide, 'GENERAL', 1, p_guide, 0, p_guide);

        INSERT INTO group_bookings (order_id, group_policy_id, organization_name, organization_address, contact_name,
                                    contact_phone, total_visitors, guide_count, guide_language, deposit_amount,
                                    verification_status, reviewed_by, reviewed_at, reject_reason, created_at, created_by)
        VALUES (v_order, v_policy.id, g.org, 'TP. Hồ Chí Minh', 'Người phụ trách đoàn ' || g.n,
                '0913000' || lpad(g.n::text, 3, '0'), v_visitors, 1, 'VI', v_deposit, g.review,
                CASE WHEN g.review <> 'PENDING' THEN v_staff END,
                CASE WHEN g.review <> 'PENDING' THEN v_reviewed END,
                CASE WHEN g.review = 'REJECTED'
                     THEN 'Danh sách đối tượng chưa có xác nhận của cơ quan có thẩm quyền' END,
                v_created, v_user)
        RETURNING id INTO v_booking;

        -- Two documents per booking: the letter (PDF) and the list of beneficiaries (photo).
        INSERT INTO verifications (uploaded_by, group_booking_id, order_id, document_type, file_url,
                                   original_file_name, mime_type, file_size_bytes, status, reviewer_id,
                                   reviewer_note, reviewed_at, created_at, updated_at)
        VALUES
            (v_user, v_booking, v_order,
             CASE WHEN g.category = 'REVOLUTIONARY_MERIT' THEN 'MERIT_CERTIFICATE' ELSE 'CONFIRMATION_LETTER' END,
             'verifications/demo-v' || g.n || '-1.pdf',
             CASE WHEN g.category = 'REVOLUTIONARY_MERIT' THEN 'Giay-chung-nhan-nguoi-co-cong.pdf'
                  ELSE 'Giay-xac-nhan-bao-tro-xa-hoi.pdf' END,
             'application/pdf', 284311,
             CASE WHEN g.review = 'PENDING' THEN 'PENDING' ELSE 'APPROVED' END,
             CASE WHEN g.review <> 'PENDING' THEN v_staff END,
             CASE WHEN g.review <> 'PENDING' THEN 'Giấy tờ hợp lệ' END,
             CASE WHEN g.review <> 'PENDING' THEN v_reviewed END, v_created, v_created),
            (v_user, v_booking, v_order, 'BENEFICIARY_LIST',
             'verifications/demo-v' || g.n || '-2.jpg', 'Danh-sach-doan.jpg', 'image/jpeg', 1048576,
             g.review,
             CASE WHEN g.review <> 'PENDING' THEN v_staff END,
             CASE g.review WHEN 'APPROVED' THEN 'Danh sách khớp số người đăng ký'
                           WHEN 'REJECTED' THEN 'Danh sách chưa có dấu xác nhận của cơ quan quản lý' END,
             CASE WHEN g.review <> 'PENDING' THEN v_reviewed END, v_created, v_created);

        IF g.status = 'CONFIRMED' THEN
            INSERT INTO payments (order_id, amount, method, purpose, status, transaction_ref, gateway_txn_no, paid_at, created_at)
            VALUES (v_order, v_deposit, 'VNPAY', 'DEPOSIT', 'SUCCESS', 'ZPDEMOV' || lpad(g.n::text, 3, '0') || '-DEP',
                    (15100000 + g.n)::text, v_reviewed + interval '2 hours', v_reviewed + interval '119 minutes');
            INSERT INTO tickets (order_id, qr_token, holder_name, total_entries, used_entries, status,
                                 valid_from, expires_at, issued_at, created_at)
            VALUES (v_order, md5('zoopass-demo-verified-' || g.n), 'Người phụ trách đoàn ' || g.n, v_visitors, 0,
                    'ACTIVE', v_today + g.visit_in,
                    (v_today + g.visit_in + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh',
                    v_reviewed + interval '2 hours', v_reviewed + interval '2 hours');
        END IF;
    END LOOP;

    RAISE NOTICE 'Demo group bookings with documents loaded';
END
$verified$;

-- =====================================================================
-- Work waiting for each role, so every role has something to do right after logging in:
--   Staff    : 2 group bookings with documents to review (ZPTASK01, ZPTASK02), a ticket valid today to check in
--              (type the code DEMO-VE-HOM-NAY at the gate), a group visiting today that still owes cash (ZPTASK04).
--   Customer : customer@zoopass.test owns ZPTASK01 (waiting for review), ZPTASK05 (rejected: upload a new
--              document and send it again), ZPTASK06 (approved: pay the deposit) and the ticket of ZPTASK03.
--   Admin    : khach30@zoopass.test is locked (try unlocking it).
-- The proof files (demo/...) are copied into the upload folder by DemoProofFiles when the backend starts.
-- Separate guard, so databases that already have the first block still get this one.
-- =====================================================================
DO $tasks$
DECLARE
    v_staff    BIGINT := (SELECT id FROM users WHERE lower(email) = 'staff@zoopass.test');
    v_customer BIGINT := (SELECT id FROM users WHERE lower(email) = 'customer@zoopass.test');
    v_k05      BIGINT := (SELECT id FROM users WHERE lower(email) = 'khach05@zoopass.test');
    v_k08      BIGINT := (SELECT id FROM users WHERE lower(email) = 'khach08@zoopass.test');
    t_adult    BIGINT := (SELECT id FROM ticket_types WHERE code = 'GATE_ADULT');
    t_guide    BIGINT := (SELECT id FROM ticket_types WHERE code = 'GUIDE_VI');
    p_adult    NUMERIC := (SELECT price FROM ticket_types WHERE code = 'GATE_ADULT');
    p_guide    NUMERIC := (SELECT price FROM ticket_types WHERE code = 'GUIDE_VI');
    pol_sw     BIGINT := (SELECT id FROM group_policies WHERE group_category = 'SOCIAL_WELFARE');
    pol_rm     BIGINT := (SELECT id FROM group_policies WHERE group_category = 'REVOLUTIONARY_MERIT');
    pol_std    BIGINT := (SELECT id FROM group_policies WHERE group_category = 'STANDARD');
    v_today    DATE := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
    v_order    BIGINT;
    v_booking  BIGINT;
    v_total    NUMERIC;
    v_deposit  NUMERIC;
BEGIN
    IF v_customer IS NULL OR v_staff IS NULL THEN
        RAISE NOTICE 'Demo accounts missing - skipping the demo tasks';
        RETURN;
    END IF;
    IF EXISTS (SELECT 1 FROM orders WHERE order_code LIKE 'ZPTASK%') THEN
        RAISE NOTICE 'Demo tasks already loaded - nothing to do';
        RETURN;
    END IF;

    -- A social-welfare group: 15 beneficiaries free, 3 support staff at 50% -> 90 000 d, deposit 30%.
    -- Used three times below with a different review state.
    v_total := 3 * p_adult * 0.5;
    v_deposit := round(v_total * 0.30);

    -- ZPTASK01 (customer@): waiting for review, 2 documents -> Staff review queue
    INSERT INTO orders (order_code, user_id, order_type, status, visit_date, subtotal, discount_amount, total_amount,
                        contact_email, contact_phone, policy_accepted_at, created_at, created_by)
    VALUES ('ZPTASK01', v_customer, 'GROUP', 'PENDING_VERIFICATION', v_today + 7, 18 * p_adult, 18 * p_adult - v_total,
            v_total, 'customer@zoopass.test', '0901000004', now() - interval '2 hours', now() - interval '2 hours', v_customer)
    RETURNING id INTO v_order;
    INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, discount_percent, line_total)
    VALUES (v_order, t_adult, 'BENEFICIARY', 15, p_adult, 100, 0),
           (v_order, t_adult, 'SUPPORT_STAFF', 3, p_adult, 50, v_total);
    INSERT INTO group_bookings (order_id, group_policy_id, organization_name, organization_address, contact_name,
                                contact_phone, total_visitors, deposit_amount, verification_status, created_at, created_by)
    VALUES (v_order, pol_sw, 'Mái ấm Hoa Hồng', '12 Lê Duẩn, Quận 1', 'Cô Mai', '0901000004', 18, v_deposit, 'PENDING',
            now() - interval '2 hours', v_customer)
    RETURNING id INTO v_booking;
    INSERT INTO verifications (uploaded_by, group_booking_id, order_id, document_type, file_url, original_file_name,
                               mime_type, file_size_bytes, status, created_at)
    VALUES (v_customer, v_booking, v_order, 'CONFIRMATION_LETTER', 'demo/zptask01-letter.png',
            'giay-xac-nhan-mai-am.png', 'image/png', 65766, 'PENDING', now() - interval '110 minutes'),
           (v_customer, v_booking, v_order, 'BENEFICIARY_LIST', 'demo/zptask01-list.png',
            'danh-sach-doi-tuong.png', 'image/png', 89099, 'PENDING', now() - interval '105 minutes');

    -- ZPTASK02 (khach05): revolutionary-merit group, free, waiting for review
    INSERT INTO orders (order_code, user_id, order_type, status, visit_date, subtotal, discount_amount, total_amount,
                        contact_email, contact_phone, policy_accepted_at, created_at, created_by)
    VALUES ('ZPTASK02', v_k05, 'GROUP', 'PENDING_VERIFICATION', v_today + 10, 12 * p_adult, 12 * p_adult, 0,
            'khach05@zoopass.test', '0912345605', now() - interval '1 hour', now() - interval '1 hour', v_k05)
    RETURNING id INTO v_order;
    INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, discount_percent, line_total)
    VALUES (v_order, t_adult, 'BENEFICIARY', 12, p_adult, 100, 0);
    INSERT INTO group_bookings (order_id, group_policy_id, organization_name, contact_name, contact_phone,
                                total_visitors, deposit_amount, verification_status, created_at, created_by)
    VALUES (v_order, pol_rm, 'Hội Cựu chiến binh Phường 1', 'Chú Hùng', '0912345605', 12, 0, 'PENDING',
            now() - interval '1 hour', v_k05)
    RETURNING id INTO v_booking;
    INSERT INTO verifications (uploaded_by, group_booking_id, order_id, document_type, file_url, original_file_name,
                               mime_type, file_size_bytes, status, created_at)
    VALUES (v_k05, v_booking, v_order, 'MERIT_CERTIFICATE', 'demo/zptask02-letter.png',
            'giay-chung-nhan.png', 'image/png', 65766, 'PENDING', now() - interval '55 minutes');

    -- ZPTASK03 (customer@): paid ticket valid today, 4 entries left -> Staff gate check-in with DEMO-VE-HOM-NAY
    INSERT INTO orders (order_code, user_id, order_type, status, visit_date, subtotal, total_amount, paid_amount,
                        contact_email, contact_phone, policy_accepted_at, payment_deadline, created_at, created_by)
    VALUES ('ZPTASK03', v_customer, 'INDIVIDUAL', 'PAID', v_today, 4 * p_adult, 4 * p_adult, 4 * p_adult,
            'customer@zoopass.test', '0901000004', now() - interval '1 day', now() - interval '1 day' + interval '15 minutes',
            now() - interval '1 day', v_customer)
    RETURNING id INTO v_order;
    INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, line_total)
    VALUES (v_order, t_adult, 'GENERAL', 4, p_adult, 4 * p_adult);
    INSERT INTO payments (order_id, amount, method, purpose, status, transaction_ref, gateway_txn_no, paid_at, created_at)
    VALUES (v_order, 4 * p_adult, 'VNPAY', 'FULL', 'SUCCESS', 'ZPTASK03-PAY', '16000003',
            now() - interval '1 day' + interval '2 minutes', now() - interval '1 day' + interval '1 minute');
    INSERT INTO tickets (order_id, qr_token, holder_name, total_entries, used_entries, status, valid_from, expires_at,
                         issued_at, created_at)
    VALUES (v_order, 'DEMO-VE-HOM-NAY', 'Khách hàng', 4, 0, 'ACTIVE', v_today, now() + interval '29 days',
            now() - interval '1 day' + interval '2 minutes', now() - interval '1 day' + interval '2 minutes');

    -- ZPTASK04 (khach08): group visiting today, deposit paid, the rest to collect in cash -> Staff "Thu tiền"
    v_total := 25 * p_adult * 0.90 + p_guide;
    v_deposit := round(v_total * 0.30);
    INSERT INTO orders (order_code, user_id, order_type, status, visit_date, subtotal, discount_amount, total_amount,
                        paid_amount, contact_email, contact_phone, policy_accepted_at, created_at, created_by)
    VALUES ('ZPTASK04', v_k08, 'GROUP', 'CONFIRMED', v_today, 25 * p_adult + p_guide, 25 * p_adult * 0.10, v_total,
            v_deposit, 'khach08@zoopass.test', '0912345608', now() - interval '5 days', now() - interval '5 days', v_k08)
    RETURNING id INTO v_order;
    INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, discount_percent, line_total)
    VALUES (v_order, t_adult, 'ADULT', 25, p_adult, 10, 25 * p_adult * 0.90),
           (v_order, t_guide, 'GENERAL', 1, p_guide, 0, p_guide);
    INSERT INTO group_bookings (order_id, group_policy_id, organization_name, contact_name, contact_phone,
                                total_visitors, guide_count, guide_language, deposit_amount, verification_status,
                                created_at, created_by)
    VALUES (v_order, pol_std, 'Trường THCS Nguyễn Du', 'Thầy Tuấn', '0912345608', 25, 1, 'VI', v_deposit,
            'NOT_REQUIRED', now() - interval '5 days', v_k08);
    INSERT INTO payments (order_id, amount, method, purpose, status, transaction_ref, gateway_txn_no, paid_at, created_at)
    VALUES (v_order, v_deposit, 'VNPAY', 'DEPOSIT', 'SUCCESS', 'ZPTASK04-DEP', '16000004',
            now() - interval '5 days' + interval '1 hour', now() - interval '5 days' + interval '59 minutes');
    INSERT INTO tickets (order_id, qr_token, holder_name, total_entries, used_entries, status, valid_from, expires_at,
                         issued_at, created_at)
    VALUES (v_order, md5('zoopass-demo-task-04'), 'Thầy Tuấn', 25, 0, 'ACTIVE', v_today, now() + interval '25 days',
            now() - interval '5 days' + interval '1 hour', now() - interval '5 days' + interval '1 hour');

    -- The social-welfare group again, for customer@: rejected (ZPTASK05) and approved (ZPTASK06)
    v_total := 3 * p_adult * 0.5;
    v_deposit := round(v_total * 0.30);

    INSERT INTO orders (order_code, user_id, order_type, status, visit_date, subtotal, discount_amount, total_amount,
                        contact_email, contact_phone, policy_accepted_at, created_at, created_by)
    VALUES ('ZPTASK05', v_customer, 'GROUP', 'REJECTED', v_today + 12, 18 * p_adult, 18 * p_adult - v_total, v_total,
            'customer@zoopass.test', '0901000004', now() - interval '3 days', now() - interval '3 days', v_customer)
    RETURNING id INTO v_order;
    INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, discount_percent, line_total)
    VALUES (v_order, t_adult, 'BENEFICIARY', 15, p_adult, 100, 0),
           (v_order, t_adult, 'SUPPORT_STAFF', 3, p_adult, 50, v_total);
    INSERT INTO group_bookings (order_id, group_policy_id, organization_name, contact_name, contact_phone,
                                total_visitors, deposit_amount, verification_status, reviewed_by, reviewed_at,
                                reject_reason, created_at, created_by)
    VALUES (v_order, pol_sw, 'Lớp học tình thương Ánh Sáng', 'Cô Hạnh', '0901000004', 18, v_deposit, 'REJECTED',
            v_staff, now() - interval '2 days', 'Danh sách đối tượng chưa có xác nhận của địa phương',
            now() - interval '3 days', v_customer)
    RETURNING id INTO v_booking;
    INSERT INTO verifications (uploaded_by, group_booking_id, order_id, document_type, file_url, original_file_name,
                               mime_type, file_size_bytes, status, reviewer_id, reviewer_note, reviewed_at, created_at)
    VALUES (v_customer, v_booking, v_order, 'BENEFICIARY_LIST', 'demo/zptask05-list.png',
            'danh-sach.png', 'image/png', 89099, 'REJECTED', v_staff,
            'Danh sách đối tượng chưa có xác nhận của địa phương', now() - interval '2 days', now() - interval '3 days');

    INSERT INTO orders (order_code, user_id, order_type, status, visit_date, subtotal, discount_amount, total_amount,
                        contact_email, contact_phone, policy_accepted_at, created_at, created_by)
    VALUES ('ZPTASK06', v_customer, 'GROUP', 'APPROVED', v_today + 14, 18 * p_adult, 18 * p_adult - v_total, v_total,
            'customer@zoopass.test', '0901000004', now() - interval '4 days', now() - interval '4 days', v_customer)
    RETURNING id INTO v_order;
    INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, discount_percent, line_total)
    VALUES (v_order, t_adult, 'BENEFICIARY', 15, p_adult, 100, 0),
           (v_order, t_adult, 'SUPPORT_STAFF', 3, p_adult, 50, v_total);
    INSERT INTO group_bookings (order_id, group_policy_id, organization_name, contact_name, contact_phone,
                                total_visitors, deposit_amount, verification_status, reviewed_by, reviewed_at,
                                created_at, created_by)
    VALUES (v_order, pol_sw, 'Trường khuyết tật Thiên Ân', 'Thầy Phúc', '0901000004', 18, v_deposit, 'APPROVED',
            v_staff, now() - interval '1 day', now() - interval '4 days', v_customer)
    RETURNING id INTO v_booking;
    INSERT INTO verifications (uploaded_by, group_booking_id, order_id, document_type, file_url, original_file_name,
                               mime_type, file_size_bytes, status, reviewer_id, reviewed_at, created_at)
    VALUES (v_customer, v_booking, v_order, 'CONFIRMATION_LETTER', 'demo/zptask06-letter.png',
            'giay-xac-nhan.png', 'image/png', 65766, 'APPROVED', v_staff, now() - interval '1 day', now() - interval '4 days');

    -- Admin: one locked account to unlock
    UPDATE users SET is_active = FALSE, deleted_at = now() - interval '1 day' WHERE lower(email) = 'khach30@zoopass.test';

    RAISE NOTICE 'Demo tasks loaded';
END
$tasks$;

-- The ZPDEMOV documents above point at files that were never uploaded (opening one answered 404). Point them
-- at the sample images that DemoProofFiles copies into the upload folder, so staff can open every document.
UPDATE verifications
SET file_url           = 'demo/' || regexp_replace(file_url, '^verifications/(demo-v[0-9]+)-1\.pdf$', '\1-letter.png'),
    original_file_name = 'giay-xac-nhan.png',
    mime_type          = 'image/png',
    file_size_bytes    = 65766
WHERE file_url ~ '^verifications/demo-v[0-9]+-1\.pdf$';
UPDATE verifications
SET file_url           = 'demo/' || regexp_replace(file_url, '^verifications/(demo-v[0-9]+)-2\.jpg$', '\1-list.png'),
    original_file_name = 'danh-sach-doan.png',
    mime_type          = 'image/png',
    file_size_bytes    = 89099
WHERE file_url ~ '^verifications/demo-v[0-9]+-2\.jpg$';
