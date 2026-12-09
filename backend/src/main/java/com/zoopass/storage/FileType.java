package com.zoopass.storage;

import java.util.Arrays;
import java.util.Optional;

/**
 * File types accepted for upload, recognized by their first bytes ("magic numbers").
 *
 * <p>The type is never taken from the file name or the Content-Type header sent by the browser:
 * both are chosen by the client, so a script renamed to {@code photo.jpg} would pass such a check.
 */
public enum FileType {
    JPEG("image/jpeg", "jpg"),
    PNG("image/png", "png"),
    WEBP("image/webp", "webp"),
    PDF("application/pdf", "pdf");

    private static final byte[] JPEG_MAGIC = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF};
    private static final byte[] PNG_MAGIC = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};
    private static final byte[] RIFF = {'R', 'I', 'F', 'F'};
    private static final byte[] WEBP_MARK = {'W', 'E', 'B', 'P'};
    private static final byte[] PDF_MAGIC = {'%', 'P', 'D', 'F', '-'};

    /** Bytes needed to recognize every supported type. */
    public static final int HEADER_LENGTH = 12;

    private final String mimeType;
    private final String extension;

    FileType(String mimeType, String extension) {
        this.mimeType = mimeType;
        this.extension = extension;
    }

    public String mimeType() {
        return mimeType;
    }

    public String extension() {
        return extension;
    }

    /** Recognizes the type from the first {@link #HEADER_LENGTH} bytes of a file. */
    public static Optional<FileType> detect(byte[] header) {
        if (startsWith(header, 0, JPEG_MAGIC)) {
            return Optional.of(JPEG);
        }
        if (startsWith(header, 0, PNG_MAGIC)) {
            return Optional.of(PNG);
        }
        // WEBP: "RIFF" <4-byte size> "WEBP"
        if (startsWith(header, 0, RIFF) && startsWith(header, 8, WEBP_MARK)) {
            return Optional.of(WEBP);
        }
        if (startsWith(header, 0, PDF_MAGIC)) {
            return Optional.of(PDF);
        }
        return Optional.empty();
    }

    public static Optional<FileType> fromMimeType(String mimeType) {
        return Arrays.stream(values()).filter(type -> type.mimeType.equals(mimeType)).findFirst();
    }

    private static boolean startsWith(byte[] data, int offset, byte[] prefix) {
        if (data.length < offset + prefix.length) {
            return false;
        }
        for (int i = 0; i < prefix.length; i++) {
            if (data[offset + i] != prefix[i]) {
                return false;
            }
        }
        return true;
    }
}
