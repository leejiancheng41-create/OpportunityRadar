"use client";

import { Loader2, Radar, UploadCloud } from "lucide-react";
import { useCallback, useRef, useState } from "react";

import { PosterAnalysisCard } from "@/components/PosterAnalysisCard";
import type { PosterRow } from "@/types/database";

interface AnalyzeResponse {
  poster?: PosterRow;
  error?: string;
}

/**
 * Public landing + instant judge demo (spec M3 step 2). Design system:
 * flat teal surface, tap-first upload zone (drag is a bonus, tap is the
 * accessible default), persistent inline errors, 44px+ buttons.
 */
export default function HomePage() {
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [poster, setPoster] = useState<PosterRow | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const pickFile = useCallback((picked: File | null) => {
    if (!picked) return;
    if (!picked.type.startsWith("image/")) {
      setError("Please choose an image file — a poster screenshot works best.");
      return;
    }
    setError(null);
    setPoster(null);
    setFile(picked);
    setPreviewUrl(URL.createObjectURL(picked));
  }, []);

  async function analyze() {
    if (!file) return;
    setLoading(true);
    setError(null);
    setPoster(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (caption.trim()) formData.append("caption", caption.trim());

      const response = await fetch("/api/posters/analyze", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as AnalyzeResponse;
      if (!response.ok || !data.poster) {
        throw new Error(data.error ?? "Analysis failed — please try again.");
      }
      setPoster(data.poster);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-12 pt-10">
      <header className="text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary">
          <Radar className="h-7 w-7 text-primary-foreground" aria-hidden />
        </span>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-foreground">
          OpportunityRadar
        </h1>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
          Forward any campus poster. Get the registration link, class clash
          check, and deadline reminder — in seconds.
        </p>
      </header>

      {/* Upload zone — tap is primary, drag-drop is an enhancement */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload poster image"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          pickFile(e.dataTransfer.files?.[0] ?? null);
        }}
        className={`mt-8 flex min-h-[180px] cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition-colors duration-fast ${
          dragging
            ? "border-primary bg-primary-soft"
            : "border-border-token bg-card hover:bg-primary-soft"
        }`}
      >
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewUrl}
            alt="Selected poster preview"
            className="max-h-56 w-auto rounded-xl"
          />
        ) : (
          <>
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft">
              <UploadCloud className="h-6 w-6 text-primary" aria-hidden />
            </span>
            <p className="text-sm font-semibold text-foreground">
              Tap to upload a poster
            </p>
            <p className="text-xs text-muted-foreground">
              PNG or JPG screenshot of any campus poster
            </p>
          </>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
        />
      </div>

      <label
        htmlFor="caption"
        className="mt-5 block text-sm font-semibold text-foreground"
      >
        Caption <span className="font-normal text-muted-foreground">(optional)</span>
      </label>
      <textarea
        id="caption"
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        rows={2}
        placeholder="e.g. forwarded caption or 'deadline extended to Friday!'"
        className="mt-1.5 w-full rounded-xl border border-border-token bg-card px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70"
      />

      <button
        onClick={analyze}
        disabled={!file || loading}
        className="mt-5 inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-bold text-accent-foreground transition-colors duration-fast hover:opacity-90 active:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Analyzing poster…
          </>
        ) : (
          "Analyze Poster"
        )}
      </button>

      {/* Persistent inline error (kept until resolved, per UX feedback rules) */}
      {error && (
        <p
          role="alert"
          className="mt-4 flex items-start justify-between gap-2 rounded-xl bg-red-50 p-3 text-sm text-destructive"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="shrink-0 cursor-pointer font-bold"
          >
            ×
          </button>
        </p>
      )}

      {loading && (
        <p aria-live="polite" className="mt-4 text-center text-xs text-muted-foreground">
          Decoding the QR, reading the poster, and checking your timetable —
          usually about 5 seconds.
        </p>
      )}

      {poster && (
        <section className="mt-6 animate-fade-in" aria-label="Analysis result">
          <PosterAnalysisCard poster={poster} />
          <p className="mt-3 text-center text-xs text-muted-foreground">
            Demo analysis — sign up via WhatsApp to save &amp; track this poster.
          </p>
        </section>
      )}

      <footer className="mt-auto pt-10 text-center text-xs text-muted-foreground">
        Built for Malaysian uni students · Asia/Kuala_Lumpur
      </footer>
    </main>
  );
}
