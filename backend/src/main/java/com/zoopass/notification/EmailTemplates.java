package com.zoopass.notification;

import java.util.Locale;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;

/**
 * Renders the HTML emails in {@code resources/templates/email/} with Thymeleaf. Every template uses the
 * shared {@code email/layout} (header, footer, inline styles, since email clients ignore style sheets).
 * Variables are HTML-escaped by Thymeleaf, so names typed by users cannot inject markup.
 */
@Component
public class EmailTemplates {

    private static final Locale VIETNAMESE = Locale.forLanguageTag("vi-VN");

    private final TemplateEngine engine;

    public EmailTemplates(TemplateEngine engine) {
        this.engine = engine;
    }

    /** @param name template under {@code templates/email/}, e.g. {@code verify-email} */
    public String render(String name, Map<String, Object> variables) {
        return engine.process("email/" + name, new Context(VIETNAMESE, variables));
    }
}
