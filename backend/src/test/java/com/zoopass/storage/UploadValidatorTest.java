package com.zoopass.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zoopass.common.exception.ApiException;
import com.zoopass.common.exception.ErrorCode;
import com.zoopass.common.exception.FieldValidationException;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

/** Unit tests: content-based type detection, size limit, file-name cleaning. */
class UploadValidatorTest {

    static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10, 'J', 'F', 'I', 'F', 0, 1};
    static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n', 0, 0, 0, 0x0D};
    static final byte[] WEBP = {'R', 'I', 'F', 'F', 0x24, 0, 0, 0, 'W', 'E', 'B', 'P', 'V', 'P', '8', ' '};
    static final byte[] PDF = "%PDF-1.7\n%âãÏÓ\n".getBytes(java.nio.charset.StandardCharsets.ISO_8859_1);

    private final UploadValidator validator = new UploadValidator();

    @Test
    void recognizesEverySupportedTypeFromItsContent() {
        assertThat(validator.validate(file("a.jpg", JPEG)).type()).isEqualTo(FileType.JPEG);
        assertThat(validator.validate(file("a.png", PNG)).type()).isEqualTo(FileType.PNG);
        assertThat(validator.validate(file("a.webp", WEBP)).type()).isEqualTo(FileType.WEBP);
        assertThat(validator.validate(file("a.pdf", PDF)).type()).isEqualTo(FileType.PDF);
    }

    @Test
    void trustsTheContentNotTheFileName() {
        // A PDF named .jpg is stored as what it really is
        assertThat(validator.validate(file("scan.jpg", PDF)).type()).isEqualTo(FileType.PDF);
        // An executable renamed to .jpg is rejected
        byte[] exe = {'M', 'Z', (byte) 0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0};
        assertThatThrownBy(() -> validator.validate(file("photo.jpg", exe)))
                .isInstanceOf(FieldValidationException.class);
        // HTML (a stored-XSS vector) is rejected
        assertThatThrownBy(() -> validator.validate(file("x.png", "<script>alert(1)</script>".getBytes())))
                .isInstanceOf(FieldValidationException.class);
    }

    @Test
    void rejectsEmptyAndOversizedFiles() {
        assertThatThrownBy(() -> validator.validate(file("empty.pdf", new byte[0])))
                .isInstanceOf(FieldValidationException.class);

        byte[] big = new byte[(int) UploadValidator.MAX_FILE_SIZE + 1];
        System.arraycopy(PDF, 0, big, 0, PDF.length);
        assertThatThrownBy(() -> validator.validate(file("big.pdf", big)))
                .isInstanceOfSatisfying(ApiException.class,
                        ex -> assertThat(ex.getErrorCode()).isEqualTo(ErrorCode.PAYLOAD_TOO_LARGE));
    }

    @Test
    void cleansTheOriginalFileName() {
        assertThat(UploadValidator.safeName("C:\\Users\\me\\Giấy xác nhận.pdf", FileType.PDF))
                .isEqualTo("Giấy xác nhận.pdf");
        assertThat(UploadValidator.safeName("../../etc/passwd", FileType.PDF)).isEqualTo("passwd");
        assertThat(UploadValidator.safeName("<img src=x>.png", FileType.PNG)).isEqualTo("img src=x.png");
        assertThat(UploadValidator.safeName("   ", FileType.JPEG)).isEqualTo("document.jpg");
    }

    private static MockMultipartFile file(String name, byte[] content) {
        return new MockMultipartFile("file", name, "application/octet-stream", content);
    }
}
