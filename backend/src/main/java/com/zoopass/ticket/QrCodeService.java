package com.zoopass.ticket;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.WriterException;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.Map;
import javax.imageio.ImageIO;
import org.springframework.stereotype.Service;

/**
 * Renders QR codes as PNG images.
 *
 * <p>The QR contains only an opaque random token ({@code ZOOPASS:<token>}), never personal data or
 * prices: the gate scanner sends the token to the server, which decides whether it is still valid.
 */
@Service
public class QrCodeService {

    public static final String PREFIX = "ZOOPASS:";
    private static final int BLACK = 0xFF000000;
    private static final int WHITE = 0xFFFFFFFF;

    /** Text encoded in the QR for a ticket token. */
    public static String contentFor(String qrToken) {
        return PREFIX + qrToken;
    }

    /**
     * @param content text to encode
     * @param size    width and height in pixels (100–1000)
     * @return PNG bytes
     */
    public byte[] png(String content, int size) {
        if (size < 100 || size > 1000) {
            throw new IllegalArgumentException("QR size must be between 100 and 1000 pixels");
        }
        try {
            // Level M recovers from ~15% damage (a scratched phone screen or a crumpled print-out).
            BitMatrix matrix = new QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, size, size,
                    Map.of(EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.M, EncodeHintType.MARGIN, 2));
            BufferedImage image = new BufferedImage(size, size, BufferedImage.TYPE_INT_RGB);
            for (int x = 0; x < size; x++) {
                for (int y = 0; y < size; y++) {
                    image.setRGB(x, y, matrix.get(x, y) ? BLACK : WHITE);
                }
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            ImageIO.write(image, "png", out);
            return out.toByteArray();
        } catch (WriterException ex) {
            throw new IllegalStateException("Cannot encode QR code", ex);
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }
}
