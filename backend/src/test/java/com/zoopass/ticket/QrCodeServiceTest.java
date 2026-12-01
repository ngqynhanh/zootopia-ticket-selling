package com.zoopass.ticket;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.google.zxing.BinaryBitmap;
import com.google.zxing.LuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

/** The generated PNG is a real, readable QR code (decoded back with ZXing's reader). */
class QrCodeServiceTest {

    private final QrCodeService service = new QrCodeService();

    @Test
    void pngDecodesBackToTheSameContent() throws Exception {
        String content = QrCodeService.contentFor("3f9a1c2b-test-token");
        byte[] png = service.png(content, 300);

        BufferedImage image = ImageIO.read(new ByteArrayInputStream(png));
        assertThat(image.getWidth()).isEqualTo(300);
        assertThat(decode(image)).isEqualTo("ZOOPASS:3f9a1c2b-test-token");
    }

    @Test
    void rejectsUnreasonableSizes() {
        assertThatThrownBy(() -> service.png("x", 20)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.png("x", 5000)).isInstanceOf(IllegalArgumentException.class);
    }

    private static String decode(BufferedImage image) throws Exception {
        int width = image.getWidth();
        int height = image.getHeight();
        byte[] luminance = new byte[width * height];
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                luminance[y * width + x] = (byte) (image.getRGB(x, y) & 0xFF);
            }
        }
        LuminanceSource source = new LuminanceSource(width, height) {
            @Override
            public byte[] getRow(int y, byte[] row) {
                byte[] result = row != null && row.length >= width ? row : new byte[width];
                System.arraycopy(luminance, y * width, result, 0, width);
                return result;
            }

            @Override
            public byte[] getMatrix() {
                return luminance;
            }
        };
        return new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(source))).getText();
    }
}
