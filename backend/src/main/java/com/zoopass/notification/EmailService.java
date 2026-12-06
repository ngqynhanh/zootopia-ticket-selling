package com.zoopass.notification;

import java.util.List;

/**
 * Sends emails: plain text (optionally with attachments) or HTML. Two implementations:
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

    /** Plain-text email with attachments. */
    void send(String to, String subject, String body, List<Attachment> attachments);

    /** Plain-text email. */
    default void send(String to, String subject, String body) {
        send(to, subject, body, List.of());
    }

    /**
     * HTML email with a plain-text alternative for clients that do not show HTML. Implementations that cannot
     * send HTML fall back to the text.
     */
    default void sendHtml(String to, String subject, String text, String html) {
        send(to, subject, text);
    }
}
