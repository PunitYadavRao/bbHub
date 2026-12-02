import type { Metadata } from "next";
import Link from "next/link";
import { LegalDoc, Section } from "@/components/legal-doc";

export const metadata: Metadata = {
  title: "Community Guidelines | BBHub",
  description:
    "Be funny, be honest, be kind. The simple rules that keep every campus's back bench worth sitting on.",
  alternates: { canonical: "/guidelines" },
};

const sections = [
  { id: "spirit", title: "1. The spirit" },
  { id: "do", title: "2. Do" },
  { id: "dont", title: "3. Don't" },
  { id: "qna", title: "4. Campus Q&A" },
  { id: "anon", title: "5. Anonymity isn't a shield" },
  { id: "report", title: "6. Reporting & appeals" },
];

export default function GuidelinesPage() {
  return (
    <LegalDoc
      eyebrow="Guidelines"
      title="Community Guidelines"
      updated="2 December 2026"
      sections={sections}
    >
      <p className="lead">
        The back bench is where the funniest, most honest campus talk happens. These rules exist so
        it stays that way.
      </p>

      <Section id="spirit" title="1. The spirit">
        <p>Roast ideas, mess food and exam schedules, not people. Punch up, never down.</p>
      </Section>

      <Section id="do" title="2. Do">
        <ul>
          <li>Share real experiences about classes, hostels, mess, placements and campus life.</li>
          <li>Give prospective students honest, specific answers in Campus Q&amp;A.</li>
          <li>Disclose when you have a stake, such as a club you run or a product you sell.</li>
          <li>Report content that breaks these rules instead of replying in kind.</li>
        </ul>
      </Section>

      <Section id="dont" title="3. Don't">
        <ul>
          <li>Name, photograph, or identify private individuals in a negative post.</li>
          <li>
            Share phone numbers, addresses, ID cards, screenshots of private chats or exam leaks.
          </li>
          <li>
            Post hate, sexual harassment, threats, or content about self-harm that encourages it.
          </li>
          <li>Accuse named people of crimes without proof, or spread rumours as fact.</li>
          <li>Brigade other campuses, farm votes, or run bots and multiple accounts.</li>
        </ul>
        <p>
          If you or someone you know is struggling, please reach out to a trusted person or a local
          helpline. In India, Tele-MANAS is available at <strong>14416</strong>.
        </p>
      </Section>

      <Section id="qna" title="4. Campus Q&amp;A">
        <p>
          Applicants ask, verified students answer. Be accurate, say what you know first-hand, and
          avoid promotional answers dressed as advice.
        </p>
      </Section>

      <Section id="anon" title="5. Anonymity isn't a shield">
        <p>
          Aliases hide you from the public, not from us. Serious violations lead to bans tied to
          your verified identity, and we cooperate with valid legal orders. See the{" "}
          <Link href="/privacy">Privacy Policy</Link>.
        </p>
      </Section>

      <Section id="report" title="6. Reporting &amp; appeals">
        <p>
          Use the report button on any post or comment. To appeal a removal or ban, or to request a
          takedown, email <a href="mailto:grievance@bbhub.app">grievance@bbhub.app</a>.
        </p>
      </Section>
    </LegalDoc>
  );
}
