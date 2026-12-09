package com.zoopass.auth;

import com.zoopass.config.AppProperties;
import java.time.Duration;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

/**
 * Builds the HttpOnly refresh-token cookie. It is only sent to {@code /api/v1/auth}, but any endpoint may set it
 * (e.g. changing the password hands the current session a fresh one).
 */
@Component
public class RefreshCookies {

    public static final String NAME = "zoopass_refresh";
    private static final String PATH = "/api/v1/auth";

    private final AppProperties.Security security;

    public RefreshCookies(AppProperties properties) {
        this.security = properties.security();
    }

    public String issue(String refreshToken) {
        return build(refreshToken, security.refreshTokenTtl());
    }

    public String clear() {
        return build("", Duration.ZERO);
    }

    private String build(String value, Duration maxAge) {
        return ResponseCookie.from(NAME, value)
                .httpOnly(true)
                .secure(security.refreshCookieSecure())
                .sameSite(security.refreshCookieSameSite())
                .path(PATH)
                .maxAge(maxAge)
                .build()
                .toString();
    }
}
