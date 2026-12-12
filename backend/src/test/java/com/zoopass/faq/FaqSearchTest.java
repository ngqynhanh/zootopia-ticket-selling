package com.zoopass.faq;

import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zoopass.support.IntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

/** Public FAQ search with PostgreSQL full-text search. */
@IntegrationTest
class FaqSearchTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void setUp() {
        jdbc.update("DELETE FROM faqs");
        jdbc.update("""
                INSERT INTO faqs (category, question, answer, display_order, is_published) VALUES
                ('RULE',   'Giờ mở cửa của Thảo Cầm Viên?', 'Mở cửa hằng ngày từ 7:00 đến 18:30.', 1, TRUE),
                ('TICKET', 'Trẻ em có cần mua vé không?', 'Trẻ em dưới 1 m được miễn vé cổng.', 1, TRUE),
                ('GROUP',  'Đoàn cần tối thiểu bao nhiêu người?', 'Đoàn từ 10 người trở lên được giá ưu đãi.', 1, TRUE),
                ('GROUP',  'Đoàn trường mầm non được giảm bao nhiêu?', 'Học sinh mầm non được giảm 40% vé cổng.', 2, TRUE),
                ('OTHER',  'Câu hỏi nháp về giờ mở cửa', 'Chưa xuất bản nên khách không được thấy.', 1, FALSE)
                """);
    }

    @Test
    void guestsListPublishedFaqsWithoutLogin() throws Exception {
        mockMvc.perform(get("/api/v1/faqs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(4))
                .andExpect(jsonPath("$.content[*].category", not(hasItem("OTHER"))));
    }

    @Test
    void fullTextSearchFindsTheMatchingQuestionFirst() throws Exception {
        mockMvc.perform(get("/api/v1/faqs").param("q", "giờ mở cửa"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].question").value("Giờ mở cửa của Thảo Cầm Viên?"));
        // Words of the answer count too, and the search ignores case and extra spaces
        mockMvc.perform(get("/api/v1/faqs").param("q", "  MIỄN   vé "))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].category").value("TICKET"));
    }

    @Test
    void unpublishedFaqsNeverAppear() throws Exception {
        mockMvc.perform(get("/api/v1/faqs").param("q", "nháp"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0));
    }

    @Test
    void filtersByCategoryInDisplayOrder() throws Exception {
        mockMvc.perform(get("/api/v1/faqs").param("category", "GROUP"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.content[*].category", everyItem(is("GROUP"))))
                .andExpect(jsonPath("$.content[0].question").value("Đoàn cần tối thiểu bao nhiêu người?"));
        mockMvc.perform(get("/api/v1/faqs").param("category", "GROUP").param("q", "mầm non"))
                .andExpect(jsonPath("$.totalElements").value(1));
    }

    @Test
    void pagesTheResults() throws Exception {
        mockMvc.perform(get("/api/v1/faqs").param("size", "3").param("page", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.from").value(4))
                .andExpect(jsonPath("$.to").value(4));
    }

    @Test
    void rejectsInvalidInput() throws Exception {
        mockMvc.perform(get("/api/v1/faqs").param("q", "a".repeat(FaqService.MAX_QUERY_LENGTH + 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.errors[0].field").value("q"));
        mockMvc.perform(get("/api/v1/faqs").param("category", "PRICE"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("category"));
        mockMvc.perform(get("/api/v1/faqs").param("size", "500"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("size"));
    }
}
