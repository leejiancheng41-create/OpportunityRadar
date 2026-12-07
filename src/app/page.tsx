"use client";

import {
  CalendarClock,
  ClipboardCopy,
  GraduationCap,
  Link2,
  Loader2,
  MessageSquare,
  Radar,
  ScanLine,
  Send,
  Sparkles,
  UploadCloud,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";

import { ChatFlowMockup } from "@/components/ChatFlowMockup";
import { PosterAnalysisCard } from "@/components/PosterAnalysisCard";
import type { PosterRow } from "@/types/database";

interface AnalyzeResponse {
  poster?: PosterRow;
  error?: string;
}

const TELEGRAM_BOT_URL = "https://t.me/OpportunityRadarTelegram_bot";

/**
 * Public landing + instant judge demo (spec M3 step 2, M8 production polish).
 * Layout tells the real product journey end-to-end:
 * hero (two real entry points) → chat flow → web flow → dashboard.
 * Design system: flat teal surface, 44px+ targets, 150ms transitions.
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

  async function analyzeFile(file: File, captionText: string) {
    setLoading(true);
    setError(null);
    setPoster(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (captionText.trim()) formData.append("caption", captionText.trim());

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

  function analyze() {
    if (!file) return;
    void analyzeFile(file, caption);
  }

  /** M8 judge demo: 1-tap sample poster — no image hunting required. */
  async function trySample() {
    setLoading(true);
    setError(null);
    setPoster(null);
    try {
      const response = await fetch("/samples/poster-usm-vhack.jpg");
      if (!response.ok) throw new Error("Could not load the sample poster.");
      const blob = await response.blob();
      const sampleFile = new File([blob], "poster-usm-vhack.jpg", {
        type: "image/jpeg",
      });
      setFile(sampleFile);
      setPreviewUrl(URL.createObjectURL(blob));
      await analyzeFile(sampleFile, caption);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sample failed");
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-12">
      {/* Sticky header — production app nav */}
      <header className="sticky top-0 z-20 -mx-4 flex items-center justify-between bg-background/95 px-4 py-3 backdrop-blur">
        <Link href="/" className="flex items-center gap-2 rounded-lg">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary">
            <Radar className="h-5 w-5 text-primary-foreground" aria-hidden />
          </span>
          <span className="text-sm font-extrabold tracking-tight text-foreground">
            OpportunityRadar
          </span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1">
          <Link
            href="/#how-it-works"
            className="hidden min-h-[44px] items-center rounded-lg px-3 text-sm font-semibold text-muted-foreground transition-colors duration-fast hover:text-foreground min-[380px]:flex"
          >
            How it works
          </Link>
          <Link
            href="/#try"
            className="inline-flex min-h-[44px] items-center rounded-lg bg-primary px-3.5 text-sm font-bold text-primary-foreground transition-colors duration-fast hover:opacity-90"
          >
            Get started
          </Link>
        </nav>
      </header>

      {/* ── Hero: value prop + two real entry points ─────────────────── */}
      <header className="pt-6 text-center">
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

        {/* Entry point 1: the live Telegram bot (primary real-user path) */}
        <a
          href={TELEGRAM_BOT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground transition-colors duration-fast hover:opacity-90 active:opacity-90"
        >
          <Send className="h-4 w-4" aria-hidden />
          Start on Telegram — free, no login
        </a>

        {/* Entry point 2: the web analyzer (jump to the demo below) */}
        <Link
          href="/#try"
          className="mt-3 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border-2 border-primary bg-card px-4 text-sm font-bold text-primary transition-colors duration-fast hover:bg-primary-soft active:bg-primary-soft active:scale-[0.98]"
        >
          <ScanLine className="h-4 w-4" aria-hidden />
          Or analyze a poster right here
        </Link>
      </header>

      {/* ── The chat flow: forward → structured reply → alert ────────── */}
      <section
        id="how-it-works"
        className="mt-10 scroll-mt-16"
        aria-labelledby="chat-flow-heading"
      >
        <h2
          id="chat-flow-heading"
          className="text-center text-lg font-extrabold tracking-tight text-foreground"
        >
          From group chat to registered — in 3 taps
        </h2>
        <p className="mx-auto mt-1 max-w-xs text-center text-xs leading-relaxed text-muted-foreground">
          The primary flow students actually use: forward the poster in chat,
          get everything back instantly.
        </p>
        <div className="mt-4">
          <ChatFlowMockup />
        </div>
        <ol className="mt-4 space-y-3">
          {[
            {
              icon: MessageSquare,
              title: "Forward the poster",
              body: "Send any messy campus poster to our Telegram bot from any group chat. WhatsApp is coming soon.",
            },
            {
              icon: Zap,
              title: "AI replies in ~5 seconds",
              body: "Registration QR link, event date, class clash check, and closing deadline — structured, scannable.",
            },
            {
              icon: CalendarClock,
              title: "Never miss the deadline",
              body: "1-tap calendar alerts and email nudges 24h and 6h before registration closes.",
            },
          ].map(({ icon: Icon, title, body }) => (
            <li
              key={title}
              className="flex items-start gap-3 rounded-2xl border border-border-token bg-card p-4"
            >
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft">
                <Icon className="h-5 w-5 text-primary" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-bold text-foreground">{title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {body}
                </p>
              </div>
            </li>
          ))}
        </ol>
        <a
          href={TELEGRAM_BOT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground transition-colors duration-fast hover:opacity-90"
        >
          <Send className="h-4 w-4" aria-hidden /> Message the bot now
        </a>
      </section>

      {/* ── The web flow: upload / sample → live analysis ────────────── */}
      <section id="try" className="mt-10 scroll-mt-16" aria-labelledby="try-heading">
        <h2
          id="try-heading"
          className="text-center text-lg font-extrabold tracking-tight text-foreground"
        >
          No Telegram? Analyze right here
        </h2>
        <p className="mx-auto mt-1 max-w-xs text-center text-xs leading-relaxed text-muted-foreground">
          Same live pipeline the bot uses — tap a sample or upload your own
          poster. No login needed.
        </p>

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
          className={`mt-4 flex min-h-[180px] cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition-colors duration-fast ${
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
          className="mt-5 inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-bold text-accent-foreground transition-colors duration-fast hover:opacity-90 active:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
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

        {/* M8: 1-tap judge demo — sample poster runs the live pipeline with zero setup. */}
        <button
          onClick={() => void trySample()}
          disabled={loading}
          className="mt-3 inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-primary bg-card px-4 text-sm font-bold text-primary transition-colors duration-fast hover:bg-primary-soft active:bg-primary-soft active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {loading && !file ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Running sample…
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" aria-hidden />
              Try Sample Malaysian Poster
            </>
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
          </section>
        )}
      </section>

      {/* ── The dashboard: triage, timetable, copy chips ─────────────── */}
      <section className="mt-10" aria-labelledby="dashboard-heading">
        <h2
          id="dashboard-heading"
          className="text-center text-lg font-extrabold tracking-tight text-foreground"
        >
          Your personal radar dashboard
        </h2>
        <p className="mx-auto mt-1 max-w-xs text-center text-xs leading-relaxed text-muted-foreground">
          Every chat user gets a private magic link — no password, ever.
        </p>
        <ol className="mt-4 space-y-3">
          {[
            {
              icon: ClipboardCopy,
              title: "Save, register, or pass",
              body: "Triage every opportunity with one tap — deadlines sorted, clashes flagged.",
            },
            {
              icon: CalendarClock,
              title: "Timetable & Google Calendar",
              body: "Import your class schedule once; every poster is clash-checked instantly.",
            },
            {
              icon: Link2,
              title: "1-tap copy chips",
              body: "Name, matric no, email — copy straight into Google Forms on your phone.",
            },
          ].map(({ icon: Icon, title, body }) => (
            <li
              key={title}
              className="flex items-start gap-3 rounded-2xl border border-border-token bg-card p-4"
            >
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft">
                <Icon className="h-5 w-5 text-primary" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-bold text-foreground">{title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {body}
                </p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-5 flex justify-center">
          <Link
            href="/u/demojudge2026"
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground transition-colors duration-fast hover:opacity-90"
          >
            <GraduationCap className="h-5 w-5" aria-hidden />
            Explore the live dashboard
          </Link>
        </div>
        <div className="mt-4 flex items-start gap-3 rounded-2xl bg-primary-soft p-4">
          <Link2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
          <p className="text-xs leading-relaxed text-foreground">
            <span className="font-bold">Zero login required.</span> Chat with
            the bot and your dashboard link arrives in the reply — private,
            unguessable, and yours.
          </p>
        </div>
      </section>

      <footer className="mt-auto pt-10 text-center text-xs text-muted-foreground">
        <p>Built for Malaysian uni students · Asia/Kuala_Lumpur</p>
        <p className="mt-2">
          <Link
            href="/privacy"
            className="min-h-[44px] inline-flex items-center font-semibold text-primary underline-offset-4 hover:underline"
          >
            Privacy Policy
          </Link>
        </p>
      </footer>
    </div>
  );
}
