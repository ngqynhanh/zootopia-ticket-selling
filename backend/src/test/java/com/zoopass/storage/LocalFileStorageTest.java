package com.zoopass.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zoopass.common.exception.ResourceNotFoundException;
import com.zoopass.config.AppProperties;
import java.io.ByteArrayInputStream;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class LocalFileStorageTest {

    @TempDir
    Path tempDir;

    @Test
    void storesLoadsAndDeletesUnderARandomName() throws Exception {
        LocalFileStorage storage = storage();
        String key = storage.store("verifications", "pdf", new ByteArrayInputStream("%PDF-1.7".getBytes()));

        assertThat(key).matches("verifications/[0-9a-f-]{36}\\.pdf");
        assertThat(storage.load(key).getContentAsByteArray()).isEqualTo("%PDF-1.7".getBytes());

        storage.delete(key);
        assertThatThrownBy(() -> storage.load(key)).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void refusesPathTraversal() {
        LocalFileStorage storage = storage();
        assertThatThrownBy(() -> storage.load("../../secret.txt")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> storage.store("../x", "pdf", new ByteArrayInputStream(new byte[1])))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private LocalFileStorage storage() {
        return new LocalFileStorage(new AppProperties(null, null, null, null, null,
                new AppProperties.Storage(tempDir.toString())));
    }
}
