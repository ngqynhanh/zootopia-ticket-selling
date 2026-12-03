package com.zoopass.catalog;

import java.math.BigDecimal;
import java.math.RoundingMode;

public enum GroupCategory {
    SCHOOL {
        BigDecimal rate(int visitors) { return new BigDecimal("0.20"); }
    },
    TRAVEL_AGENCY {
        BigDecimal rate(int visitors) { return new BigDecimal(visitors >= 100 ? "0.15" : "0.10"); }
    },
    ENTERPRISE {
        BigDecimal rate(int visitors) { return new BigDecimal(visitors >= 100 ? "0.12" : "0.05"); }
    };

    abstract BigDecimal rate(int visitors);

    public BigDecimal discount(BigDecimal subtotal, int visitors) {
        return subtotal.multiply(rate(visitors)).setScale(2, RoundingMode.HALF_UP);
    }
}
