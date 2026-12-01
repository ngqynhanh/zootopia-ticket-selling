package com.zoopass.notification;

import java.util.List;

/**
 * Sends plain-text emails, optionally with attachments. Two implementations:
 * {@link SmtpEmailService} when SMTP is configured, {@link LoggingEmailService} otherwise (development),
 * which writes the email, including its link, to the log.
 */
public interface EmailService {

    /**
     * A file attached to an email, e.g. the e-ticket QR code.
     *
     * @param fileName    name shown in the email client
     * @param contentType MIME type, e.g. image/png
     * @param content     file bytes
     */
    record Attachment(String fileName, String contentType, byte[] content) {
    }

    void send(String to, String subject, String body, List<Attachment> attachments);

    default void send(String to, String subject, String body) {
        send(to, subject, body, List.of());
    }
}
