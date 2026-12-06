package com.zoopass.storage;

import com.zoopass.common.exception.ApiException;
import com.zoopass.common.exception.ErrorCode;
import com.zoopass.common.exception.FieldValidationException;
import java.io.IOException;
import java.io.InputStream;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

/**
 * Server-side checks for every uploaded file: not empty, at most 5 MB, and really a JPG, PNG, WEBP or
 * PDF according to its content. Also produces a safe version of the original file name for display.
 */
@Component
public class UploadValidator {

    /** 5 MB, the same limit as the multipart setting and the database CHECK constraint. */
    public static final long MAX_FILE_SIZE = 5L * 1024 * 1024;

    /** Result of a successful check. */
    public record ValidatedFile(FileType type, String safeOriginalName, long size) {
    }

    public ValidatedFile validate(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new FieldValidationException("file", "Vui lòng chọn một file");
        }
        if (file.getSize() > MAX_FILE_SIZE) {
            throw new ApiException(ErrorCode.PAYLOAD_TOO_LARGE, "File vượt quá dung lượng cho phép (5 MB)");
        }
        FileType type = FileType.detect(readHeader(file))
                .orElseThrow(() -> new FieldValidationException("file",
                        "Chỉ chấp nhận file JPG, PNG, WEBP hoặc PDF"));
        return new ValidatedFile(type, safeName(file.getOriginalFilename(), type), file.getSize());
    }

    private static byte[] readHeader(MultipartFile file) {
        try (InputStream in = file.getInputStream()) {
            return in.readNBytes(FileType.HEADER_LENGTH);
        } catch (IOException ex) {
            throw new FieldValidationException("file", "Không đọc được file. Vui lòng thử lại");
        }
    }

    /**
     * Keeps only the last path segment, removes control characters and markup, and limits the length.
     * The name is only shown to people: files are stored under a random name.
     */
    static String safeName(String original, FileType type) {
        String name = original == null ? "" : original;
        name = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
        name = name.replaceAll("[\\p{Cntrl}<>\"]", "").trim();
        if (name.isEmpty()) {
            name = "document." + type.extension();
        }
        return name.length() > 255 ? name.substring(name.length() - 255) : name;
    }
}
