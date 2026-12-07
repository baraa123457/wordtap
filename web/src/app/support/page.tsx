import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { CheckIcon, StarIcon } from "@/components/Icons";
import { getDonationUrl } from "@/lib/donation";

export const metadata: Metadata = {
  title: "Support WordTap",
  description: "Help keep WordTap free and accessible. Support independent language learning development with an optional donation.",
};

const features = [
  "Save and translate words from subtitles and websites",
  "Easy and Hard practice with the four-stage learning flow",
  "Spaced repetition and pronunciation practice",
  "Curated vocabulary decks and supported languages",
  "Browser extension and desktop player",
  "Export your saved vocabulary anytime",
];

export default function SupportPage() {
  const donationUrl = getDonationUrl(process.env.WORDTAP_DONATION_URL);
  return (
    <AppShell>
      <div className="mx-auto grid max-w-4xl gap-8 py-6 sm:py-12">
        <header className="grid justify-items-center gap-4 text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-subtitle/40 bg-subtitle/15 px-4 py-1.5 text-xs font-bold text-ink">
            <StarIcon size={14} filled className="text-amber-700 dark:text-subtitle" /> Community supported
          </span>
          <h1 className="max-w-2xl text-3xl font-extrabold tracking-tight text-ink sm:text-5xl">Learn freely. Support if you can.</h1>
          <p className="max-w-xl text-sm leading-relaxed text-muted sm:text-base">WordTap is an independent project built to make learning languages from the things you love accessible to everyone.</p>
        </header>
        <div className="grid gap-5 md:grid-cols-2">
          <section className="apple-card grid content-start gap-5 p-6 sm:p-8">
            <div className="space-y-2">
              <span className="rounded-full border border-ok/30 bg-ok/10 px-3 py-1 text-xs font-bold text-ok-ink">100% free</span>
              <h2 className="text-2xl font-extrabold text-ink">All learners welcome</h2>
              <p className="text-sm text-muted">No paid learning tier. No subscription required.</p>
            </div>
            <ul className="grid gap-3 text-sm text-ink">
              {features.map((feature) => (
                <li key={feature} className="flex items-start gap-2.5"><CheckIcon size={16} className="mt-0.5 shrink-0 text-ok" /><span>{feature}</span></li>
              ))}
            </ul>
            <Link href="/practice" className="btn w-full min-h-12 justify-center font-bold">Start learning for free</Link>
          </section>
          <section className="apple-card grid content-start gap-5 border-2 border-subtitle bg-gradient-to-b from-subtitle/10 to-transparent p-6 sm:p-8">
            <div className="grid h-12 w-12 place-items-center rounded-2xl border border-subtitle/40 bg-subtitle/20 text-2xl text-ink" aria-hidden="true">&#9829;</div>
            <div className="space-y-2">
              <h2 className="text-2xl font-extrabold text-ink">Support WordTap</h2>
              <p className="text-sm leading-relaxed text-muted">If WordTap helps you, an optional contribution helps cover hosting, translation services, and continued development. Every contribution makes a difference.</p>
            </div>
            {donationUrl ? (
              <a href={donationUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary min-h-12 w-full justify-center font-extrabold">Make a donation</a>
            ) : (
              <div role="status" className="rounded-xl border border-line bg-surface p-4 text-sm text-muted"><strong className="block text-ink">Donations coming soon</strong>Thank you for your interest in supporting WordTap. The payment link is not available yet.</div>
            )}
            <p className="text-center text-xs text-muted">Completely optional. Your learning features stay the same whether you donate or not.</p>
          </section>
        </div>
        <section className="apple-card grid gap-4 p-5 sm:p-7">
          <h2 className="text-lg font-extrabold text-ink">Frequently asked questions</h2>
          <div className="divide-y divide-line text-sm">
            {[
              ["Do I have to donate?", "No. Donations are voluntary and never required to use WordTap's learning features."],
              ["What does my support fund?", "Hosting, translation and dictionary services, maintenance, and improvements to the web app, extension, and desktop player."],
              ["Are there any usage limits?", "There are no paid access tiers. Technical rate limits and service availability still apply to keep WordTap reliable for everyone."],
            ].map(([question, answer]) => <div key={question} className="space-y-1 py-3 first:pt-0 last:pb-0"><h3 className="font-bold text-ink">{question}</h3><p className="leading-relaxed text-muted">{answer}</p></div>)}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
