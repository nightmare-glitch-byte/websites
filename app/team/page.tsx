"use client";

import { useState } from "react";
import Image from "next/image";
import { Award, Users } from "lucide-react";
import { CmsContentMessage, useCmsContent } from "@/components/use-cms-content";
import { getTeamMemberName, getTeamMemberPosition } from "@/lib/cms-content";

export default function TeamPage() {
  const { content, loaded, storageError } = useCmsContent();
  const [selectedTeamId, setSelectedTeamId] = useState("current");
  const [founderBioExpanded, setFounderBioExpanded] = useState(false);
  const currentYear = content.teamYear || "2025-26";
  const archives = [...(content.teamArchives ?? [])].reverse();
  const selectedArchive = archives.find((archive) => archive.id === selectedTeamId);
  const members = selectedArchive
    ? (content.teamArchiveMembers ?? []).filter((member) => member.archiveId === selectedArchive.id)
    : content.team;
  const selectedLabel = selectedArchive
    ? `AURA Team ${selectedArchive.year}`
    : `Current · AURA Team ${currentYear}`;

  if (!loaded) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <CmsContentMessage loading={!storageError} />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
      <section className="mb-12 text-center">
        <div className="text-sm font-semibold uppercase tracking-[0.2em] text-[#ffb347]">Team</div>
        <h1 className="mt-4 text-5xl font-black tracking-[-0.05em] text-white sm:text-6xl">
          People shaping the AURA experience.
        </h1>
      </section>

      {content.founder?.name?.trim() ? (
        <section className="mb-12 grid gap-8 rounded-[32px] border border-white/10 bg-[#091b2a] p-6 sm:p-9 lg:grid-cols-[272px_1fr] lg:items-center">
          <div className="relative mx-auto flex h-64 w-64 items-center justify-center overflow-hidden rounded-[28px] bg-gradient-to-br from-[#ffb347] to-[#2ec5c4] text-slate-950 lg:mx-0">
            {content.founder.image ? (
              <Image
                unoptimized
                fill
                sizes="256px"
                src={content.founder.image}
                alt={content.founder.name}
                className="object-cover"
              />
            ) : (
              <Users size={42} />
            )}
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#ffb347]">Founder of AURA</div>
            <h2 className="mt-3 text-3xl font-black text-white">{content.founder.name}</h2>
            {content.founder.position ? (
              <p className="mt-2 text-lg font-semibold text-slate-200">{content.founder.position}</p>
            ) : null}
            {content.founder.year ? (
              <p className="mt-2 text-sm text-slate-400">Founded AURA in {content.founder.year}</p>
            ) : null}
            {content.founder.detail ? (
              <div className="mt-5 max-w-3xl">
                <p
                  id="founder-biography"
                  className={`leading-7 text-slate-300 ${founderBioExpanded ? "" : "line-clamp-3"}`}
                >
                  {content.founder.detail}
                </p>
                <button
                  type="button"
                  aria-expanded={founderBioExpanded}
                  aria-controls="founder-biography"
                  onClick={() => setFounderBioExpanded((expanded) => !expanded)}
                  className="mt-2 text-sm font-semibold text-[#8feaf0] hover:text-white"
                >
                  {founderBioExpanded ? "Show less" : "Read full biography"}
                </button>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      <div role="tablist" aria-label="AURA teams by year" className="mb-8 flex flex-wrap justify-center gap-3">
        <button
          id="team-tab-current"
          type="button"
          role="tab"
          aria-selected={!selectedArchive}
          aria-controls="team-roster-panel"
          onClick={() => setSelectedTeamId("current")}
          className={`rounded-full border px-5 py-3 text-sm font-semibold transition ${
            !selectedArchive
              ? "border-[#ffb347] bg-[#ffb347] text-slate-950"
              : "border-white/10 bg-white/5 text-slate-200 hover:border-white/30"
          }`}
        >
          {`Current · AURA Team ${currentYear}`}
        </button>
        {archives.map((archive) => (
          <button
            key={archive.id}
            id={`team-tab-${archive.id}`}
            type="button"
            role="tab"
            aria-selected={selectedArchive?.id === archive.id}
            aria-controls="team-roster-panel"
            onClick={() => setSelectedTeamId(archive.id)}
            className={`rounded-full border px-5 py-3 text-sm font-semibold transition ${
              selectedArchive?.id === archive.id
                ? "border-[#ffb347] bg-[#ffb347] text-slate-950"
                : "border-white/10 bg-white/5 text-slate-200 hover:border-white/30"
            }`}
          >
            {`AURA Team ${archive.year}`}
          </button>
        ))}
      </div>

      <section
        id="team-roster-panel"
        role="tabpanel"
        aria-labelledby={selectedArchive ? `team-tab-${selectedArchive.id}` : "team-tab-current"}
        className="grid gap-5 md:grid-cols-2 xl:grid-cols-3"
      >
        {members.map((member) => {
          const position = getTeamMemberPosition(member);
          const name = getTeamMemberName(member);
          return (
            <article key={member.id} className="rounded-[28px] border border-white/10 bg-white/5 p-6">
              <div className={`relative mb-5 flex h-56 w-56 items-center justify-center overflow-hidden rounded-2xl text-slate-950 ${
                member.image ? "bg-slate-900" : "bg-gradient-to-br from-[#ffb347] to-[#2ec5c4]"
              }`}>
                {member.image ? (
                  <Image
                    unoptimized
                    fill
                    sizes="224px"
                    src={member.image}
                    alt={name ? `${name}, ${position}` : position}
                    className="object-contain"
                  />
                ) : (
                  <Users size={28} />
                )}
              </div>
              {member.role ? (
                <div className="text-xs uppercase tracking-[0.18em] text-[#ffb347]">{member.role}</div>
              ) : null}
              <h2 className="mt-3 text-2xl font-black text-white">{position}</h2>
              {name ? <p className="mt-2 text-lg font-semibold text-slate-100">{name}</p> : null}
              {member.detail ? <p className="mt-3 text-slate-300">{member.detail}</p> : null}
            </article>
          );
        })}
        {members.length === 0 ? (
          <p className="col-span-full rounded-2xl border border-dashed border-white/10 p-8 text-center text-slate-300">
            {selectedArchive
              ? `No profiles were saved for AURA Team ${selectedArchive.year}.`
              : `Profiles for AURA Team ${currentYear} will appear here.`}
          </p>
        ) : null}
      </section>

      <section className="mt-20 rounded-[32px] border border-white/10 bg-[#091b2a] p-8 sm:p-10">
        <div className="flex items-center gap-3 text-[#ffb347]">
          <Award size={24} />
          <span className="text-sm font-semibold uppercase tracking-[0.2em]">{selectedLabel}</span>
        </div>
        <p className="mt-5 max-w-3xl text-lg leading-8 text-slate-200">
          {content.about.teamIntro}
        </p>
      </section>
    </main>
  );
}
