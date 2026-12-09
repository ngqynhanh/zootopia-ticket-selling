package com.zoopass.checkin;

/** The zoo's entrances (values of {@code ck_check_ins_gate}). */
public enum Gate {
    NBK_MAIN("Cổng chính Nguyễn Bỉnh Khiêm"),
    NBK_SIDE("Cổng phụ Nguyễn Bỉnh Khiêm"),
    NTMK("Cổng Nguyễn Thị Minh Khai");

    private final String label;

    Gate(String label) {
        this.label = label;
    }

    public String label() {
        return label;
    }
}
