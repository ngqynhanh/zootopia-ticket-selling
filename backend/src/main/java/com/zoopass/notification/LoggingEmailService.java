package com.zoopass.notification;

import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Development fallback when no SMTP server is configured: the email (and its verification or reset
 * link) is written to the log so the flow can be tested locally. Attachments are listed by name only.
 */
public class LoggingEmailService implements EmailService {

    private static final Logger log = LoggerFactory.getLogger(LoggingEmailService.class);

    @Override
    public void send(String to, String subject, String body, List<Attachment> attachments) {
        log.info("[DEV EMAIL] to={} subject={} attachments={}\n{}", to, subject,
                attachments.stream().map(a -> a.fileName() + " (" + a.content().length + " bytes)").toList(), body);
    }

    @Override
    public void sendHtml(String to, String subject, String text, String html) {
        log.info("[DEV EMAIL] to={} subject={} (HTML, {} chars; text version below)\n{}", to, subject, html.length(),
                text);
    }
}
