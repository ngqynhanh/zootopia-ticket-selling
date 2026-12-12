package com.zoopass.faq;

import com.zoopass.common.dto.PageResponse;
import com.zoopass.common.exception.FieldValidationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Public FAQ search. */
@Service
public class FaqService {

    /** Longest accepted search text; longer input is almost certainly not a question. */
    public static final int MAX_QUERY_LENGTH = 100;

    private final FaqRepository repository;

    public FaqService(FaqRepository repository) {
        this.repository = repository;
    }

    /**
     * Searches the published FAQs.
     *
     * @param query    the visitor's words; blank means "no text filter"
     * @param category optional category
     * @param page     zero-based page
     * @param size     page size (validated by the controller)
     * @return the matching FAQs, best matches first when a query is given
     * @throws FieldValidationException if the query is longer than {@value #MAX_QUERY_LENGTH} characters
     */
    @Transactional(readOnly = true)
    public PageResponse<FaqResponse> search(String query, FaqCategory category, int page, int size) {
        String text = query == null ? null : query.trim().replaceAll("\\s+", " ");
        if (text != null && text.isEmpty()) {
            text = null;
        }
        if (text != null && text.length() > MAX_QUERY_LENGTH) {
            throw new FieldValidationException("q", "Từ khoá tìm kiếm tối đa " + MAX_QUERY_LENGTH + " ký tự");
        }
        return PageResponse.of(
                repository.searchPublished(category == null ? null : category.name(), text, PageRequest.of(page, size)),
                FaqResponse::from);
    }
}
