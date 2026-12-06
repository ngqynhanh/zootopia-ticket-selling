package com.zoopass.notification;

/**
 * Sends emails. Two implementations:
 * {@link SmtpEmailService} when SMTP is configured, {@link LoggingEmailService} otherwise (development),
 * which writes the email, including its link, to the log.
 */
public interface EmailService {

    /** Plain-text email. */
    void send(String to, String subject, String body);

    /**
     * HTML email with a plain-text alternative for clients that do not show HTML. Implementations that cannot
     * send HTML fall back to the text.
     */
    default void sendHtml(String to, String subject, String text, String html) {
        send(to, subject, text);
    }
}
