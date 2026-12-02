import type { Metadata } from "next";
import Link from "next/link";
import { LegalDoc, Section } from "@/components/legal-doc";

export const metadata: Metadata = {
  title: "Terms of Service | BBHub",
  description:
    "The rules for using BBHub: who can post, what is allowed, and how we handle content and accounts.",
  alternates: { canonical: "/terms" },
};

const sections = [
  { id: "accept", title: "1. Acceptance" },
  { id: "eligibility", title: "2. Eligibility & verification" },
  { id: "accounts", title: "3. Your account" },
  { id: "content", title: "4. Your content" },
  { id: "conduct", title: "5. Acceptable use" },
  { id: "moderation", title: "6. Moderation & bans" },
  { id: "intermediary", title: "7. Intermediary status" },
  { id: "ip", title: "8. Logos & trademarks" },
  { id: "disclaimer", title: "9. Disclaimers" },
  { id: "liability", title: "10. Liability" },
  { id: "law", title: "11. Governing law" },
  { id: "contact", title: "12. Contact" },
];

export default function TermsPage() {
  return (
    <LegalDoc
      eyebrow="Terms"
      title="Terms of Service"
      updated="2 December 2026"
      badge="Read free, write verified"
      sections={sections}
    >
      <p className="lead">
        By using BBHub you agree to these terms. In short: anyone can read, verified students can
        write, and everyone must keep it a place students actually want to be.
      </p>

      <Section id="accept" title="1. Acceptance">
        <p>
          Using bbhub.app means you accept these Terms, our{" "}
          <Link href="/privacy">Privacy Policy</Link> and the{" "}
          <Link href="/guidelines">Community Guidelines</Link>. If you do not agree, do not use the
          service.
        </p>
      </Section>

      <Section id="eligibility" title="2. Eligibility &amp; verification">
        <ul>
          <li>You must be at least 16 and able to form a binding agreement.</li>
          <li>
            Posting, voting, commenting and reporting require verification with a college email on a
            domain mapped to your campus, or an approved fallback such as an ID review or vouches
            from verified students.
          </li>
          <li>
            You may not verify for a campus you do not belong to, or use disposable or shared
            emails.
          </li>
        </ul>
      </Section>

      <Section id="accounts" title="3. Your account">
        <p>
          You are responsible for activity on your account. Keep your sign-in secure and tell us if
          you suspect misuse. One person, one account: duplicate accounts and ban evasion are
          prohibited.
        </p>
      </Section>

      <Section id="content" title="4. Your content">
        <p>
          You keep ownership of what you post. You grant BBHub a worldwide, non-exclusive,
          royalty-free licence to host, display, rank, and distribute it on the service, including
          in public previews and search results, for as long as it is on BBHub. You confirm you have
          the right to post it and that it does not break the law or anyone&rsquo;s rights.
        </p>
      </Section>

      <Section id="conduct" title="5. Acceptable use">
        <p>You agree not to:</p>
        <ul>
          <li>
            Harass, threaten, or target individuals, or reveal anyone&rsquo;s identity or private
            information.
          </li>
          <li>
            Post hate speech, sexual content involving minors, non-consensual intimate imagery, or
            content that promotes violence or self-harm.
          </li>
          <li>
            Defame, impersonate, or make unverifiable accusations of crimes against named people.
          </li>
          <li>Spam, manipulate votes, scrape at scale, or attempt to deanonymise other users.</li>
          <li>Probe, disrupt, or bypass the security of the service.</li>
        </ul>
      </Section>

      <Section id="moderation" title="6. Moderation &amp; bans">
        <p>
          We and campus moderators may remove content, limit features, or suspend accounts that
          break these terms. Because we know which account wrote what, bans apply to the person, not
          just an alias. You can appeal through the grievance contact below.
        </p>
      </Section>

      <Section id="intermediary" title="7. Intermediary status">
        <p>
          BBHub is an intermediary under the Information Technology Act, 2000 and the IT
          (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021. Content is posted by
          users, not by us. We act on valid takedown notices and court or government orders and
          publish a grievance mechanism for this purpose.
        </p>
      </Section>

      <Section id="ip" title="8. Logos &amp; trademarks">
        <p>
          University names and logos on campus pages belong to their owners and are shown only to
          identify the campus. This is not an endorsement. Institutions may request correction or
          removal at <a href="mailto:grievance@bbhub.app">grievance@bbhub.app</a>.
        </p>
      </Section>

      <Section id="disclaimer" title="9. Disclaimers">
        <p>
          The service is provided &ldquo;as is&rdquo;. Posts reflect the opinions of individual
          students, not BBHub or any university, and may be inaccurate. Do not rely on them for
          admissions, medical, legal or financial decisions.
        </p>
      </Section>

      <Section id="liability" title="10. Liability">
        <p>
          To the extent permitted by law, BBHub is not liable for indirect or consequential losses,
          or for user content. Nothing in these terms limits liability that cannot be limited by
          law.
        </p>
      </Section>

      <Section id="law" title="11. Governing law">
        <p>These terms are governed by the laws of India. Courts in India have jurisdiction.</p>
      </Section>

      <Section id="contact" title="12. Contact">
        <div className="legal-callout">
          Questions or notices: <a href="mailto:grievance@bbhub.app">grievance@bbhub.app</a>
          <br />
          Data requests: <Link href="/grievance">Grievance &amp; Data Rights</Link>
        </div>
      </Section>
    </LegalDoc>
  );
}
