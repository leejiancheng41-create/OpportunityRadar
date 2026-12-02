import { describe, expect, it } from "vitest";
import QRCode from "qrcode";
import sharp from "sharp";

import { decodeQrFromBuffer } from "@/lib/qr";

async function makeQrPng(url: string, width = 800): Promise<Buffer> {
  return QRCode.toBuffer(url, { width, margin: 2 });
}

/** Poster-like canvas: solid color background with the QR composited in a corner. */
async function makePosterWithCornerQr(
  url: string,
  corner: "bottom-right" | "bottom-left",
): Promise<Buffer> {
  const poster = sharp({
    create: { width: 1000, height: 1400, channels: 3, background: { r: 30, g: 120, b: 200 } },
  });
  const qr = await QRCode.toBuffer(url, { width: 220, margin: 1 });
  const left = corner === "bottom-right" ? 1000 - 240 : 20;
  const top = 1400 - 240;
  return poster
    .composite([{ input: qr, left, top }])
    .png()
    .toBuffer();
}

describe("decodeQrFromBuffer", () => {
  it("decodes a plain full-frame QR image exactly", async () => {
    const url = "https://forms.gle/abc123";
    const png = await makeQrPng(url);
    expect(await decodeQrFromBuffer(png)).toBe(url);
  });

  it("decodes a QR composited in the bottom-right corner of a colored poster", async () => {
    const url = "https://tinyurl.com/hackathon-2026";
    const poster = await makePosterWithCornerQr(url, "bottom-right");
    expect(await decodeQrFromBuffer(poster)).toBe(url);
  });

  it("decodes a QR composited in the bottom-left corner of a colored poster", async () => {
    const url = "http://bit.ly/crew-signup";
    const poster = await makePosterWithCornerQr(url, "bottom-left");
    expect(await decodeQrFromBuffer(poster)).toBe(url);
  });

  it("returns null cleanly on a blank image", async () => {
    const blank = await sharp({
      create: { width: 600, height: 800, channels: 3, background: { r: 255, g: 255, b: 255 } },
    })
      .png()
      .toBuffer();
    expect(await decodeQrFromBuffer(blank)).toBeNull();
  });

  it("returns null on invalid image bytes instead of throwing", async () => {
    const garbage = Buffer.from("this is definitely not an image");
    expect(await decodeQrFromBuffer(garbage)).toBeNull();
  });
});
