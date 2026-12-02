"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarDays, CheckCircle2, Trophy, Users } from "lucide-react";
import { CmsContentMessage, useCmsContent } from "@/components/use-cms-content";
import { getAurathonSponsors, getAurathonWinners, type CmsRecord } from "@/lib/cms-content";

function lines(value: string) {
  return value.split("\n").map((line) => line.trim()).filter(Boolean);
}

function pair(value: string) {
  const separator = value.indexOf("|");
  return separator < 0
    ? [value.trim(), ""]
    : [value.slice(0, separator).trim(), value.slice(separator + 1).trim()];
}

function SponsorShowcase({ edition, compact = false }: { edition: CmsRecord; compact?: boolean }) {
  const sponsors = getAurathonSponsors(edition);
  return (
    <section className={`rounded-[30px] border border-[#ffb347]/20 bg-gradient-to-br from-[#ffb347]/[0.08] via-white/[0.04] to-[#0b1c2b] ${compact ? "p-6" : "p-8 sm:p-10"}`}>
      <div className="text-sm font-semibold uppercase tracking-[0.2em] text-[#ffb347]">Our partners · {edition.year}</div>
      <h2 className={`mt-3 font-black text-white ${compact ? "text-2xl" : "text-3xl sm:text-4xl"}`}>
        {compact ? "Sponsors" : "Back the next generation of builders."}
      </h2>
      {!compact ? (
        <p className="mt-3 max-w-2xl leading-7 text-slate-300">
          AURATHON connects forward-thinking organizations with ambitious student innovators. Partner with us to support ideas with real-world potential.
        </p>
      ) : null}
      {sponsors.length ? (
        <div className={`mt-7 grid gap-4 ${compact ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"}`}>
          {sponsors.map((sponsor, index) => (
            <div key={`${sponsor.name}-${index}`} className="rounded-2xl border border-white/10 bg-slate-950/40 p-3 text-center">
              <div className="relative flex aspect-[3/2] items-center justify-center overflow-hidden rounded-xl bg-white p-3">
                {sponsor.logo ? (
                  <Image unoptimized fill sizes="(max-width: 640px) 45vw, 18vw" src={sponsor.logo} alt={`${sponsor.name} logo`} className="object-contain p-3" />
                ) : (
                  <span className="text-sm font-bold text-slate-800">{sponsor.name}</span>
                )}
              </div>
              <div className="mt-3 text-sm font-semibold text-white">{sponsor.name}</div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-6 rounded-2xl border border-dashed border-white/15 p-5 text-sm text-slate-300">
          Your organization could be featured here as an AURATHON partner.
        </p>
      )}
      {!compact ? (
        <Link href="/contact" className="mt-7 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#ffb347] to-[#f16b54] px-5 py-3 text-sm font-bold text-slate-950">
          Discuss a partnership <ArrowRight size={16} />
        </Link>
      ) : null}
    </section>
  );
}

function WinnersShowcase({ edition, compact = false }: { edition: CmsRecord; compact?: boolean }) {
  const winners = getAurathonWinners(edition);
  if (!winners.length) return null;

  return (
    <section className={`rounded-[30px] border border-white/10 bg-[#091b2a] ${compact ? "p-6" : "p-8 sm:p-10"}`}>
      <div className="text-sm font-semibold uppercase tracking-[0.2em] text-[#ffb347]">Winners · {edition.year}</div>
      <h2 className={`mt-3 font-black text-white ${compact ? "text-2xl" : "text-3xl sm:text-4xl"}`}>
        {compact ? "Winning teams" : "The teams that turned ideas into impact."}
      </h2>
      <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {winners.map((winner, index) => (
          <article key={`${winner.placement}-${winner.team}-${index}`} className="overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.04]">
            {winner.image ? (
              <div className="relative aspect-[4/3] bg-slate-900">
                <Image unoptimized fill sizes="(max-width: 640px) 90vw, 30vw" src={winner.image} alt={`${winner.team} winner`} className="object-cover" />
              </div>
            ) : null}
            <div className="p-5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#ffb347]">
                <Trophy size={15} /> {winner.placement}
              </div>
              <h3 className="mt-3 text-xl font-black text-white">{winner.team}</h3>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export default function AurathonPage() {
  const { content, loaded, storageError } = useCmsContent();
  const editions = [...content.aurathonEditions].sort((left, right) => Number(right.year) - Number(left.year));
  const currentEdition = editions[0];

  if (!loaded) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <CmsContentMessage loading={!storageError} />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
      <section className="grid items-center gap-10 pb-20 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <div className="text-sm font-semibold uppercase tracking-[0.2em] text-[#ffb347]">AURATHON</div>
          {currentEdition ? (
            <>
              <h1 className="mt-4 text-5xl font-black tracking-[-0.05em] text-white sm:text-6xl">
                {currentEdition.subtitle || currentEdition.title}
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-8 text-slate-200">{currentEdition.description}</p>
            </>
          ) : (
            <>
              <h1 className="mt-4 text-5xl font-black tracking-[-0.05em] text-white sm:text-6xl">Build what the future needs.</h1>
              <p className="mt-6 max-w-xl text-lg leading-8 text-slate-200">A new AURATHON edition will be announced soon.</p>
            </>
          )}
          <div className="mt-8 flex flex-wrap gap-4">
            <Link href="/join" className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#ffb347] to-[#f16b54] px-6 py-3 text-sm font-semibold text-slate-950">
              Register interest <ArrowRight size={16} />
            </Link>
            <Link href="/gallery" className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-6 py-3 text-sm font-semibold text-white">
              View media archive
            </Link>
            <Link href="/contact" className="inline-flex items-center gap-2 rounded-full border border-[#ffb347]/30 bg-[#ffb347]/10 px-6 py-3 text-sm font-semibold text-[#ffdca8]">
              Sponsor AURATHON <ArrowRight size={16} />
            </Link>
          </div>
        </div>

        {currentEdition ? (
          <div className="relative overflow-hidden rounded-[32px] border border-white/10 bg-[linear-gradient(135deg,#0d2134,#112234,#0a1d2d)] p-6 shadow-[0_25px_80px_rgba(11,25,40,0.6)]">
            {currentEdition.image ? <Image unoptimized fill sizes="(max-width: 1024px) 100vw, 45vw" src={currentEdition.image} alt={`${currentEdition.title} artwork`} className="object-cover opacity-25" /> : null}
            <div className="relative rounded-[24px] border border-white/10 bg-slate-950/50 p-5 backdrop-blur-sm">
              <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#ffb347]">{currentEdition.year} edition · current</div>
              <div className="mt-4 text-4xl font-black text-white">{currentEdition.title}</div>
              <div className="mt-6 space-y-4 text-sm text-slate-200">
                {lines(currentEdition.stats).map((stat, index) => {
                  const [value, label] = pair(stat);
                  const icons = [CalendarDays, Users, CheckCircle2, Trophy];
                  const Icon = icons[index % icons.length];
                  return <div key={`${value}-${label}`} className="flex items-center gap-3"><Icon size={18} className="text-[#ffb347]" /> {value}{label ? ` ${label}` : ""}</div>;
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-[32px] border border-dashed border-white/10 p-10 text-center text-slate-300">
            Create an edition in the admin preview to feature it here.
          </div>
        )}
      </section>

      {currentEdition ? (
        <>
          <section className="mb-8 rounded-[30px] border border-white/10 bg-white/5 p-8">
            <div className="text-sm font-semibold uppercase tracking-[0.2em] text-[#ffb347]">Theme & tracks</div>
            <h2 className="mt-3 text-3xl font-black text-white">Ideas with real technical depth.</h2>
            <div className="mt-6 flex flex-wrap gap-2">
              {lines(currentEdition.tracks).map((track) => (
                <span key={track} className="rounded-full border border-white/10 bg-slate-950/30 px-3 py-2 text-sm text-slate-200">{track}</span>
              ))}
            </div>
          </section>

          <div className="mb-8">
            <SponsorShowcase edition={currentEdition} />
          </div>

          <div className="mb-20">
            <WinnersShowcase edition={currentEdition} />
          </div>

          <section className="mb-20">
            <div className="mb-8">
              <div className="text-sm font-semibold uppercase tracking-[0.2em] text-[#ffb347]">FAQs</div>
              <h2 className="mt-3 text-3xl font-black text-white sm:text-5xl">What to know before joining.</h2>
            </div>
            <div className="space-y-4">
              {lines(currentEdition.faqs).map((faq) => {
                const [question, answer] = pair(faq);
                return (
                  <div key={question} className="rounded-[24px] border border-white/10 bg-white/5 p-6">
                    <h3 className="text-xl font-bold text-white">{question}</h3>
                    <p className="mt-2 text-slate-200">{answer}</p>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      ) : null}

      {editions.length > 1 ? (
        <section className="mb-16">
          <div className="mb-8">
            <div className="text-sm font-semibold uppercase tracking-[0.2em] text-[#ffb347]">Past editions</div>
            <h2 className="mt-3 text-3xl font-black text-white sm:text-5xl">The AURATHON archive.</h2>
            <p className="mt-3 max-w-2xl text-slate-300">Explore previous editions, their partners, winning teams, and event history.</p>
          </div>
          <div className="space-y-4">
            {editions.slice(1).map((edition) => (
              <details key={edition.id} className="group rounded-[28px] border border-white/10 bg-white/[0.04]">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-[28px] p-6 hover:bg-white/[0.03]">
                  <span>
                    <span className="block text-xs font-semibold uppercase tracking-[0.18em] text-[#ffb347]">{edition.year} edition · archive</span>
                    <span className="mt-2 block text-xl font-black text-white sm:text-2xl">{edition.title}</span>
                    <span className="mt-2 block max-w-3xl text-sm leading-6 text-slate-300">{edition.history || edition.description}</span>
                  </span>
                  <span className="shrink-0 rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-[#ffdca8] group-open:hidden">View archive</span>
                  <span className="hidden shrink-0 rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-[#ffdca8] group-open:inline">Hide details</span>
                </summary>
                <div className="space-y-6 border-t border-white/10 p-6">
                  {edition.image ? (
                    <div className="relative aspect-[16/5] overflow-hidden rounded-2xl border border-white/10 bg-slate-900">
                      <Image unoptimized fill sizes="(max-width: 768px) 90vw, 80vw" src={edition.image} alt={`${edition.title} artwork`} className="object-cover" />
                    </div>
                  ) : null}
                  <div className="grid gap-6 lg:grid-cols-2">
                    <div className="rounded-2xl border border-white/10 bg-slate-950/30 p-5">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-slate-300">Statistics</h3>
                      <ul className="mt-3 space-y-2 text-sm text-slate-200">{lines(edition.stats).map((stat) => <li key={stat}>{pair(stat).join(" ")}</li>)}</ul>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-slate-950/30 p-5">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-slate-300">Tracks</h3>
                      <ul className="mt-3 space-y-2 text-sm text-slate-200">{lines(edition.tracks).map((track) => <li key={track}>{track}</li>)}</ul>
                    </div>
                  </div>
                  <SponsorShowcase edition={edition} compact />
                  <WinnersShowcase edition={edition} compact />
                  {lines(edition.faqs).length ? (
                    <div className="rounded-2xl border border-white/10 bg-slate-950/30 p-5">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-slate-300">FAQs</h3>
                      <ul className="mt-3 space-y-3 text-sm text-slate-200">{lines(edition.faqs).map((faq) => {
                        const [question, answer] = pair(faq);
                        return <li key={question}><strong>{question}</strong><br />{answer}</li>;
                      })}</ul>
                    </div>
                  ) : null}
                </div>
              </details>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
