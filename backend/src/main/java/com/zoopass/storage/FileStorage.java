package com.zoopass.storage;

import java.io.InputStream;
import org.springframework.core.io.Resource;

/**
 * Stores uploaded files under a generated key. The local-disk implementation can later be replaced
 * by a cloud store (e.g. Cloudinary, S3) without changing the callers.
 */
public interface FileStorage {

    /**
     * Saves the content under a new random name.
     *
     * @param folder    logical folder, e.g. "verifications"
     * @param extension file extension without the dot, decided by the server from the file content
     * @return the storage key to keep in the database (e.g. "verifications/3f2a….pdf")
     */
    String store(String folder, String extension, InputStream content);

    /** Opens a stored file. */
    Resource load(String key);

    /** Removes a stored file; a missing file is ignored. */
    void delete(String key);
}
