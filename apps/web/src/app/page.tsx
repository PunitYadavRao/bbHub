import type { CampusStats } from "@bbhub/contracts";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { NavAuthButton } from "@/components/landing/auth-button";
import { DROP_LINES, FEATURES, PEEK, VAULT_LINES } from "@/components/landing/content";
import { DropCountdown } from "@/components/landing/countdown";
import { Creed } from "@/components/landing/creed";
import { DotField } from "@/components/landing/dot-field";
import { DropField } from "@/components/landing/drop-field";
import { LineIcon, type LineIconName } from "@/components/landing/line-icons";
import { SiteShell } from "@/components/landing/site-shell";
import { apiFetch } from "@/lib/api";
import "./landing.css";

export const metadata: Metadata = {
  title: "BBHub | We’ve got your back, you’ve got the bench",
  description: "BBHub: we’ve got your back, you’ve got the bench.",
};

const NAV = [
  ["Inside", "#inside"],
  ["9 PM drop", "#drop"],
  ["Privacy", "#vault"],
  ["Feed", "/home"],
] as const;

/** The landing's headline numbers come from here; re-read at most once a minute. */
export const revalidate = 60;

/** Real counts for Rishihood, or null when the API can't be reached (the numbers just hide). */
async function getStats(): Promise<CampusStats | null> {
  try {
    return await apiFetch<CampusStats>("/campuses/rishihood-university/stats", {
      nextRevalidate: 60,
    });
  } catch {
    return null;
  }
}

function plural(count: number, one: string, many: string) {
  return `${count.toLocaleString("en-IN")} ${count === 1 ? one : many}`;
}

/** The two clear next steps, used in the hero and the closing section. */
function Ctas() {
  return (
    <div className="btns">
      <Link href="/join" className="btn btn-dark">
        Take your seat →
      </Link>
      <Link href="/home" className="btn btn-line">
        See today&apos;s posts (Read free)
      </Link>
    </div>
  );
}

function Row({
  id,
  no,
  tags,
  title,
  art,
  lines,
  children,
}: {
  id: string;
  no: string;
  tags: string;
  title: string;
  art: LineIconName;
  lines: string[];
  children?: React.ReactNode;
}) {
  return (
    <article id={id} className="feat reveal">
      <div className="panel screen">
        <span className="brk" aria-hidden="true" />
        <span className="screen-no" aria-hidden="true">
          {no}
        </span>
        <LineIcon name={art} />
        {children}
      </div>
      <div>
        <p className="mono fhead">
          <span>{no}</span>
          {tags}
        </p>
        <h3>{title}</h3>
        <ol className="facts">
          {lines.map((line, index) => (
            <li key={line}>
              <span className="mono">0{index + 1}</span>
              {line}
            </li>
          ))}
        </ol>
      </div>
    </article>
  );
}

