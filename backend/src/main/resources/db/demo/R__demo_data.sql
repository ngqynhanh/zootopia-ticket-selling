-- =====================================================================
-- ZooPass demo data. NOT part of the normal migrations: Flyway only runs this file when the
-- demo location is enabled, e.g. on Render / docker compose:
--   SPRING_FLYWAY_LOCATIONS=classpath:db/migration,classpath:db/demo
-- It is a repeatable migration (R__): it runs after the versioned ones, and the guard below makes it
-- do nothing when the demo orders already exist. database/seed-data.sql loads the same file with psql.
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
