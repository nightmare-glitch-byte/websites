import { ArrowRight, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { isPublicRegistrationEnabled } from "@/lib/public-registration";

const benefits = [
  "Access to workshops, projects and technical sessions",
  "Mentorship from peers and senior leads",
  "Department and collaboration opportunities",
  "Participation in events, research and community initiatives",
];

export const instant = false;

export default async function JoinPage() {
  await connection();
  const registrationEnabled = isPublicRegistrationEnabled();

  return (
    <main className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
      <section className="grid gap-10 lg:grid-cols-[1fr_0.8fr] lg:items-center">
        <div>
          <div className="text-sm font-semibold uppercase tracking-[0.2em] text-[#ffb347]">Join AURA</div>
          <h1 className="mt-4 text-5xl font-black tracking-[-0.05em] text-white sm:text-6xl">
            Become part of the research and innovation culture.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-200">
            AURA is open to students who want to learn, build, collaborate, and contribute to a culture of curiosity and technical impact.
          </p>

          <div className="mt-8 space-y-4">
            {benefits.map((benefit) => (
              <div key={benefit} className="flex items-start gap-3 rounded-[20px] border border-white/10 bg-white/5 p-4">
                <CheckCircle2 className="mt-0.5 text-[#ffb347]" size={20} />
                <span className="text-slate-200">{benefit}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-[30px] border border-white/10 bg-[#091b2a] p-6 shadow-[0_25px_80px_rgba(7,17,28,0.55)]">
          <div className="space-y-4">
            {registrationEnabled ? (
              <>
                <p className="text-sm leading-6 text-slate-300">
                  Create a member account to apply. An administrator reviews each registration before sign-in is enabled.
                </p>
                <Link href="/login" className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ffb347] to-[#f16b54] px-6 py-3 text-sm font-semibold text-slate-950">
                  Start registration <ArrowRight size={16} />
                </Link>
              </>
            ) : (
              <>
                <p className="text-sm leading-6 text-slate-300">
                  Member registration is currently closed. Existing approved members can still sign in.
                </p>
                <Link href="/login" className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ffb347] to-[#f16b54] px-6 py-3 text-sm font-semibold text-slate-950">
                  Members login <ArrowRight size={16} />
                </Link>
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
