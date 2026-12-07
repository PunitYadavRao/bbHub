"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RiArrowRightLine } from "react-icons/ri";
import { adminApi } from "@/lib/api";

export interface ModerationOverviewDay {
  date: string;
  posts: number;
  comments: number;
  reports: number;
  actions: number;
  autoHidden: number;
}

type Totals = Omit<ModerationOverviewDay, "date">;

export interface ModerationOverview {
  days: ModerationOverviewDay[];
  today: Totals;
  week: Totals;
  queue: { reported: number; hidden: number; priority: number };
}

const CHART_W = 560;
const ROW_H = 64;
const BAR_MAX = 18;

function niceMax(n: number) {
  if (n <= 5) return 5;
  const pow = 10 ** Math.floor(Math.log10(n));
  return Math.ceil(n / pow) * pow;
}

function shortDay(date: string) {
  const d = new Date(`${date}T00:00:00+05:30`);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(d);
}

/** One small column chart: a single measure per day, its own scale, hover for the day's values. */
function DayColumns({
  days,
  value,
  color,
  hover,
  onHover,
}: {
  days: ModerationOverviewDay[];
  value: (d: ModerationOverviewDay) => number;
  color: string;
  hover: number | null;
  onHover: (i: number | null) => void;
}) {
  const max = niceMax(Math.max(...days.map(value), 0));
  const slot = CHART_W / days.length;
  const barW = Math.min(BAR_MAX, slot - 6);
  return (
    <svg
      viewBox={`0 0 ${CHART_W} ${ROW_H + 1}`}
      width="100%"
      height={ROW_H + 1}
      preserveAspectRatio="none"
      aria-hidden="true"
      onMouseLeave={() => onHover(null)}
    >
      <line
        x1={0}
        x2={CHART_W}
        y1={ROW_H}
        y2={ROW_H}
        stroke="var(--admin-border)"
        strokeWidth={1}
      />
      {days.map((d, i) => {
        const v = value(d);
        const h = v === 0 ? 0 : Math.max(2, (v / max) * (ROW_H - 4));
        const x = i * slot + (slot - barW) / 2;
        const r = Math.min(4, h / 2, barW / 2);
        const y = ROW_H - h;
        return (
          <g key={d.date} onMouseEnter={() => onHover(i)}>
            <rect x={i * slot} y={0} width={slot} height={ROW_H} fill="transparent" />
            {h > 0 && (
              <path
                d={`M${x},${ROW_H} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${ROW_H} Z`}
                fill={color}
                opacity={hover === null || hover === i ? 1 : 0.35}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function ModerationOverviewCard() {
  const [data, setData] = useState<ModerationOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    adminApi<ModerationOverview>("/admin/moderation/overview")
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Couldn't load"));
  }, []);

  if (error) return null;
  if (!data) {
    return <div className="kr-card" style={{ height: 260, marginBottom: 20 }} aria-busy="true" />;
  }
  return <ModerationOverviewView data={data} />;
}

export function ModerationOverviewView({ data }: { data: ModerationOverview }) {
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const days = data.days;
  const active = hover !== null ? days[hover] : null;
  const maxPosts = niceMax(Math.max(...days.map((d) => d.posts + d.comments), 0));
  const maxReports = niceMax(Math.max(...days.map((d) => d.reports), 0));
  const stats: Array<{ label: string; today: number; week: number }> = [
    {
      label: "Posts & replies",
      today: data.today.posts + data.today.comments,
      week: data.week.posts + data.week.comments,
    },
    { label: "Reports", today: data.today.reports, week: data.week.reports },
    { label: "Mod actions", today: data.today.actions, week: data.week.actions },
    { label: "Auto-hidden", today: data.today.autoHidden, week: data.week.autoHidden },
  ];
  const labelStyle = { fontSize: 12, fontWeight: 600, color: "var(--admin-text-2)" } as const;
  const tick = { fontSize: 11, color: "var(--admin-text-3)" } as const;

  return (
    <div className="kr-card" style={{ marginBottom: 20 }}>
      <div className="kr-card-header">
        <div>
          <h2 className="kr-card-title">Moderation · last 14 days</h2>
          <p style={{ margin: "2px 0 0", ...tick }}>India time. Today and the last 7 days below.</p>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            className="kr-btn kr-btn-sm kr-btn-ghost"
            onClick={() => setShowTable((v) => !v)}
          >
            {showTable ? "Show chart" : "Show table"}
          </button>
          <Link href="/moderation" className="kr-btn kr-btn-sm">
            Queue: {data.queue.reported + data.queue.hidden}
            {data.queue.priority > 0 && ` (${data.queue.priority} priority)`}{" "}
            <RiArrowRightLine size={13} />
          </Link>
        </div>
      </div>
      <div className="kr-card-body">
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
            gap: 12,
            marginBottom: 18,
          }}
        >
          {stats.map((s) => (
            <div key={s.label}>
              <div style={tick}>{s.label}</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: "var(--admin-text)" }}>
                {s.today.toLocaleString("en-IN")}
                <span style={{ ...tick, fontWeight: 500, marginLeft: 6 }}>today</span>
              </div>
              <div style={tick}>{s.week.toLocaleString("en-IN")} this week</div>
            </div>
          ))}
        </div>

        {showTable ? (
          <div className="kr-table-scroll">
            <table className="kr-table">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Posts</th>
                  <th>Replies</th>
                  <th>Reports</th>
                  <th>Mod actions</th>
                  <th>Auto-hidden</th>
                </tr>
              </thead>
              <tbody>
                {[...days].reverse().map((d) => (
                  <tr key={d.date}>
                    <td>{shortDay(d.date)}</td>
                    <td>{d.posts}</td>
                    <td>{d.comments}</td>
                    <td>{d.reports}</td>
                    <td>{d.actions}</td>
                    <td>{d.autoHidden}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ position: "relative" }}>
            <div
              style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}
            >
              <span style={labelStyle}>Posts and replies per day</span>
              <span style={tick}>max {maxPosts.toLocaleString("en-IN")}</span>
            </div>
            <DayColumns
              days={days}
              value={(d) => d.posts + d.comments}
              color="var(--admin-text)"
              hover={hover}
              onHover={setHover}
            />
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                marginTop: 14,
              }}
            >
              <span style={labelStyle}>Reports per day</span>
              <span style={tick}>max {maxReports.toLocaleString("en-IN")}</span>
            </div>
            <DayColumns
              days={days}
              value={(d) => d.reports}
              color="var(--admin-brand)"
              hover={hover}
              onHover={setHover}
            />
            <div
              style={{ display: "flex", justifyContent: "space-between", marginTop: 4, ...tick }}
            >
              <span>{days[0] ? shortDay(days[0].date) : ""}</span>
              <span>Today</span>
            </div>
            {active && (
              <div
                role="status"
                style={{
                  position: "absolute",
                  top: 0,
                  left: `min(calc(${((hover! + 0.5) / days.length) * 100}% + 8px), calc(100% - 170px))`,
                  width: 160,
                  pointerEvents: "none",
                  background: "var(--admin-surface)",
                  border: "1px solid var(--admin-border)",
                  borderRadius: 8,
                  padding: "8px 10px",
                  fontSize: 12,
                  color: "var(--admin-text-2)",
                  boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
                }}
              >
                <div style={{ fontWeight: 700, color: "var(--admin-text)", marginBottom: 4 }}>
                  {shortDay(active.date)}
                </div>
                <div>Posts: {active.posts}</div>
                <div>Replies: {active.comments}</div>
                <div>Reports: {active.reports}</div>
                <div>Mod actions: {active.actions}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
