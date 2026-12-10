-- =====================================================================
-- ZooPass demo data (week 5)
--
-- Run AFTER the backend has started once (Flyway creates the schema V1+ and the catalog in V3):
--   docker compose exec -T db psql -U zoopass -d zoopass --single-transaction -v ON_ERROR_STOP=1 < database/seed-data.sql
--
-- * Re-runnable: everything created here is deleted first (demo users end with @demo.zoopass.vn,
--   demo zones start with DEMO_, demo order codes contain a "D" after the date).
-- * Every demo account uses the password  ZooPass@2026  (BCrypt, strength 10).
-- * Dates are relative to now(), so the revenue report always shows the last ~5 months.
-- * Proof documents only exist as rows: downloading one returns 404 because no file is on disk.
-- * No BEGIN/COMMIT here: run it with --single-transaction (an error then leaves nothing behind).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Remove the previous demo data
-- ---------------------------------------------------------------------
-- Orders cascade to order_items, payments, tickets, group_bookings and their verifications.
DELETE FROM orders WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@demo.zoopass.vn');
DELETE FROM users WHERE email LIKE '%@demo.zoopass.vn';
DELETE FROM activities WHERE zone_id IN (SELECT id FROM zones WHERE code LIKE 'DEMO\_%');
DELETE FROM zones WHERE code LIKE 'DEMO\_%';
DELETE FROM promotions WHERE code IN ('ZOOHELLO', 'HE2026', 'GIADINH50K', 'TET2026');

-- ---------------------------------------------------------------------
-- 1. Users: 4 staff accounts + 30 customers
-- ---------------------------------------------------------------------
INSERT INTO users (email, password_hash, full_name, phone, date_of_birth, role, email_verified, is_active,
                   last_login_at, created_at, updated_at)
SELECT v.email, '$2a$10$wgSs0jmBNs/ejLzhZ60ZbO0T0fyi3.5UbY42zWScgsWi.soUFLGzm', v.full_name, v.phone,
       v.dob::date, v.role, TRUE, TRUE,
       now() - make_interval(days => v.days_ago / 3),
       now() - make_interval(days => v.days_ago),
       now() - make_interval(days => v.days_ago)
