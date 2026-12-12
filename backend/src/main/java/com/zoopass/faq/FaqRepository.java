package com.zoopass.faq;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Data access for {@link Faq}. */
public interface FaqRepository extends JpaRepository<Faq, Long> {

    /**
     * Published FAQs, optionally of one category, optionally matching a full-text query.
     *
     * <p>{@code plainto_tsquery} turns the user's words into "word1 AND word2 ...", so no query syntax has to be
     * escaped; the {@code simple} configuration matches {@code search_vector} (PostgreSQL has no Vietnamese
     * stemmer). The GIN index {@code ix_faqs_search} serves the {@code @@} match. With a query, the best
     * matches ({@code ts_rank}) come first; without one, the display order of each category.
     * Parameters are always bound, never concatenated into the SQL.
     *
     * @param category category name, or {@code null} for all
     * @param query    the user's words, or {@code null} for no text filter
     * @param pageable page and size; any sort in it is ignored (the order is fixed above)
     */
    @Query(value = """
            SELECT f.* FROM faqs f
            WHERE f.is_published
              AND (CAST(:category AS varchar) IS NULL OR f.category = CAST(:category AS varchar))
              AND (CAST(:query AS text) IS NULL OR f.search_vector @@ plainto_tsquery('simple', CAST(:query AS text)))
            ORDER BY CASE WHEN CAST(:query AS text) IS NULL THEN 0
                          ELSE ts_rank(f.search_vector, plainto_tsquery('simple', CAST(:query AS text))) END DESC,
                     f.category, f.display_order, f.id""",
            countQuery = """
            SELECT count(*) FROM faqs f
            WHERE f.is_published
              AND (CAST(:category AS varchar) IS NULL OR f.category = CAST(:category AS varchar))
              AND (CAST(:query AS text) IS NULL OR f.search_vector @@ plainto_tsquery('simple', CAST(:query AS text)))""",
            nativeQuery = true)
    Page<Faq> searchPublished(@Param("category") String category, @Param("query") String query, Pageable pageable);
}
