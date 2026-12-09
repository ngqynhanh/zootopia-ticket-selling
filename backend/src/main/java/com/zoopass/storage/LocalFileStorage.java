package com.zoopass.storage;

import com.zoopass.common.exception.ResourceNotFoundException;
import com.zoopass.config.AppProperties;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.core.io.PathResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;

/**
 * Keeps files on the server's disk under {@code app.storage.upload-dir} (a Docker volume in production).
 *
 * <p>The directory is not served as static content. Every download goes through an endpoint that checks
 * who is asking, because proof documents (ID cards, beneficiary lists) contain personal data.
 */
@Service
public class LocalFileStorage implements FileStorage {

    private static final Pattern SAFE_SEGMENT = Pattern.compile("[a-z0-9-]{1,40}");

    private final Path root;

    public LocalFileStorage(AppProperties properties) {
        this.root = Path.of(properties.storage().uploadDir()).toAbsolutePath().normalize();
        try {
            Files.createDirectories(root);
        } catch (IOException ex) {
            throw new UncheckedIOException("Cannot create upload directory " + root, ex);
        }
    }

    @Override
    public String store(String folder, String extension, InputStream content) {
        if (!SAFE_SEGMENT.matcher(folder).matches() || !SAFE_SEGMENT.matcher(extension).matches()) {
            throw new IllegalArgumentException("Invalid folder or extension");
        }
        String key = folder + "/" + UUID.randomUUID() + "." + extension;
        Path target = resolve(key);
        try {
            Files.createDirectories(target.getParent());
            Files.copy(content, target);
        } catch (IOException ex) {
            throw new UncheckedIOException("Cannot store file " + key, ex);
        }
        return key;
    }

    @Override
    public Resource load(String key) {
        Path path = resolve(key);
        if (!Files.isRegularFile(path)) {
            throw new ResourceNotFoundException("file", key);
        }
        return new PathResource(path);
    }

    @Override
    public void delete(String key) {
        try {
            Files.deleteIfExists(resolve(key));
        } catch (IOException ex) {
            throw new UncheckedIOException("Cannot delete file " + key, ex);
        }
    }

    /** Maps a key to a path and refuses anything that would escape the upload directory ("../"). */
    private Path resolve(String key) {
        Path path = root.resolve(key).normalize();
        if (!path.startsWith(root)) {
            throw new IllegalArgumentException("Invalid storage key");
        }
        return path;
    }
}
