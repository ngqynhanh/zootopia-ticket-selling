package com.zoopass.config;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * The demo data (db/demo) contains proof documents stored under {@code demo/...}. This puts the matching sample
 * image into the upload folder when it is missing, so staff can open them in the review queue. It runs on every
 * start because free hosting loses the upload folder on restart; without demo data it does nothing.
 */
@Component
public class DemoProofFiles implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoProofFiles.class);

    private final JdbcTemplate jdbc;
    private final Path root;

    public DemoProofFiles(JdbcTemplate jdbc, AppProperties properties) {
        this.jdbc = jdbc;
        this.root = Path.of(properties.storage().uploadDir()).toAbsolutePath().normalize();
    }

    @Override
    public void run(ApplicationArguments args) {
        List<String> keys = jdbc.queryForList(
                "SELECT DISTINCT file_url FROM verifications WHERE file_url LIKE 'demo/%'", String.class);
        for (String key : keys) {
            Path target = root.resolve(key).normalize();
            if (!target.startsWith(root) || Files.exists(target)) {
                continue;
            }
            String sample = key.contains("list") ? "demo/proof-beneficiary-list.png" : "demo/proof-confirmation-letter.png";
            try (InputStream in = new ClassPathResource(sample).getInputStream()) {
                Files.createDirectories(target.getParent());
                Files.copy(in, target);
            } catch (IOException ex) {
                log.warn("Cannot create demo proof file {}: {}", key, ex.getMessage());
            }
        }
    }
}