FROM (VALUES
    ('admin@demo.zoopass.vn',     'Trần Quốc Bảo',      '0903000001', '1985-03-12', 'ADMIN',    200),
    ('manager@demo.zoopass.vn',   'Lê Thị Thu Hà',      '0903000002', '1988-07-21', 'MANAGER',  200),
    ('staff1@demo.zoopass.vn',    'Phạm Minh Tuấn',     '0903000003', '1995-11-02', 'STAFF',    190),
    ('staff2@demo.zoopass.vn',    'Võ Ngọc Hân',        '0903000004', '1997-01-30', 'STAFF',    190),
    ('an.nguyen@demo.zoopass.vn',     'Nguyễn Văn An',      '0912000001', '1990-02-14', 'CUSTOMER', 180),
    ('binh.tran@demo.zoopass.vn',     'Trần Thị Bình',      '0912000002', '1992-05-03', 'CUSTOMER', 176),
    ('cuong.le@demo.zoopass.vn',      'Lê Hoàng Cường',     '0912000003', '1987-09-19', 'CUSTOMER', 170),
    ('dung.pham@demo.zoopass.vn',     'Phạm Thùy Dung',     '0912000004', '1999-12-08', 'CUSTOMER', 165),
    ('em.hoang@demo.zoopass.vn',      'Hoàng Gia Em',       '0912000005', '2001-04-25', 'CUSTOMER', 160),
    ('giang.vu@demo.zoopass.vn',      'Vũ Trường Giang',    '0912000006', '1994-06-11', 'CUSTOMER', 158),
    ('ha.dang@demo.zoopass.vn',       'Đặng Thu Hà',        '0912000007', '1996-08-30', 'CUSTOMER', 150),
    ('hieu.bui@demo.zoopass.vn',      'Bùi Trung Hiếu',     '0912000008', '1989-10-17', 'CUSTOMER', 147),
    ('khanh.do@demo.zoopass.vn',      'Đỗ Ngọc Khánh',      '0912000009', '1993-01-05', 'CUSTOMER', 140),
    ('lan.ho@demo.zoopass.vn',        'Hồ Thị Lan',         '0912000010', '1986-03-28', 'CUSTOMER', 138),
    ('long.ngo@demo.zoopass.vn',      'Ngô Thành Long',     '0912000011', '1998-07-07', 'CUSTOMER', 130),
    ('mai.duong@demo.zoopass.vn',     'Dương Tuyết Mai',    '0912000012', '2000-09-09', 'CUSTOMER', 126),
    ('nam.ly@demo.zoopass.vn',        'Lý Hoài Nam',        '0912000013', '1991-11-21', 'CUSTOMER', 120),
    ('ngoc.truong@demo.zoopass.vn',   'Trương Bảo Ngọc',    '0912000014', '1997-02-16', 'CUSTOMER', 115),
    ('phat.dinh@demo.zoopass.vn',     'Đinh Tấn Phát',      '0912000015', '1984-05-29', 'CUSTOMER', 110),
    ('phuong.mai@demo.zoopass.vn',    'Mai Thanh Phương',   '0912000016', '1995-08-13', 'CUSTOMER', 104),
    ('quan.ta@demo.zoopass.vn',       'Tạ Minh Quân',       '0912000017', '1999-10-01', 'CUSTOMER', 98),
    ('quynh.lam@demo.zoopass.vn',     'Lâm Như Quỳnh',      '0912000018', '2002-12-24', 'CUSTOMER', 92),
    ('son.cao@demo.zoopass.vn',       'Cao Hồng Sơn',       '0912000019', '1983-04-04', 'CUSTOMER', 85),
    ('tam.luu@demo.zoopass.vn',       'Lưu Minh Tâm',       '0912000020', '1990-06-18', 'CUSTOMER', 80),
    ('thao.phan@demo.zoopass.vn',     'Phan Phương Thảo',   '0912000021', '1996-09-27', 'CUSTOMER', 72),
    ('thinh.trinh@demo.zoopass.vn',   'Trịnh Quốc Thịnh',   '0912000022', '1992-01-12', 'CUSTOMER', 66),
    ('trang.kieu@demo.zoopass.vn',    'Kiều Thu Trang',     '0912000023', '1998-03-03', 'CUSTOMER', 60),
    ('tri.quach@demo.zoopass.vn',     'Quách Đức Trí',      '0912000024', '1988-05-15', 'CUSTOMER', 52),
    ('uyen.ton@demo.zoopass.vn',      'Tôn Nữ Phương Uyên', '0912000025', '2003-07-20', 'CUSTOMER', 45),
    ('viet.la@demo.zoopass.vn',       'La Quốc Việt',       '0912000026', '1994-09-08', 'CUSTOMER', 38),
    ('xuan.ung@demo.zoopass.vn',      'Ưng Thị Xuân',       '0912000027', '1987-11-11', 'CUSTOMER', 30),
    ('yen.chau@demo.zoopass.vn',      'Châu Hải Yến',       '0912000028', '2001-02-02', 'CUSTOMER', 21),
    ('maiamhoahong@demo.zoopass.vn',  'Mái ấm Hoa Hồng',    '0283000001', NULL,         'CUSTOMER', 60),
    ('truongmamnon.sen@demo.zoopass.vn', 'Trường Mầm non Hoa Sen', '0283000002', NULL,  'CUSTOMER', 50)
) AS v(email, full_name, phone, dob, role, days_ago);

