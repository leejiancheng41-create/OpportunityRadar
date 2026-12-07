import { Radar } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy — OpportunityRadar",
  description:
    "How OpportunityRadar collects, uses, and protects student data. Read this before connecting Google Calendar.",
};

const LAST_UPDATED = "7 December 2026";

interface Section {
  heading: string;
  paragraphs: string[];
  list?: string[];
}

const SECTIONS: Section[] = [
  {
    heading: "What we collect",
    paragraphs: [
      "OpportunityRadar is built for Malaysian university students, and we only collect what the product needs to work:",
    ],
    list: [
      "Your WhatsApp/Telegram phone number — to reply when you forward a poster and to link your private dashboard.",
      "Poster images and captions you send us — to extract the event title, dates, registration link, and QR code.",
      "Your class timetable (only if you upload it) — to check whether an event clashes with your classes.",
      "Your email address (optional) — to send the T-24h and T-6h deadline reminders you asked for.",
      "Your name, matric number, and faculty (optional) — only for the 1-tap copy chips on your own dashboard.",
      "Google Calendar access (only if you explicitly connect it) — read to import your timetable, written to only when you add an event. You can disconnect at any time.",
    ],
  },
  {
    heading: "What we never do",
    paragraphs: [
      "We do not sell, rent, or share your personal data with advertisers or data brokers. We do not use your posters or profile data to train AI models. We do not post anything to your Google Calendar without you tapping a button.",
    ],
  },
  {
    heading: "Services we rely on",
    paragraphs: [
      "Your data is processed by these providers, each under their own privacy terms:",
    ],
    list: [
      "Supabase (database and poster image storage)",
      "Google Gemini (AI poster text extraction — the image is analyzed, not stored by Google)",
      "Meta WhatsApp Cloud API / Telegram Bot API (the chat you already use)",
      "Resend (deadline reminder emails, sent from reminders@mail.jiancheng.my)",
      "Google Calendar API (only if you connect your calendar)",
    ],
  },
  {
    heading: "Data retention and deletion",
    paragraphs: [
      "Your posters, timetable, and profile stay in your dashboard until you delete them. Deleting a poster removes it immediately. If you stop using the bot, your dashboard remains accessible via your private magic link until you ask us to remove it.",
      "To request full deletion of everything tied to your phone number, email leejiancheng41@gmail.com and we will wipe your account within 7 days.",
    ],
  },
  {
    heading: "Google Calendar specifics",
    paragraphs: [
      "Connecting Google Calendar is 100% optional. We request the calendar scope, store only an encrypted refresh token (AES-256-GCM), and never see your Google password. Disconnecting deletes the token and stops all calendar access immediately.",
    ],
  },
  {
    heading: "Security",
    paragraphs: [
      "Dashboards are protected by an unguessable magic link instead of a password — treat the link like a password and don't share it. All traffic runs over HTTPS. Service credentials are stored as encrypted environment variables, not in code.",
    ],
  },
  {
    heading: "Contact",
    paragraphs: [
      `Questions about this policy? Email leejiancheng41@gmail.com. This page reflects the app as of ${LAST_UPDATED}; material changes will update the date above.`,
    ],
  },
];

/**
 * Public privacy policy (required for Google OAuth verification review when
 * the consent screen is published to production). Static, mobile-first,
 * same flat teal design system as the landing page.
 */
export default function PrivacyPage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-12">
      <header className="sticky top-0 z-20 -mx-4 flex items-center justify-between bg-background/95 px-4 py-3 backdrop-blur">
        <Link href="/" className="flex items-center gap-2 rounded-lg">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary">
            <Radar className="h-5 w-5 text-primary-foreground" aria-hidden />
          </span>
          <span className="text-sm font-extrabold tracking-tight text-foreground">
            OpportunityRadar
          </span>
        </Link>
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center rounded-lg bg-primary px-3.5 text-sm font-bold text-primary-foreground transition-colors duration-fast hover:opacity-90"
        >
          Back to app
        </Link>
      </header>

      <main className="pt-6">
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
          Privacy Policy
        </h1>
        <p className="mt-1 text-xs text-muted-foreground">
          Last updated: {LAST_UPDATED}
        </p>
        <p className="mt-3 rounded-2xl bg-primary-soft p-4 text-xs leading-relaxed text-foreground">
          <span className="font-bold">The short version:</span> we only collect
          what the bot needs to reply, remind, and clash-check. No ads, no data
          selling, no AI training on your posters. Google Calendar is opt-in
          and revocable in one tap.
        </p>

        <div className="mt-6 space-y-6">
          {SECTIONS.map((section) => (
            <section key={section.heading} aria-labelledby={section.heading}>
              <h2
                id={section.heading}
                className="text-base font-extrabold tracking-tight text-foreground"
              >
                {section.heading}
              </h2>
              {section.paragraphs.map((paragraph) => (
                <p
                  key={paragraph.slice(0, 40)}
                  className="mt-2 text-sm leading-relaxed text-foreground"
                >
                  {paragraph}
                </p>
              ))}
              {section.list && (
                <ul className="mt-2 space-y-1.5">
                  {section.list.map((item) => (
                    <li
                      key={item.slice(0, 40)}
                      className="flex items-start gap-2 text-sm leading-relaxed text-foreground"
                    >
                      <span
                        aria-hidden
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </main>

      <footer className="mt-auto pt-10 text-center text-xs text-muted-foreground">
        Built for Malaysian uni students · Asia/Kuala_Lumpur
      </footer>
    </div>
  );
}
