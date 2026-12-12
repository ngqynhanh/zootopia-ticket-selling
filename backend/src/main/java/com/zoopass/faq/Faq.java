package com.zoopass.faq;

import com.zoopass.common.entity.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

/**
 * A frequently asked question shown to visitors.
 *
 * <p>The table also has a {@code search_vector} column that PostgreSQL generates from the question and
 * the answer. It is deliberately not mapped: the database computes it, Hibernate must never write it,
 * and searches use it only inside the native query of {@link FaqRepository}.
 */
@Entity
@Table(name = "faqs")
public class Faq extends BaseEntity {

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private FaqCategory category;

    @Column(nullable = false, length = 300)
    private String question;

    @Column(nullable = false, columnDefinition = "text")
    private String answer;

    @Column(name = "display_order", nullable = false)
    private short displayOrder;

    @Column(name = "is_published", nullable = false)
    private boolean published = true;

    protected Faq() {
        // for JPA
    }

    public FaqCategory getCategory() {
        return category;
    }

    public String getQuestion() {
        return question;
    }

    public String getAnswer() {
        return answer;
    }

    public short getDisplayOrder() {
        return displayOrder;
    }

    public boolean isPublished() {
        return published;
    }
}
