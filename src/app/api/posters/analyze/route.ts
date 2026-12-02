import { NextRequest, NextResponse } from "next/server";

import { analyzePoster } from "@/lib/analyze-poster";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // matches posters bucket 5–8MB limit

/**
 * POST /api/posters/analyze
 * multipart/form-data: file (required), caption (optional), dashboardToken (optional).
 * Without a dashboardToken the route runs in demo mode (source: "demo").
 */
export async function POST(request: NextRequest) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data with a 'file' field" },
      { status: 400 },
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Missing 'file' field (poster image)" },
      { status: 400 },
    );
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "Image too large (max 8MB)" },
      { status: 413 },
    );
  }

  const caption = formData.get("caption");
  const dashboardToken = formData.get("dashboardToken");
  const imageBuffer = Buffer.from(await file.arrayBuffer());

  try {
    const result = await analyzePoster({
      imageBuffer,
      mimeType: file.type || "image/jpeg",
      caption: typeof caption === "string" && caption.trim() ? caption : null,
      dashboardToken:
        typeof dashboardToken === "string" && dashboardToken.trim()
          ? dashboardToken.trim()
          : null,
      source: dashboardToken ? "web" : "demo",
    });

    return NextResponse.json({
      poster: result.poster,
      decoded_qr_url: result.decodedQrUrl,
      clash: result.clash,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Analysis failed";
    console.error("[analyze] poster analysis failed:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
