import jsQR from "jsqr";
import sharp from "sharp";

/** Max width for the initial decode pass; keeps memory bounded on huge posters. */
const MAX_PASS1_WIDTH = 1600;

/**
 * Multi-pass QR decoder for Malaysian Canva posters that often place tiny QR
 * codes in corners over colored backgrounds (spec 4.1). Never throws on
 * decode failure; returns null instead.
 *
 * Pass 1: resize to max 1600px wide, full-image scan.
 * Pass 2: grayscale + contrast-normalized scan over 5 crops:
 *   bottom-right 50%x50%, bottom-left 50%x50%, bottom strip 100%x45%,
 *   top-right 50%x50%, center 60%x60%.
 */
export async function decodeQrFromBuffer(
  imageBuffer: Buffer,
): Promise<string | null> {
  try {
    const image = sharp(imageBuffer, { failOn: "none" });
    const meta = await image.metadata();
    if (!meta.width || !meta.height) return null;

    // Pass 1: full image, resized to max 1600px wide.
    const scaledWidth = Math.min(meta.width, MAX_PASS1_WIDTH);
    const pass1 = await image
      .resize({ width: scaledWidth, withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const pass1Hit = scanBuffers([
      { data: pass1.data, width: pass1.info.width, height: pass1.info.height },
    ]);
    if (pass1Hit) return pass1Hit;

    // Pass 2: normalized grayscale over 5 corner/center crops.
    const grayscaleBase = sharp(imageBuffer, { failOn: "none" })
      .resize({ width: scaledWidth, withoutEnlargement: true })
      .grayscale()
      .normalize();

    const width = pass1.info.width;
    const height = pass1.info.height;
    const crops = [
      { name: "bottom-right", left: Math.floor(width / 2), top: Math.floor(height / 2), w: Math.ceil(width / 2), h: Math.ceil(height / 2) },
      { name: "bottom-left", left: 0, top: Math.floor(height / 2), w: Math.ceil(width / 2), h: Math.ceil(height / 2) },
      { name: "bottom-strip", left: 0, top: Math.floor(height * 0.55), w: width, h: height - Math.floor(height * 0.55) },
      { name: "top-right", left: Math.floor(width / 2), top: 0, w: Math.ceil(width / 2), h: Math.floor(height / 2) },
      { name: "center", left: Math.floor(width * 0.2), top: Math.floor(height * 0.2), w: Math.ceil(width * 0.6), h: Math.ceil(height * 0.6) },
    ];

    const cropBuffers = await Promise.all(
      crops.map(async (crop) => {
        const buf = await grayscaleBase
          .clone()
          .extract({
            left: crop.left,
            top: crop.top,
            width: Math.max(1, crop.w),
            height: Math.max(1, crop.h),
          })
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        return {
          data: buf.data,
          width: buf.info.width,
          height: buf.info.height,
        };
      }),
    );

    return scanBuffers(cropBuffers);
  } catch {
    // Corrupt or unsupported image input — decoding must never throw.
    return null;
  }
}

function scanBuffers(
  buffers: { data: Buffer; width: number; height: number }[],
): string | null {
  const results: string[] = [];
  for (const { data, width, height } of buffers) {
    const code = jsQR(new Uint8ClampedArray(data), width, height);
    if (code?.data) results.push(code.data);
  }
  if (results.length === 0) return null;

  // Prefer http(s) URLs when multiple passes decode different payloads.
  const url = results.find((r) => /^https?:\/\//i.test(r));
  return url ?? results[0];
}