export default async function LandingPage() {
  const stats = await getStats();
  const students = stats
    ? plural(stats.studentsCount, "verified student", "verified students")
    : null;
  const postsToday = stats ? plural(stats.postsTodayCount, "post today", "posts today") : null;

  return (
    <SiteShell
      nav={
        <nav aria-label="Main">
          {NAV.map(([label, href]) => (
            <Link key={href} href={href}>
              {label}
            </Link>
          ))}
        </nav>
      }
      action={<NavAuthButton />}
    >
      <main>
        <section className="hero">
          {/* unoptimized: resizing or recompressing would smear the dither pattern. */}
          <Image
            src="/temple.png"
            alt=""
            width={1472}
            height={824}
            unoptimized
            priority
            className="temple"
          />
          <div className="peek">
            <DotField />
          </div>
          <div className="stage">
            <div className="hero-copy">
              <span className="brk" aria-hidden="true" />
              <p className="mono eyebrow">Anonymous campus / Rishihood only</p>
              <h1>
                <span>Say anything.</span> <span className="grey">Stay anonymous.</span>
              </h1>
              <p className="lede">
                Your campus back row, now online. Spill the tea, roast the mess food, steal the 9 PM
                crown. No name, no roll number, just your secret alias.
              </p>
              <Ctas />
            </div>
            <ul className="posts" aria-label="Sneak peek: an example post">
              <li>
                <LineIcon name="mask" />
                <p>
                  <b>{PEEK.alias}</b>
                  {PEEK.text}
                </p>
              </li>
            </ul>
            <p className="law-card">
              <b>Student-run.</b> Not affiliated with any university administration.
            </p>
            <span className="mono tag">Sneak peek, example post</span>
          </div>
        </section>

        <section className="band" aria-label="What BBHub is">
          <DropField />
          <div className="band-copy">
            <Creed />
            <a href="#drop" className="btn btn-ghost">
              How the drop works
            </a>
          </div>
          {/* DropField sets data-drop="on" from each landing until the next drop, showing the card. */}
          <div className="band-art">
            <div className="drop-card">
              <LineIcon name="mask" />
              <p>
                <b>Tonight&apos;s 9 PM drop</b>
                One question for the whole campus. The best answer wears the crown for 24 hours.
              </p>
            </div>
          </div>
          {stats && (
            <div className="band-stats">
              <p className="mono">Rishihood right now</p>
              <ul>
                <li>
                  <b>{stats.studentsCount.toLocaleString("en-IN")}</b>
                  {stats.studentsCount === 1 ? "verified student" : "verified students"}
                </li>
                <li>
                  <b>{stats.postsTodayCount.toLocaleString("en-IN")}</b>
                  {stats.postsTodayCount === 1 ? "post today" : "posts today"}
                </li>
              </ul>
            </div>
          )}
        </section>

        <section id="inside" className="section bench">
          <div className="bench-panel">
            <div className="mono bench-bar">
              <span>BBHub</span>
              <span className="bench-crumbs">
                Home / Campus / <b>Inside the Bench</b>
              </span>
              {students && <span className="bench-live">{students}</span>}
            </div>
            <div className="bench-head reveal">
              <h2>Inside the Bench</h2>
              <span className="bench-stamp" aria-hidden="true">
                Campus
                <br />
                Edition
              </span>
            </div>
            <p className="mono bench-sub">
              [bbhub.app // 2026] &nbsp;The campus stuff you check every day, without your name on
              it.
            </p>
            <div className="grid">
              {FEATURES.map((feature, index) => (
                <article
                  key={feature.id}
                  className={`card reveal${index === 0 ? " card-lead" : ""}`}
                >
                  <span className="brk" aria-hidden="true" />
                  <div className="card-top">
                    <span className="bench-no">0{index + 1}</span>
                    {index === 0 ? (
                      <span className="mono bench-ticket">Live at 21:00</span>
                    ) : (
                      <LineIcon name={feature.art} />
                    )}
                  </div>
                  <h3>{feature.title}</h3>
                  <p>{feature.blurb}</p>
                  <div className="card-foot mono">
                    <ul className="meta">
                      {feature.tags.slice(1).map((tag) => (
                        <li key={tag}>{tag}</li>
                      ))}
                    </ul>
                    <span className="bench-pill">{feature.tags[0]}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="section board">
          <div className="bench-panel">
            <div className="mono bench-bar">
              <span>BBHub</span>
              <span className="bench-crumbs">
                Home / <b>How it works</b>
              </span>
              <span className="bench-live">{postsToday ?? "Drop at 21:00 IST"}</span>
            </div>
            <Row
              id="drop"
              no="01"
              tags="Nightly / 9 PM IST"
              title="The 9 PM drop"
              art="crown"
              lines={DROP_LINES}
            >
              <DropCountdown />
            </Row>
            <Row
              id="vault"
              no="02"
              tags="Privacy"
              title="Your name stays in the vault"
              art="lock"
              lines={VAULT_LINES}
            >
              <p className="mono vault-card" aria-hidden="true">
                <span>
                  email <b className="redact">you@rishihood.edu.in</b>
                </span>
                <span>
                  shown as <b className="alias">Blue Lantern 7</b>
                </span>
              </p>
            </Row>
          </div>
        </section>

        <section className="section closer" aria-labelledby="closer-title">
          <div className="closer-panel">
            <span className="brk" aria-hidden="true" />
            <p className="mono closer-kicker">
              <span>03</span> Rishihood University
            </p>
            <h2 id="closer-title">Ready to grab a seat on the bench?</h2>
            <p className="closer-copy">
              Sign in once with your Rishihood Google account. After that you post under an alias,
              never your name.
              {stats && stats.studentsCount > 0
                ? ` ${students} so far${stats.postsTodayCount > 0 ? `, ${postsToday}` : ""}.`
                : ""}
            </p>
            <Ctas />
          </div>
        </section>
      </main>

      <footer className="trust">
        <p>
          <b>Student-run by CS &amp; AI undergrads</b> · Not affiliated with university
          administration
        </p>
        <nav aria-label="Legal">
          <Link href="/guidelines">Community Rules</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/grievance">Grievance</Link>
        </nav>
      </footer>
    </SiteShell>
  );
}
