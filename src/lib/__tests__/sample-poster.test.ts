import { readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { decodeQrFromBuffer } from "@/lib/qr";

/**
 * M8 judge demo regression: the public sample poster shipped with the
 * "Try Sample Malaysian Poster" button must stay small enough to serve
 * fast and still QR-decode through the live pipeline (pass 1).
 */
describe("public sample poster", () => {
  it("decodes the registration QR URL through the live decoder", async () => {
    const buffer = await readFile(
      path.join(process.cwd(), "public", "samples", "poster-usm-vhack.jpg"),
    );
    expect(await decodeQrFromBuffer(buffer)).toBe("https://vhackusm.com/register");
  });

  it("stays under 500KB for a fast first load on mobile", async () => {
    const stat = await readFile(
      path.join(process.cwd(), "public", "samples", "poster-usm-vhack.jpg"),
    ).then((b) => b.length);
    expect(stat).toBeLessThan(500 * 1024);
  });
});
