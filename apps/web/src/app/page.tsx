import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { NavAuthButton } from "@/components/landing/auth-button";
import { CREED, DROP_LINES, FEATURES, PEEK, VAULT_LINES } from "@/components/landing/content";
import { DropCountdown } from "@/components/landing/countdown";
import { DotField } from "@/components/landing/dot-field";
import { DropField } from "@/components/landing/drop-field";
import { LineIcon, type LineIconName } from "@/components/landing/line-icons";
import { SiteShell } from "@/components/landing/site-shell";
import "./landing.css";

export const metadata: Metadata = {
  title: "BBHub | We’ve got your back, you’ve got the bench",
  description: "BBHub: we’ve got your back, you’ve got the bench.",
};

const NAV = [
  ["Inside", "#inside"],
  ["9 PM drop", "#drop"],
  ["Privacy", "#vault"],
  ["Grievance", "/grievance"],
] as const;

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
      <div className="panel dots">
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

export default function LandingPage() {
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
              <p className="mono eyebrow">Anonymous campus / Rishihood only</p>
              <h1>
                <span>Say anything.</span> <span className="grey">Stay anonymous.</span>
              </h1>
              <p className="lede">
                Your campus back row, now online. Spill the tea, roast the mess food, steal the 9 PM
                crown. No name, no roll number, just your secret alias.
              </p>
              <div className="btns">
                <Link href="/join" className="btn btn-dark">
                  Take your seat
                </Link>
                <a href="#inside" className="btn btn-line">
                  Peek inside
                </a>
              </div>
              <p className="note">
                Log in with your @rishihood.edu.in or @nst.rishihood.edu.in Google account
              </p>
            </div>
            <ul className="posts" aria-label="Sneak peek: example posts">
              {PEEK.map((post) => (
                <li key={post.alias}>
                  <LineIcon name="mask" />
                  <p>
                    <b>{post.alias}</b>
                    {post.text}
                  </p>
                </li>
              ))}
            </ul>
            <span className="mono tag">Sneak peek, example posts</span>
          </div>
        </section>

        <div className="built">
          <p>Inside the bench</p>
          {FEATURES.map((feature) => (
            <span key={feature.id}>{feature.title}</span>
          ))}
        </div>

        <section className="band" aria-label="What BBHub is">
          <DropField />
          <div className="band-copy">
            <ul className="creed">
              {CREED.map(({ line, means }) => (
                <li key={line}>
                  <strong>{line}</strong>
                  <span>{means}</span>
                </li>
              ))}
            </ul>
            <a href="#drop" className="btn btn-ghost">
              How the drop works
            </a>
          </div>
          <div className="band-art" aria-hidden="true" />
        </section>

        <section id="inside" className="section">
          <div className="heading reveal">
            <h2>Inside the Bench</h2>
            <p>The campus stuff you check every day, without your name on it.</p>
          </div>
          <div className="grid">
            {FEATURES.map((feature, index) => (
              <article key={feature.id} className="card reveal">
                <div className="thumb dots">
                  <span className="mono badge">{feature.tags[0]}</span>
                  <LineIcon name={feature.art} />
                  <span className="num">0{index + 1}</span>
                </div>
                <div className="body">
                  <h3>{feature.title}</h3>
                  <p>{feature.blurb}</p>
                  <ul className="meta mono">
                    {feature.tags.slice(1).map((tag) => (
                      <li key={tag}>{tag}</li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="section">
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
          />
        </section>

        <p className="law">
          <b>Student-run.</b> Not affiliated with any university administration.
        </p>
      </main>

      <footer>
        <p>We’ve got your back , you’ve got the bench.</p>
        <div>
          <Link href="/join">Log in</Link>
          <Link href="/home">Feed</Link>
          <Link href="/grievance">Grievance</Link>
        </div>
      </footer>
    </SiteShell>
  );
}
