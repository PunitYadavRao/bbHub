import type { Metadata } from "next";
import Link from "next/link";
import { FiAlertTriangle, FiMail, FiShield } from "react-icons/fi";

export const metadata: Metadata = {
  title: "Contact | BBHub",
  description:
    "Reach BBHub for support, takedown requests, college data corrections and grievances.",
  alternates: { canonical: "/contact" },
};

const cards = [
  {
    icon: FiShield,
    title: "Grievances & takedowns",
    email: "grievance@bbhub.app",
    note: "24h acknowledgement, 15 day resolution, 72h for urgent doxxing.",
  },
  {
    icon: FiMail,
    title: "Support & feedback",
    email: "hello@bbhub.app",
    note: "Verification trouble, bugs, and ideas.",
  },
  {
    icon: FiAlertTriangle,
    title: "College data & logos",
    email: "grievance@bbhub.app",
    note: "Wrong name, domain or logo? Universities can request corrections or removal.",
  },
];

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="font-mono-label text-[11px] text-[#E8262B]">Contact</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#0d0d0d]">Get in touch</h1>
        <p className="mt-2 text-sm text-[#555]">
          Signed in? Export or delete your data instantly on{" "}
          <Link href="/grievance" className="text-[#E8262B] underline">
            Grievance &amp; Data Rights
          </Link>
          .
        </p>
      </div>
      {cards.map(({ icon: Icon, title, email, note }) => (
        <div key={title} className="rounded-2xl border border-[#e7e7e5] bg-white p-5">
          <p className="flex items-center gap-2 font-semibold text-[#0d0d0d]">
            <Icon className="size-4 text-[#E8262B]" /> {title}
          </p>
          <a
            href={`mailto:${email}`}
            className="mt-1 block font-mono text-sm text-[#0d0d0d] underline"
          >
            {email}
          </a>
          <p className="mt-1 text-xs text-[#6f6f6f]">{note}</p>
        </div>
      ))}
    </div>
  );
}