-- ---------------------------------------------------------------------
-- 2. Zones and daily activities (the map and schedule pages)
-- ---------------------------------------------------------------------
INSERT INTO zones (code, name, zone_type, description, highlights, map_x, map_y) VALUES
    ('DEMO_GATE_NBK',     'Cổng chính Nguyễn Bỉnh Khiêm', 'GATE',       'Cổng chính, quầy vé và gửi xe.', 'Quầy vé, gửi xe máy', 12, 80),
    ('DEMO_GATE_NTMK',    'Cổng Nguyễn Thị Minh Khai',    'GATE',       'Cổng phụ phía đường Nguyễn Thị Minh Khai.', NULL, 88, 85),
    ('DEMO_BIG_CATS',     'Khu thú dữ',                   'ANIMAL',     'Hổ Bengal, sư tử, báo hoa mai.', 'Hổ trắng, sư tử châu Phi', 40, 30),
    ('DEMO_ELEPHANTS',    'Khu voi',                      'ANIMAL',     'Voi châu Á và khu tắm voi.', 'Giờ cho voi ăn 9:00', 55, 42),
    ('DEMO_PRIMATES',     'Khu linh trưởng',              'ANIMAL',     'Vượn, khỉ, đười ươi.', 'Đười ươi Borneo', 62, 22),
    ('DEMO_GIRAFFES',     'Khu hươu cao cổ',              'ANIMAL',     'Sàn quan sát cho hươu ăn.', 'Cho hươu ăn lá', 30, 55),
    ('DEMO_REPTILES',     'Nhà bò sát',                   'ANIMAL',     'Rắn, trăn, cá sấu, rùa.', 'Cá sấu nước ngọt', 70, 60),
    ('DEMO_ORCHIDS',      'Vườn lan',                     'PLANT',      'Hơn 100 loài lan và cây cảnh.', 'Lan rừng Việt Nam', 22, 35),
    ('DEMO_MUSEUM',       'Bảo tàng Lịch sử',             'HERITAGE',   'Công trình kiến trúc Pháp 1929.', NULL, 18, 62),
    ('DEMO_PLAYGROUND',   'Khu vui chơi thiếu nhi',       'PLAYGROUND', 'Xe lửa, xe điện và trò chơi cho bé.', 'Xe lửa vòng quanh vườn', 78, 40),
    ('DEMO_FOOD_COURT',   'Khu ẩm thực',                  'FOOD',       'Quầy ăn uống và nghỉ chân.', NULL, 48, 70);

INSERT INTO activities (zone_id, title, activity_type, description, start_time, end_time, days_of_week, weeks_of_month)
SELECT z.id, v.title, v.activity_type, v.description, v.start_time::time, v.end_time::time,
       v.days::smallint[], v.weeks::smallint[]
FROM (VALUES
    ('DEMO_ELEPHANTS',  'Cho voi ăn',                 'FEEDING',     'Xem nhân viên cho voi ăn và tắm voi.', '09:00', '09:30', '{1,2,3,4,5,6,7}', NULL),
    ('DEMO_BIG_CATS',   'Cho hổ, sư tử ăn',           'FEEDING',     'Giờ ăn của thú dữ.',                  '15:30', '16:00', '{1,2,3,4,5,6,7}', NULL),
    ('DEMO_GIRAFFES',   'Cho hươu cao cổ ăn',         'INTERACTION', 'Du khách cho hươu ăn lá tại sàn quan sát.', '10:00', '10:45', '{6,7}', NULL),
    ('DEMO_PRIMATES',   'Giờ ăn của đười ươi',        'FEEDING',     NULL,                                  '11:00', '11:20', '{1,2,3,4,5,6,7}', NULL),
    ('DEMO_REPTILES',   'Tìm hiểu về bò sát',         'SHOW',        'Nói chuyện chuyên đề cùng chuyên viên.', '14:00', '14:40', '{2,4,6}', NULL),
    ('DEMO_ORCHIDS',    'Hướng dẫn chăm sóc lan',     'EVENT',       'Workshop cuối tuần.',                 '08:30', '10:00', '{7}', '{1,3}'),
    ('DEMO_MUSEUM',     'Tham quan có thuyết minh',   'EVENT',       'Thuyết minh lịch sử Thảo Cầm Viên.',  '09:30', '10:30', '{6,7}', NULL),
    ('DEMO_PLAYGROUND', 'Idol Zoobiz',                'SHOW',        'Chương trình biểu diễn cho thiếu nhi.', '16:00', '17:00', '{7}', '{2,4}'),
    ('DEMO_ELEPHANTS',  'Gặp gỡ chuyên viên chăm sóc voi', 'INTERACTION', NULL,                           '14:30', '15:00', '{3,5}', NULL),
    ('DEMO_PRIMATES',   'Làm giàu môi trường sống',   'EVENT',       'Xem các trò chơi trí tuệ cho linh trưởng.', '13:00', '13:30', '{1,3,5}', NULL)
) AS v(zone_code, title, activity_type, description, start_time, end_time, days, weeks)
JOIN zones z ON z.code = v.zone_code;

