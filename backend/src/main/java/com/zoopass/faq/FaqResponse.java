package com.zoopass.faq;

/**
 * A FAQ as returned to clients.
 *
 * @param id       FAQ id
 * @param category topic
 * @param question the question
 * @param answer   the answer
 */
public record FaqResponse(Long id, FaqCategory category, String question, String answer) {

    static FaqResponse from(Faq faq) {
        return new FaqResponse(faq.getId(), faq.getCategory(), faq.getQuestion(), faq.getAnswer());
    }
}
