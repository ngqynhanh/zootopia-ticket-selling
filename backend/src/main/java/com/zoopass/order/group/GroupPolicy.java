package com.zoopass.order.group;

import com.zoopass.common.entity.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.math.BigDecimal;

/**
 * Discount and deposit rules of one group category (table {@code group_policies}, seeded by V3).
 * Read-only here; the numbers live in the database so the zoo can change them without a release.
 */
@Entity
@Table(name = "group_policies")
public class GroupPolicy extends BaseEntity {

    @Enumerated(EnumType.STRING)
    @Column(name = "group_category", nullable = false, unique = true, length = 30)
    private GroupCategory groupCategory;

    @Column(nullable = false, length = 150)
    private String name;

    @Column(name = "min_group_size", nullable = false)
    private short minGroupSize;

    @Column(name = "visitor_discount_percent", nullable = false, precision = 5, scale = 2)
    private BigDecimal visitorDiscountPercent;

    @Column(name = "beneficiary_discount_percent", nullable = false, precision = 5, scale = 2)
    private BigDecimal beneficiaryDiscountPercent;

    @Column(name = "staff_discount_percent", nullable = false, precision = 5, scale = 2)
    private BigDecimal staffDiscountPercent;

    @Column(name = "train_discount_percent", nullable = false, precision = 5, scale = 2)
    private BigDecimal trainDiscountPercent;

    /** "One free adult for every N students" (preschool groups); null when the policy has no such rule. */
    @Column(name = "free_adult_per_students")
    private Short freeAdultPerStudents;

    @Column(name = "requires_verification", nullable = false)
    private boolean requiresVerification;

    @Column(name = "deposit_percent", nullable = false, precision = 5, scale = 2)
    private BigDecimal depositPercent;

    @Column(name = "is_active", nullable = false)
    private boolean active;

    protected GroupPolicy() {
        // for JPA
    }

    public GroupCategory getGroupCategory() {
        return groupCategory;
    }

    public String getName() {
        return name;
    }

    public short getMinGroupSize() {
        return minGroupSize;
    }

    public BigDecimal getVisitorDiscountPercent() {
        return visitorDiscountPercent;
    }

    public BigDecimal getBeneficiaryDiscountPercent() {
        return beneficiaryDiscountPercent;
    }

    public BigDecimal getStaffDiscountPercent() {
        return staffDiscountPercent;
    }

    public BigDecimal getTrainDiscountPercent() {
        return trainDiscountPercent;
    }

    public Short getFreeAdultPerStudents() {
        return freeAdultPerStudents;
    }

    public boolean isRequiresVerification() {
        return requiresVerification;
    }

    public BigDecimal getDepositPercent() {
        return depositPercent;
    }

    public boolean isActive() {
        return active;
    }
}