-- ---------------------------------------------------------------------
-- 3. Promotions (one expired, one used up)
-- ---------------------------------------------------------------------
INSERT INTO promotions (code, description, discount_type, discount_value, max_discount, min_order_amount,
                        max_uses, used_count, valid_from, valid_to, is_active) VALUES
    ('ZOOHELLO',   'Giảm 10% cho đơn đầu tiên',            'PERCENT', 10,    50000, 100000, NULL, 0, now() - interval '200 days', now() + interval '200 days', TRUE),
    ('HE2026',     'Hè rực rỡ - giảm 15%',                 'PERCENT', 15,    80000, 200000, 500,  0, now() - interval '150 days', now() + interval '60 days',  TRUE),
    ('GIADINH50K', 'Giảm 50.000đ cho đơn gia đình',        'FIXED',   50000, NULL,  300000, 100,  100, now() - interval '120 days', now() + interval '30 days', TRUE),
    ('TET2026',    'Tết 2026 - giảm 20% (đã hết hạn)',     'PERCENT', 20,    100000, 0,     NULL, 0, now() - interval '330 days', now() - interval '300 days', FALSE);

-- ---------------------------------------------------------------------
-- 4. Individual orders, items, payments and e-tickets (40 orders)
-- ---------------------------------------------------------------------
DO $$
DECLARE
    customers  BIGINT[];
    owner      users%ROWTYPE;
    promo_id   BIGINT := (SELECT id FROM promotions WHERE code = 'ZOOHELLO');
    v_created    TIMESTAMPTZ;
    v_visit      DATE;
    v_status     TEXT;
    v_order   BIGINT;
    v_sub        NUMERIC(12,2);
    v_discount   NUMERIC(12,2);
    v_total      NUMERIC(12,2);
    v_entries    INTEGER;
    v_paid_at    TIMESTAMPTZ;
    v_expires    TIMESTAMPTZ;
    v_adults     INTEGER;
    v_children   INTEGER;
