-- =====================================================================
-- V6: week 4 tables from the original design (first commit e06fc07)
--   * faqs                  FAQ with full-text search
--   * animals               animals living in each zone
--   * notifications         in-app notifications per user
--   * user_saved_activities "My visit plan" (user <-> activity, per day)
-- =====================================================================

CREATE TABLE animals (
    id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    zone_id              BIGINT       NOT NULL REFERENCES zones (id) ON DELETE RESTRICT,
    common_name          VARCHAR(120) NOT NULL,
    scientific_name      VARCHAR(150),
    conservation_status  VARCHAR(5),
    description          TEXT,
    image_url            VARCHAR(500),
    is_active            BOOLEAN      NOT NULL DEFAULT TRUE,
    deleted_at           TIMESTAMPTZ,
    created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by           BIGINT REFERENCES users (id) ON DELETE SET NULL,
    updated_by           BIGINT REFERENCES users (id) ON DELETE SET NULL,
    -- IUCN Red List categories
    CONSTRAINT ck_animals_iucn CHECK (conservation_status IS NULL
        OR conservation_status IN ('LC', 'NT', 'VU', 'EN', 'CR', 'EW', 'EX', 'DD', 'NE'))
);
CREATE INDEX ix_animals_zone ON animals (zone_id);

CREATE TABLE faqs (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    category       VARCHAR(30)  NOT NULL,
    question       VARCHAR(300) NOT NULL,
    answer         TEXT         NOT NULL,
    display_order  SMALLINT     NOT NULL DEFAULT 0,
    is_published   BOOLEAN      NOT NULL DEFAULT TRUE,
    -- Full-text search over question + answer ('simple' config: Vietnamese has no built-in stemmer).
    search_vector  TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('simple', coalesce(question, '') || ' ' || coalesce(answer, ''))) STORED,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by     BIGINT REFERENCES users (id) ON DELETE SET NULL,
    updated_by     BIGINT REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT ck_faqs_category CHECK (category IN ('TICKET', 'SERVICE', 'GROUP', 'RULE', 'DIRECTION', 'OTHER'))
);
CREATE INDEX ix_faqs_category_order ON faqs (category, display_order);
CREATE INDEX ix_faqs_search ON faqs USING GIN (search_vector);

-- "My visit plan": activities a user saved for a given day.
CREATE TABLE user_saved_activities (
    user_id      BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    activity_id  BIGINT      NOT NULL REFERENCES activities (id) ON DELETE CASCADE,
    plan_date    DATE        NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, activity_id, plan_date)
);
CREATE INDEX ix_user_saved_activities_activity ON user_saved_activities (activity_id);

CREATE TABLE notifications (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    type        VARCHAR(30)  NOT NULL,
    title       VARCHAR(150) NOT NULL,
    content     VARCHAR(1000),
    link        VARCHAR(300),
    is_read     BOOLEAN      NOT NULL DEFAULT FALSE,
    read_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT ck_notifications_type CHECK (type IN (
        'ORDER', 'PAYMENT', 'VERIFICATION', 'TICKET', 'REMINDER', 'SYSTEM')),
    CONSTRAINT ck_notifications_read CHECK (NOT is_read OR read_at IS NOT NULL)
);
CREATE INDEX ix_notifications_user_unread ON notifications (user_id, is_read, created_at DESC);

CREATE TRIGGER trg_animals_updated_at BEFORE UPDATE ON animals FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_faqs_updated_at BEFORE UPDATE ON faqs FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMENT ON TABLE faqs IS 'FAQ; search_vector is generated from question + answer for full-text search';
COMMENT ON TABLE user_saved_activities IS 'Junction: activities a user plans to see on plan_date';
