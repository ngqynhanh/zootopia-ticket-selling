-- =====================================================================
-- Week 4: gate check-in.
-- Every QR scan at a gate admits 1-4 people and is recorded here; the
-- ticket's used_entries is the sum of its check-ins.
-- (V4 was reserved for the orders module, which needed no new table.)
-- =====================================================================

CREATE TABLE check_ins (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ticket_id     BIGINT      NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
    staff_id      BIGINT REFERENCES users (id) ON DELETE SET NULL,
    people_count  SMALLINT    NOT NULL,
    gate          VARCHAR(20) NOT NULL,
    scanned_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- One scan admits at most 4 people (Saigon Zoo e-ticket rule).
    CONSTRAINT ck_check_ins_people CHECK (people_count BETWEEN 1 AND 4),
    -- The zoo's three entrances: main and side gates on Nguyen Binh Khiem,
    -- and the Nguyen Thi Minh Khai gate.
    CONSTRAINT ck_check_ins_gate CHECK (gate IN ('NBK_MAIN', 'NBK_SIDE', 'NTMK'))
);
CREATE INDEX ix_check_ins_ticket ON check_ins (ticket_id);
CREATE INDEX ix_check_ins_staff ON check_ins (staff_id);
CREATE INDEX ix_check_ins_scanned ON check_ins (scanned_at);

COMMENT ON TABLE check_ins IS 'One row per QR scan at a gate; staff_id is the scanning employee';