BEGIN
    SELECT array_agg(id ORDER BY id) INTO customers
    FROM users WHERE email LIKE '%@demo.zoopass.vn' AND role = 'CUSTOMER' AND date_of_birth IS NOT NULL;

    FOR i IN 1..40 LOOP
        SELECT * INTO owner FROM users WHERE id = customers[(i - 1) % array_length(customers, 1) + 1];
        -- Spread over the last ~150 days, newest orders last.
        v_created := date_trunc('minute', now()) - make_interval(days => 150 - (i * 37) % 150, hours => (i * 5) % 9);
        v_visit := (v_created AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + (i % 5);
        v_status := CASE
            WHEN i % 10 = 0 THEN 'CANCELLED'
            WHEN i % 10 = 5 THEN 'EXPIRED'
            WHEN v_visit < current_date THEN 'COMPLETED'
            ELSE 'PAID'
        END;

        INSERT INTO orders (order_code, user_id, order_type, status, visit_date, contact_email, contact_phone,
                            policy_accepted_at, payment_deadline, cancelled_at, cancel_reason, created_at, updated_at)
        VALUES ('ZP' || to_char(v_created AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYMMDD') || 'D' || lpad(i::text, 5, '0'),
                owner.id, 'INDIVIDUAL', v_status, v_visit, owner.email, owner.phone,
                v_created, v_created + interval '15 minutes',
                CASE WHEN v_status = 'CANCELLED' THEN v_created + interval '5 minutes' END,
                CASE WHEN v_status = 'CANCELLED' THEN 'Khách đổi lịch tham quan' END,
                v_created, v_created)
        RETURNING id INTO v_order;

        -- Gate tickets for everyone, plus a train ride or a combo for some orders.
        v_adults := 1 + i % 3;
        v_children := i % 3;
        INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, line_total, created_at, updated_at)
        SELECT v_order, t.id, 'ADULT', v_adults, t.price, v_adults * t.price, v_created, v_created
        FROM ticket_types t WHERE t.code = 'GATE_ADULT';
        IF v_children > 0 THEN
            INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, line_total, created_at, updated_at)
            SELECT v_order, t.id, 'CHILD', v_children, t.price, v_children * t.price, v_created, v_created
            FROM ticket_types t WHERE t.code = 'GATE_CHILD';
        END IF;
        IF i % 4 = 0 THEN
            INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, line_total, created_at, updated_at)
            SELECT v_order, t.id, 'GENERAL', v_adults + v_children, t.price, (v_adults + v_children) * t.price, v_created, v_created
            FROM ticket_types t WHERE t.code = 'TRAIN_ADULT';
        END IF;
        IF i % 7 = 3 THEN
            INSERT INTO order_items (order_id, combo_id, visitor_group, quantity, unit_price, line_total, created_at, updated_at)
            SELECT v_order, c.id, 'GENERAL', 2, c.price, 2 * c.price, v_created, v_created
            FROM combos c WHERE c.code = 'COMBO_0' || (1 + i % 9);
        END IF;

        SELECT sum(line_total) INTO v_sub FROM order_items oi WHERE oi.order_id = v_order;
        -- Every 6th order used the welcome code: 10%, at most 50 000.
        v_discount := CASE WHEN i % 6 = 0 AND v_sub >= 100000 THEN least(round(v_sub * 0.10, -3), 50000) ELSE 0 END;
        v_total := v_sub - v_discount;
        UPDATE orders SET subtotal = v_sub, discount_amount = v_discount, total_amount = v_total,
                          promotion_id = CASE WHEN v_discount > 0 THEN promo_id END
        WHERE id = v_order;

        IF v_status IN ('PAID', 'COMPLETED') THEN
            v_paid_at := v_created + make_interval(mins => 2 + i % 7);
            -- One failed attempt before the successful one, now and then.
            IF i % 8 = 1 THEN
                INSERT INTO payments (order_id, amount, method, purpose, status, transaction_ref, created_at, updated_at)
                VALUES (v_order, v_total, 'VNPAY', 'FULL', 'FAILED', 'SEEDF' || lpad(i::text, 6, '0'), v_created, v_created);
            END IF;
            INSERT INTO payments (order_id, amount, method, purpose, status, transaction_ref, gateway_txn_no,
                                  paid_at, created_at, updated_at)
            VALUES (v_order, v_total, 'VNPAY', 'FULL', 'SUCCESS', 'SEED' || lpad(i::text, 6, '0'),
                    (14000000 + i * 137)::text, v_paid_at, v_created, v_paid_at);
            UPDATE orders SET paid_amount = v_total, updated_at = v_paid_at WHERE id = v_order;

            -- One e-ticket per paid order. Entries: gate tickets x entries_per_unit, plus one per combo place.
            SELECT coalesce(sum(CASE WHEN t.category IN ('GATE', 'PASS') THEN oi.quantity * t.entries_per_unit
                                     WHEN oi.combo_id IS NOT NULL THEN oi.quantity ELSE 0 END), 0)
            INTO v_entries
            FROM order_items oi LEFT JOIN ticket_types t ON t.id = oi.ticket_type_id
            WHERE oi.order_id = v_order;
            -- 30 days after issue, but never before the end of the visit day (zoo time).
            v_expires := greatest(v_paid_at + interval '30 days',
                                ((v_visit + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'));
            INSERT INTO tickets (order_id, qr_token, holder_name, total_entries, used_entries, status, valid_from,
                                 expires_at, issued_at, created_at, updated_at)
            VALUES (v_order, 'demo-' || md5('ticket' || i), owner.full_name, v_entries,
                    CASE WHEN v_status = 'COMPLETED' THEN v_entries ELSE 0 END,
                    CASE WHEN v_status = 'COMPLETED' THEN 'USED' ELSE 'ACTIVE' END,
                    v_visit, v_expires, v_paid_at, v_paid_at, v_paid_at);
        ELSIF v_status = 'EXPIRED' THEN
            INSERT INTO payments (order_id, amount, method, purpose, status, transaction_ref, created_at, updated_at)
            VALUES (v_order, v_total, 'VNPAY', 'FULL', 'CANCELLED', 'SEEDX' || lpad(i::text, 6, '0'), v_created, v_created);
        END IF;
    END LOOP;
END $$;


-- ---------------------------------------------------------------------
-- 5. Group bookings: one of each state of the group flow (7 orders)
-- ---------------------------------------------------------------------
DO $$
DECLARE
    g          RECORD;
    owner      users%ROWTYPE;
    staff_id   BIGINT := (SELECT id FROM users WHERE email = 'staff1@demo.zoopass.vn');
    v_created    TIMESTAMPTZ;
    v_order   BIGINT;
    v_booking BIGINT;
    v_total      NUMERIC(12,2);
    v_deposit    NUMERIC(12,2);
    v_paid       NUMERIC(12,2);
    v_paid_at    TIMESTAMPTZ;
    v_entries    INTEGER;
    n          INTEGER := 0;
BEGIN
    FOR g IN SELECT * FROM (VALUES
        -- owner email, category, order status, verification, visitors, guides, days ago created, visit in days
        ('maiamhoahong@demo.zoopass.vn',     'SOCIAL_WELFARE',      'PENDING_VERIFICATION', 'PENDING',      25, 0, 2,  12),
        ('maiamhoahong@demo.zoopass.vn',     'SOCIAL_WELFARE',      'REJECTED',             'REJECTED',     30, 1, 6,  15),
        ('son.cao@demo.zoopass.vn',          'REVOLUTIONARY_MERIT', 'APPROVED',             'APPROVED',     12, 0, 4,  9),
        ('tam.luu@demo.zoopass.vn',          'STANDARD',            'AWAITING_DEPOSIT',     'NOT_REQUIRED', 45, 1, 1,  20),
        ('truongmamnon.sen@demo.zoopass.vn', 'PRESCHOOL',           'CONFIRMED',            'NOT_REQUIRED', 32, 1, 10, 6),
        ('hieu.bui@demo.zoopass.vn',         'STANDARD',            'COMPLETED',            'NOT_REQUIRED', 60, 2, 70, -55),
        ('maiamhoahong@demo.zoopass.vn',     'SOCIAL_WELFARE',      'CONFIRMED',            'APPROVED',     20, 0, 20, 3)
    ) AS v(email, category, status, verification, visitors, guides, days_ago, visit_in)
    LOOP
        n := n + 1;
        SELECT * INTO owner FROM users WHERE email = g.email;
        v_created := date_trunc('minute', now()) - make_interval(days => g.days_ago, hours => n);

        INSERT INTO orders (order_code, user_id, order_type, status, visit_date, contact_email, contact_phone,
                            policy_accepted_at, note, created_at, updated_at)
        VALUES ('ZG' || to_char(v_created AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYMMDD') || 'D' || lpad(n::text, 5, '0'),
                owner.id, 'GROUP', g.status, current_date + g.visit_in, owner.email, owner.phone,
                v_created, 'Đoàn tham quan - dữ liệu demo', v_created, v_created)
        RETURNING id INTO v_order;

        -- Lines priced with the group policy of each category (see group_policies in V3).
        IF g.category = 'STANDARD' THEN
            INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, discount_percent, line_total)
            SELECT v_order, id, 'GENERAL', g.visitors, price, 10, g.visitors * price * 0.9 FROM ticket_types WHERE code = 'GATE_ADULT';
        ELSIF g.category = 'PRESCHOOL' THEN
            -- 30 pupils at -40%, 2 teachers free (one free adult per 10 pupils).
            INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, discount_percent, line_total)
            SELECT v_order, id, 'STUDENT', g.visitors - 2, price, 40, (g.visitors - 2) * price * 0.6 FROM ticket_types WHERE code = 'GATE_CHILD';
            INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, discount_percent, line_total)
            SELECT v_order, id, 'TEACHER', 2, price, 100, 0 FROM ticket_types WHERE code = 'GATE_ADULT';
        ELSIF g.category = 'SOCIAL_WELFARE' THEN
            -- Beneficiaries free, support staff -50%.
            INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, discount_percent, line_total)
            SELECT v_order, id, 'BENEFICIARY', g.visitors - 3, price, 100, 0 FROM ticket_types WHERE code = 'GATE_CHILD';
            INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, discount_percent, line_total)
            SELECT v_order, id, 'SUPPORT_STAFF', 3, price, 50, 3 * price * 0.5 FROM ticket_types WHERE code = 'GATE_ADULT';
        ELSE
            -- Revolutionary merit: gate free; the train ride is paid.
            INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, discount_percent, line_total)
            SELECT v_order, id, 'BENEFICIARY', g.visitors, price, 100, 0 FROM ticket_types WHERE code = 'GATE_ADULT';
            INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, discount_percent, line_total)
            SELECT v_order, id, 'GENERAL', g.visitors, price, 0, g.visitors * price FROM ticket_types WHERE code = 'TRAIN_ADULT';
        END IF;
        IF g.guides > 0 THEN
            INSERT INTO order_items (order_id, ticket_type_id, visitor_group, quantity, unit_price, line_total)
            SELECT v_order, id, 'GENERAL', g.guides, price, g.guides * price FROM ticket_types WHERE code = 'GUIDE_VI';
        END IF;

        SELECT sum(line_total) INTO v_total FROM order_items oi WHERE oi.order_id = v_order;
        v_deposit := round(v_total * 0.30, -3);
        UPDATE orders SET subtotal = v_total, total_amount = v_total WHERE id = v_order;

        INSERT INTO group_bookings (order_id, group_policy_id, organization_name, organization_address, contact_name,
                                    contact_phone, total_visitors, guide_count, guide_language, deposit_amount,
                                    verification_status, reviewed_by, reviewed_at, reject_reason, created_at, updated_at)
        VALUES (v_order, (SELECT id FROM group_policies WHERE group_category = g.category), owner.full_name,
                '2 Nguyễn Bỉnh Khiêm, Bến Nghé, Quận 1, TP.HCM', owner.full_name, owner.phone, g.visitors,
                g.guides, CASE WHEN g.guides > 0 THEN 'VI' END, v_deposit, g.verification,
                CASE WHEN g.verification IN ('APPROVED', 'REJECTED') THEN staff_id END,
                CASE WHEN g.verification IN ('APPROVED', 'REJECTED') THEN v_created + interval '1 day' END,
                CASE WHEN g.verification = 'REJECTED' THEN 'Danh sách đối tượng chưa có xác nhận của địa phương' END,
                v_created, v_created)
        RETURNING id INTO v_booking;

        -- Proof documents for the categories that need them.
        IF g.verification <> 'NOT_REQUIRED' THEN
            INSERT INTO verifications (uploaded_by, group_booking_id, order_id, document_type, file_url,
                                       original_file_name, mime_type, file_size_bytes, status, reviewer_id,
                                       reviewer_note, reviewed_at, created_at, updated_at)
            VALUES
                (owner.id, v_booking, v_order,
                 CASE WHEN g.category = 'REVOLUTIONARY_MERIT' THEN 'MERIT_CERTIFICATE' ELSE 'CONFIRMATION_LETTER' END,
                 'verifications/demo-' || v_booking || '-1.pdf', 'Giay-xac-nhan.pdf', 'application/pdf', 284311,
                 CASE g.verification WHEN 'PENDING' THEN 'PENDING' ELSE 'APPROVED' END,
                 CASE WHEN g.verification <> 'PENDING' THEN staff_id END,
                 CASE WHEN g.verification <> 'PENDING' THEN 'Giấy tờ hợp lệ' END,
                 CASE WHEN g.verification <> 'PENDING' THEN v_created + interval '1 day' END, v_created, v_created),
                (owner.id, v_booking, v_order, 'BENEFICIARY_LIST',
                 'verifications/demo-' || v_booking || '-2.jpg', 'Danh-sach-doan.jpg', 'image/jpeg', 1048576,
                 CASE g.verification WHEN 'PENDING' THEN 'PENDING' WHEN 'REJECTED' THEN 'REJECTED' ELSE 'APPROVED' END,
                 CASE WHEN g.verification <> 'PENDING' THEN staff_id END,
                 CASE g.verification WHEN 'REJECTED' THEN 'Ảnh mờ, thiếu dấu xác nhận'
                                     WHEN 'APPROVED' THEN 'Đã đối chiếu danh sách' END,
                 CASE WHEN g.verification <> 'PENDING' THEN v_created + interval '1 day' END, v_created, v_created);
        END IF;

        -- Payments: deposit for CONFIRMED, deposit + remaining for COMPLETED.
        v_paid := 0;
        IF g.status IN ('CONFIRMED', 'COMPLETED') THEN
            v_paid_at := v_created + interval '2 days';
            INSERT INTO payments (order_id, amount, method, purpose, status, transaction_ref, gateway_txn_no, paid_at, created_at, updated_at)
            VALUES (v_order, v_deposit, 'VNPAY', 'DEPOSIT', 'SUCCESS', 'SEEDG' || lpad(n::text, 5, '0') || 'D',
                    (15000000 + n)::text, v_paid_at, v_paid_at, v_paid_at);
            v_paid := v_deposit;
        END IF;
        IF g.status = 'COMPLETED' THEN
            INSERT INTO payments (order_id, amount, method, purpose, status, transaction_ref, gateway_txn_no, paid_at, created_at, updated_at)
            VALUES (v_order, v_total - v_deposit, 'VNPAY', 'REMAINING', 'SUCCESS', 'SEEDG' || lpad(n::text, 5, '0') || 'R',
                    (15100000 + n)::text, v_paid_at + interval '7 days', v_paid_at + interval '7 days', v_paid_at + interval '7 days');
            v_paid := v_total;
        END IF;
        UPDATE orders SET paid_amount = v_paid WHERE id = v_order;

        -- Group e-ticket once the deposit is paid. Guides and the train add no entries.
        IF g.status IN ('CONFIRMED', 'COMPLETED') THEN
            SELECT sum(oi.quantity * t.entries_per_unit) INTO v_entries
            FROM order_items oi JOIN ticket_types t ON t.id = oi.ticket_type_id
            WHERE oi.order_id = v_order AND t.category = 'GATE';
            INSERT INTO tickets (order_id, qr_token, holder_name, total_entries, used_entries, status, valid_from,
                                 expires_at, issued_at, created_at, updated_at)
            VALUES (v_order, 'demo-' || md5('group' || n), owner.full_name, v_entries,
                    CASE WHEN g.status = 'COMPLETED' THEN v_entries ELSE 0 END,
                    CASE WHEN g.status = 'COMPLETED' THEN 'USED' ELSE 'ACTIVE' END,
                    current_date + g.visit_in,
                    greatest(v_paid_at + interval '30 days',
                             ((current_date + g.visit_in + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')),
                    v_paid_at, v_paid_at, v_paid_at);
        END IF;
    END LOOP;
END $$;
