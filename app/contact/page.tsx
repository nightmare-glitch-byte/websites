import { BriefcaseBusiness, Camera, Mail, MapPin } from "lucide-react";
import { contactDetails } from "@/lib/contact-details";

const contactLinks = [
  {
    label: "LinkedIn",
    description: "Follow AURA GTBIT and connect with our community.",
    href: contactDetails.linkedin,
    external: true,
    icon: BriefcaseBusiness,
  },
  {
    label: "Instagram",
    description: "See updates, events, and moments from AURA.",
    href: contactDetails.instagram,
    external: true,
    icon: Camera,
  },
  {
    label: "Email",
    description: "Send us a message and our team will get back to you.",
    href: `mailto:${contactDetails.email}`,
    external: false,
    icon: Mail,
  },
];

export default function ContactPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
      <section className="mb-12 text-center">
        <div className="text-sm font-semibold uppercase tracking-[0.2em] text-[#ffb347]">Get in touch</div>
        <h1 className="mt-4 text-5xl font-black tracking-[-0.05em] text-white sm:text-6xl">Contact AURA</h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-slate-200">
          Have a question, collaboration idea, or want to learn more about AURA? Reach out or follow us online.
        </p>
      </section>

      <section aria-label="Contact links" className="grid gap-5 md:grid-cols-3">
        {contactLinks.map(({ label, description, href, external, icon: Icon }) => (
          <a
            key={label}
            href={href}
            target={external ? "_blank" : undefined}
            rel={external ? "noopener noreferrer" : undefined}
            className="group rounded-[28px] border border-white/10 bg-white/5 p-6 transition-colors hover:border-white/25 hover:bg-white/[0.08]"
          >
            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#ffb347] to-[#2ec5c4] text-slate-950">
              <Icon size={22} />
            </div>
            <h2 className="text-xl font-bold text-white">{label}</h2>
            <p className="mt-2 leading-6 text-slate-300">{description}</p>
            <p className="mt-5 break-all text-sm font-semibold text-[#8feaf0] group-hover:text-white">
              {label === "Email" ? contactDetails.email : `Visit AURA on ${label}`}
            </p>
          </a>
        ))}
      </section>

      <section className="mt-8 rounded-[28px] border border-white/10 bg-[#091b2a] p-6 sm:p-8">
        <div className="flex items-center gap-3 text-[#ffb347]">
          <MapPin size={20} />
          <h2 className="text-lg font-bold text-white">Visit us</h2>
        </div>
        <p className="mt-3 text-slate-300">{contactDetails.location}</p>
      </section>
    </main>
  );
}
