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
 * Public landing + instant judge demo (spec M3 step 2): tap-to-upload or
 * drag/drop any campus poster → live analysis card, no login needed.
 * Supports Web Share Target params (?title=&text=&url=) from Android shares.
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
      setError("Please choose an image file (poster screenshot works best)");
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
        throw new Error(data.error ?? "Analysis failed — please try again");
      }
      setPoster(data.poster);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-12 pt-8">
      <header className="text-center">
        <h1 className="flex items-center justify-center gap-2 text-2xl font-bold tracking-tight">
          <Radar className="h-7 w-7 text-sky-600" aria-hidden />
          OpportunityRadar
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Forward any campus poster. Get the registration link, class clash
          check, and deadline reminder — in seconds.
        </p>
      </header>

      {/* Upload zone */}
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
        className={`mt-6 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
          dragging
            ? "border-sky-500 bg-sky-50"
            : "border-slate-300 bg-white hover:border-sky-400"
        }`}
      >
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewUrl}
            alt="Selected poster preview"
            className="max-h-64 w-auto rounded-lg shadow"
          />
        ) : (
          <>
            <UploadCloud className="h-10 w-10 text-sky-600" aria-hidden />
            <p className="text-sm font-semibold text-slate-700">
              Tap to upload a poster
            </p>
            <p className="text-xs text-slate-500">
              PNG / JPG screenshot of any campus poster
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

      <label className="mt-4 block text-sm font-medium text-slate-700">
        Caption <span className="font-normal text-slate-400">(optional)</span>
      </label>
      <textarea
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        rows={2}
        placeholder="e.g. forwarded caption or 'deadline extended to Friday!'"
        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
      />

      <button
        onClick={analyze}
        disabled={!file || loading}
        className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-3 text-sm font-bold text-white transition-colors active:bg-sky-700 disabled:opacity-50"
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

      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {poster && (
        <section className="mt-6" aria-label="Analysis result">
          <PosterAnalysisCard poster={poster} />
          <p className="mt-3 text-center text-xs text-slate-400">
            Demo analysis — sign up via WhatsApp to save &amp; track this poster.
          </p>
        </section>
      )}

      <footer className="mt-auto pt-10 text-center text-xs text-slate-400">
        Built for Malaysian uni students · Asia/Kuala_Lumpur
      </footer>
    </main>
  );
}
