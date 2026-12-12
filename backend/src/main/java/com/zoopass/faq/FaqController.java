package com.zoopass.faq;

import com.zoopass.common.dto.PageResponse;
import com.zoopass.common.web.PageRequests;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.Set;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Public FAQ search (no login needed). */
@RestController
@RequestMapping("/api/v1/faqs")
@Tag(name = "FAQs", description = "Frequently asked questions with full-text search")
public class FaqController {

    private final FaqService faqService;

    public FaqController(FaqService faqService) {
        this.faqService = faqService;
    }

    @Operation(summary = "Search published FAQs. q: words to find in the question or answer (full-text, best "
            + "matches first); category: TICKET, SERVICE, GROUP, RULE, DIRECTION or OTHER")
    @GetMapping
    public PageResponse<FaqResponse> search(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) FaqCategory category,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        // Validates page and size; the order is fixed by the search itself, so no sort fields are allowed.
        Pageable pageable = PageRequests.of(page, size, null, Set.of(), Sort.unsorted());
        return faqService.search(q, category, pageable.getPageNumber(), pageable.getPageSize());
    }
}
