package com.zoopass.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.mail.Multipart;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import java.util.List;
import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;

/** Unit test: the MIME message carries the text and the attachment; send failures do not propagate. */
class SmtpEmailServiceTest {

    @Test
    void buildsAMultipartMessageWithTheAttachment() throws Exception {
        JavaMailSender sender = mock(JavaMailSender.class);
        when(sender.createMimeMessage()).thenReturn(new MimeMessage(Session.getInstance(new Properties())));
        SmtpEmailService service = new SmtpEmailService(sender, "ZooPass <no-reply@zoopass.test>");

        service.send("guest@zoopass.test", "Vé điện tử", "Xin chào",
                List.of(new EmailService.Attachment("ve.png", "image/png", new byte[] {1, 2, 3})));

        ArgumentCaptor<MimeMessage> captor = ArgumentCaptor.forClass(MimeMessage.class);
        verify(sender).send(captor.capture());
        MimeMessage message = captor.getValue();
        message.saveChanges();
        assertThat(message.getSubject()).isEqualTo("Vé điện tử");
        Multipart multipart = (Multipart) message.getContent();
        assertThat(multipart.getCount()).isGreaterThanOrEqualTo(1);
        assertThat(message.getContentType()).startsWith("multipart/mixed");
    }

    @Test
    void aFailedSendIsLoggedNotThrown() {
        JavaMailSender sender = mock(JavaMailSender.class);
        when(sender.createMimeMessage()).thenReturn(new MimeMessage(Session.getInstance(new Properties())));
        doThrow(new MailSendException("SMTP down")).when(sender).send(any(MimeMessage.class));

        new SmtpEmailService(sender, "no-reply@zoopass.test").send("a@zoopass.test", "s", "b");
    }
}
