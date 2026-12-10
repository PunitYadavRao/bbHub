import type { Metadata } from "next";
import Link from "next/link";
import { LegalDoc, Section, Table } from "@/components/legal-doc";

export const metadata: Metadata = {
  title: "Privacy Policy | BBHub",
  description:
    "How BBHub collects, protects and deletes your data. Emails are stored encrypted and never shown publicly, posts are anonymous by default, and you can export or erase your account anytime.",
  alternates: { canonical: "/privacy" },
};

const sections = [
  { id: "who", title: "1. Who we are" },
  { id: "collect", title: "2. What we collect" },
  { id: "never", title: "3. What we never store" },
  { id: "use", title: "4. How we use data" },
  { id: "anonymity", title: "5. Anonymity & aliases" },
  { id: "sharing", title: "6. Sharing" },
  { id: "cookies", title: "7. Cookies" },
  { id: "retention", title: "8. Retention" },
  { id: "security", title: "9. Security" },
  { id: "rights", title: "10. Your rights" },
  { id: "children", title: "11. Minors" },
  { id: "changes", title: "12. Changes" },
  { id: "contact", title: "13. Contact & grievances" },
];

export default function PrivacyPage() {
  return (
    <LegalDoc
      eyebrow="Privacy"
      title="Privacy Policy"
      updated="2 December 2026"
      badge="Aligned with India's DPDP Act 2023 & IT Rules 2021"
      sections={sections}
    >
      <p className="lead">
        BBHub is a student-run platform. We collect the minimum needed to verify that you belong to
        a campus, keep the community safe, and let you post anonymously. We do not sell your data,
        and we do not show ads.
      </p>

      <Section id="who" title="1. Who we are">
        <p>
          BBHub (&ldquo;we&rdquo;, &ldquo;us&rdquo;) operates bbhub.app and related services. For
          personal data processed through the platform we act as the data fiduciary under the
          Digital Personal Data Protection Act, 2023. BBHub is independent and is not affiliated
          with, or endorsed by, any university administration.
        </p>
      </Section>

      <Section id="collect" title="2. What we collect">
        <Table
          rows={[
            [
              "Verification",
              "The college email you sign in with, stored encrypted. See section 3 for how it is handled.",
            ],
            [
              "Account",
              "Campus membership, optional public handle, karma, and ban or moderation status.",
            ],
            [
              "Content",
              "Posts, comments, votes, poll answers, reports, and uploaded images (metadata removed).",
            ],
            [
              "Technical",
              "Device and browser type, coarse location from IP, and request logs for abuse prevention.",
            ],
            ["Support", "Messages you send to our grievance or support desks."],
          ]}
        />
        <p>Reading BBHub requires no account and no personal data beyond standard server logs.</p>
      </Section>

      <Section id="never" title="3. What we never store">
        <ul>
          <li>
            <strong>Your email in readable form.</strong> We keep a salted HMAC-SHA256 digest of
            your lower-cased email to stop duplicate accounts and enforce bans, and a copy of the
            email encrypted with AES-256-GCM. Only BBHub&rsquo;s super administrators can decrypt
            it, to enforce these rules, and every time they do is recorded in an audit log. It is
            never shown to other users or campus moderators.
          </li>
          <li>
            <strong>Image metadata.</strong> EXIF data, including GPS coordinates, is stripped from
            every upload.
          </li>
          <li>
            <strong>Long-term IP addresses.</strong> IP addresses are rotated daily.
          </li>
          <li>
            <strong>Sensitive categories</strong> such as religion, caste, health or biometrics.
          </li>
        </ul>
      </Section>

      <Section id="use" title="4. How we use data">
        <ul>
          <li>Verify campus membership and operate your account.</li>
          <li>Rank feeds, run the 9 PM Drop, leaderboards and other campus modules.</li>
          <li>Prevent spam, ban evasion, doxxing and other abuse, including rate limiting.</li>
          <li>Respond to reports, takedown requests and legal obligations.</li>
          <li>Keep the service reliable and secure.</li>
        </ul>
      </Section>

      <Section id="anonymity" title="5. Anonymity &amp; aliases">
        <p>
          By default you post under a per-thread alias such as &ldquo;Blue Lantern 7&rdquo;. Aliases
          are derived with a keyed hash of your account and the thread, so the same person looks
          different in different threads. Public pages and APIs never expose your account ID or
          email digest.
        </p>
        <p>
          Anonymous to the public does not mean unaccountable. Our servers know which account wrote
          and reported what, and BBHub&rsquo;s super administrators can see it to enforce rules;
          each look is logged. Outside BBHub we disclose that link only to comply with a valid legal
          order, or to prevent imminent harm.
        </p>
      </Section>

      <Section id="sharing" title="6. Sharing">
        <p>We do not sell personal data. We share it only with:</p>
        <ul>
          <li>
            <strong>Infrastructure providers</strong> that host, deliver email for, and protect the
            service (cloud hosting, email delivery, bot protection such as Cloudflare Turnstile),
            bound by confidentiality.
          </li>
          <li>
            <strong>Authorities</strong> when required by Indian law or a valid legal process.
          </li>
          <li>
            <strong>Campus moderators</strong>, who see reports and moderation context for their own
            campus only, never your email or account identity.
          </li>
        </ul>
      </Section>

      <Section id="cookies" title="7. Cookies">
        <p>
          We use a strictly necessary session cookie to keep you signed in, and security tokens to
          stop automated abuse. We do not use advertising or cross-site tracking cookies.
        </p>
      </Section>

      <Section id="retention" title="8. Retention">
        <Table
          rows={[
            ["Account data", "Until you delete your account."],
            [
              "Posts & comments",
              "Until deleted by you or moderators. On account deletion you choose to anonymise or remove them.",
            ],
            ["Verification codes", "Expire within minutes and are not kept afterwards."],
            ["Logs", "Short rolling window for security and abuse investigation."],
          ]}
        />
      </Section>

      <Section id="security" title="9. Security">
        <p>
          Traffic is encrypted in transit. Access to data is campus-scoped and enforced both in our
          API and in database row-level security. No system is perfectly secure, so if a breach
          affects you we will notify you and the relevant authority as the law requires.
        </p>
      </Section>

      <Section id="rights" title="10. Your rights">
        <ul>
          <li>Access and export your data as JSON.</li>
          <li>Correct or update your profile and handle.</li>
          <li>Erase your account, with the option to anonymise or remove your content.</li>
          <li>Revoke all active sessions on every device.</li>
          <li>Withdraw consent and raise a grievance.</li>
        </ul>
        <p>
          Signed-in users can do all of this instantly from the{" "}
          <Link href="/grievance">Grievance &amp; Data Rights</Link> page.
        </p>
      </Section>

      <Section id="children" title="11. Minors">
        <p>
          BBHub is for college and university students. We do not knowingly collect data from anyone
          under 16. If you believe a minor has registered, contact us and we will remove the
          account.
        </p>
      </Section>

      <Section id="changes" title="12. Changes">
        <p>
          We will update this page and its date when practices change. Material changes will be
          announced in the product before they take effect.
        </p>
      </Section>

      <Section id="contact" title="13. Contact &amp; grievances">
        <div className="legal-callout">
          <strong>Grievance Officer</strong> · BBHub Trust &amp; Safety Desk
          <br />
          Email: <a href="mailto:grievance@bbhub.app">grievance@bbhub.app</a>
          <br />
          Acknowledgement within 24 hours · resolution within 15 days · urgent doxxing or takedown
          requests within 72 hours.
        </div>
      </Section>
    </LegalDoc>
  );
}
