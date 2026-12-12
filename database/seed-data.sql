-- =====================================================================
-- ZooPass demo data, loaded by hand with psql (the backend can also load it itself:
-- set SPRING_FLYWAY_LOCATIONS=classpath:db/migration,classpath:db/demo, see docs/DEPLOYMENT.md).
-- Run ONCE on a database that Flyway has already migrated (start the backend once first),
-- from the project folder:
--   psql "<database url>" -f database/seed-data.sql
--
-- Adds about 410 records: demo accounts for every role, 30 customers, zones, activities, animals,
-- FAQs, promotions, 45 individual orders and 11 group bookings (5 with proof documents to review) with their
-- items, payments, e-tickets and gate scans,
-- spread over two months so the revenue dashboard has data. Safe to run twice.
-- The data itself is in backend/src/main/resources/db/demo/R__demo_data.sql.
-- =====================================================================

-- The file is UTF-8 (Vietnamese text); psql on Windows would otherwise read it as WIN1252
\encoding UTF8
BEGIN;
\ir ../backend/src/main/resources/db/demo/R__demo_data.sql
COMMIT;

-- Record counts after loading (for the report)
SELECT 'users' AS table_name, count(*) FROM users
UNION ALL SELECT 'orders', count(*) FROM orders
UNION ALL SELECT 'order_items', count(*) FROM order_items
UNION ALL SELECT 'group_bookings', count(*) FROM group_bookings
UNION ALL SELECT 'payments', count(*) FROM payments
UNION ALL SELECT 'tickets', count(*) FROM tickets
UNION ALL SELECT 'check_ins', count(*) FROM check_ins
UNION ALL SELECT 'zones', count(*) FROM zones
UNION ALL SELECT 'activities', count(*) FROM activities
UNION ALL SELECT 'animals', count(*) FROM animals
UNION ALL SELECT 'faqs', count(*) FROM faqs;
