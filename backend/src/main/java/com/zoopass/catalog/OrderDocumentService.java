package com.zoopass.catalog;

import com.zoopass.audit.AuditAction;
import com.zoopass.audit.AuditLogService;
import com.zoopass.common.entity.Order;
import com.zoopass.common.entity.OrderDocument;
import com.zoopass.common.exception.ConflictException;
import com.zoopass.common.exception.FieldValidationException;
import com.zoopass.common.exception.ResourceNotFoundException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
public class OrderDocumentService {

    private static final long MAX_BYTES = 5L * 1024 * 1024;
    private static final Map<String, String> TYPE_BY_EXT = Map.of(
            "pdf", "application/pdf", "jpg", "image/jpeg", "jpeg", "image/jpeg", "png", "image/png");

    private final OrderRepository orders;
    private final OrderDocumentRepository documents;
    private final AuditLogService auditLog;
    private final Path root;

    public OrderDocumentService(OrderRepository orders, OrderDocumentRepository documents,
                                AuditLogService auditLog, @Value("${app.upload-dir:uploads}") String uploadDir) {
        this.orders = orders; this.documents = documents; this.auditLog = auditLog;
        this.root = Path.of(uploadDir);
    }

    @Transactional
    public void upload(Long orderId, Long userId, MultipartFile file) throws IOException {
        Order order = orders.findById(orderId)
                .filter(o -> o.getUserId().equals(userId))
                .orElseThrow(() -> new ResourceNotFoundException("đơn hàng", orderId));
        if (!order.isGroup() || order.getStatus() != OrderStatus.PENDING_REVIEW) {
            throw new ConflictException("Chỉ đơn đoàn đang chờ duyệt mới nhận tài liệu");
        }

        //size
        if (file.isEmpty()) throw new FieldValidationException("file", "File rỗng");
        if (file.getSize() > MAX_BYTES) throw new FieldValidationException("file", "File tối đa 5MB");

        // extension + declared content type
        String original = Objects.requireNonNullElse(file.getOriginalFilename(), "");
        String ext = original.contains(".")
                ? original.substring(original.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT) : "";
        String expectedType = TYPE_BY_EXT.get(ext);
        if (expectedType == null) throw new FieldValidationException("file", "Chỉ chấp nhận PDF, JPG, PNG");
        if (!expectedType.equals(file.getContentType())) {
            throw new FieldValidationException("file", "Content-Type không khớp phần mở rộng");
        }

        // magic bytes, what the file actually is
        byte[] head = new byte[8];
        try (InputStream in = file.getInputStream()) {
            int read = in.readNBytes(head, 0, head.length);
            if (!expectedType.equals(detect(head, read))) {
                throw new FieldValidationException("file", "Nội dung file không khớp định dạng");
            }
        }

        // store under a random name
        Path dir = Files.createDirectories(root.resolve(String.valueOf(orderId)));
        String storedName = UUID.randomUUID() + "." + ext;
        try (InputStream in = file.getInputStream()) {
            Files.copy(in, dir.resolve(storedName));
        }
        OrderDocument doc = documents.save(
                new OrderDocument(orderId, original, storedName, expectedType, file.getSize()));
        auditLog.record(AuditAction.DOCUMENT_UPLOADED, "ORDER", orderId, null, Map.of("document", doc.getOriginalName()));
    }

    private static String detect(byte[] b, int n) {
        if (n >= 4 && b[0] == '%' && b[1] == 'P' && b[2] == 'D' && b[3] == 'F') return "application/pdf";
        if (n >= 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) return "image/jpeg";
        if (n >= 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G'
                && b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A) return "image/png";
        return null;
    }
}