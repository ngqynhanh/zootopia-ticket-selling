package com.zoopass.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zoopass.support.CapturingEmailService;
import com.zoopass.support.IntegrationTest;
import com.zoopass.support.TestUsers;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** HTML emails: shared layout, escaping, and the HTML + text versions sent by the auth flow. */
@IntegrationTest
class EmailTemplatesTest {

    @Autowired
    private EmailTemplates templates;
    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private CapturingEmailService mail;

    @Test
    void templatesUseTheLayoutAndEscapeUserInput() {
        String html = templates.render("verify-email",
                Map.of("name", "<script>alert(1)</script>", "link", "http://localhost:5173/verify-email?token=abc",
                        "hours", 24));

        assertThat(html).startsWith("<!DOCTYPE html>")
                .contains("ZooPass", "Thảo Cầm Viên Sài Gòn")          // header and footer from the layout
                .contains("href=\"http://localhost:5173/verify-email?token=abc\"")
                .contains("24</span> giờ")
                .contains("&lt;script&gt;alert(1)&lt;/script&gt;")
                .doesNotContain("<script>");
    }

    @Test
    void receiptShowsTheRemainingAmountOnlyWhenSomethingIsLeft() {
        Map<String, Object> deposit = new java.util.HashMap<>(Map.of("name", "Cô Lan", "orderCode", "ZP1",
                "purpose", "Đặt cọc vé đoàn", "amount", "504.000 ₫", "gatewayTxnNo", "14012345",
                "paidAt", "10:15 06/12/2026", "remaining", "1.176.000 ₫"));
        assertThat(templates.render("payment-receipt", deposit))
                .contains("ZP1", "504.000 ₫", "Số tiền còn lại thanh toán tại quầy", "1.176.000 ₫", "qua VNPay")
                .doesNotContain("Vé điện tử (mã QR)");

        deposit.put("remaining", null);
        assertThat(templates.render("payment-receipt", deposit))
                .contains("Vé điện tử (mã QR)")
                .doesNotContain("Số tiền còn lại");

        // The balance paid in cash at the counter: no VNPay number, the group keeps its QR code
        deposit.put("cash", true);
        assertThat(templates.render("payment-receipt", deposit))
                .contains("tiền mặt", "mã QR đã được gửi trước đó")
                .doesNotContain("Mã giao dịch VNPay", "Vé điện tử (mã QR) sẽ được gửi", "Số tiền còn lại");
    }

    @Test
    void registrationSendsAnHtmlEmailWithATextFallback() throws Exception {
        String email = TestUsers.uniqueEmail("html");
        mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"email":"%s","password":"Secret123","fullName":"Nguyễn Văn An"}
                        """.formatted(email)))
                .andExpect(status().isCreated());

        CapturingEmailService.Sent sent = mail.to(email).get(0);
        String token = mail.latestToken(email).orElseThrow();
        assertThat(sent.body()).contains("/verify-email?token=" + token);
        assertThat(sent.html()).contains("Nguyễn Văn An", "/verify-email?token=" + token, "Xác thực email");
    }
}
