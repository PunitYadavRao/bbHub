"use client";

import type { CampusDetail, CampusSummary, PostCardDto } from "@bbhub/contracts";
import { Button, CampusMonogram } from "@bbhub/ui";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { FiAward, FiCheckCircle, FiCoffee, FiHelpCircle, FiStar, FiTool } from "react-icons/fi";
import { useAuth } from "@/components/auth-context";
import { CampusHeader } from "@/components/campus-header";
import { PostCard } from "@/components/post-card";
import { PostComposer } from "@/components/post-composer";
import { apiFetch } from "@/lib/api";

type MessItem = {
  id: string;
  mealSlot: string;
  name: string;
  serveDate: string;
  avgRating: number;
  ratingCount: number;
};

type QnaItem = {
  id: string;
  question: string;
  applicantLabel: string;
  answerCount: number;
  topAnswerPostId: string | null;
  createdAt: string;
};

export default function CampusModulePage() {
  const { campus: slug, module: moduleKey } = useParams<{
    campus: string;
    module: string;
  }>();
  const { me, openJoinModal } = useAuth();
  const [campus, setCampus] = useState<CampusDetail | null>(null);
  const [messItems, setMessItems] = useState<MessItem[]>([]);
  const [wordleRows, setWordleRows] = useState<
    Array<{ guess: string; states: ("correct" | "present" | "absent")[] }>
  >([]);
  const [wordleInput, setWordleInput] = useState("");
  const [wordleSolved, setWordleSolved] = useState(false);
  const [hostels, setHostels] = useState<Array<{ hostelName: string; totalPoints: number }>>([]);
  const [issues, setIssues] = useState<PostCardDto[]>([]);
  const [qna, setQna] = useState<QnaItem[]>([]);
  const [askQuestion, setAskQuestion] = useState("");
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [benchWars, setBenchWars] = useState<
    Array<{
      campus: CampusSummary;
      postsCount: number;
      commentsCount: number;
      score: number;
    }>
  >([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const cRes = await apiFetch<{ campus: CampusDetail }>(`/campuses/${encodeURIComponent(slug)}`);
    setCampus(cRes.campus);

    if (moduleKey === "mess") {
      const m = await apiFetch<{ items: MessItem[] }>(`/modules/${encodeURIComponent(slug)}/mess`);
      setMessItems(m.items);
    } else if (moduleKey === "hostel-league") {
      const h = await apiFetch<{
        standings: Array<{ hostelName: string; totalPoints: number }>;
      }>(`/modules/${encodeURIComponent(slug)}/hostel-league`);
      setHostels(h.standings);
    } else if (moduleKey === "issues") {
      const is = await apiFetch<{ issues: PostCardDto[] }>(
        `/modules/${encodeURIComponent(slug)}/issues`,
      );
      setIssues(is.issues);
    } else if (moduleKey === "qna") {
      const q = await apiFetch<{ questions: QnaItem[] }>(
        `/modules/${encodeURIComponent(slug)}/qna`,
      );
      setQna(q.questions);
    } else if (moduleKey === "bench-wars") {
      const bw = await apiFetch<{
        leaderboard: Array<{
          campus: CampusSummary;
          postsCount: number;
          commentsCount: number;
          score: number;
        }>;
      }>("/modules/bench-wars");
      setBenchWars(bw.leaderboard);
    }
  }, [slug, moduleKey]);

  useEffect(() => {
    void load();
  }, [load]);

  async function rateMess(itemId: string, rating: number) {
    if (!campus) return;
    if (!me?.authenticated) {
      openJoinModal({
        campusId: campus.id,
        campusName: campus.name,
        campusSlug: campus.slug,
      });
      return;
    }
    setError(null);
    try {
      await apiFetch(`/modules/${encodeURIComponent(slug)}/mess/rate`, {
        method: "POST",
        body: JSON.stringify({ campusId: campus.id, itemId, rating }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rate dish.");
    }
  }

  async function submitWordle(e: React.FormEvent) {
    e.preventDefault();
    if (!campus || wordleInput.length !== 5 || wordleSolved) return;
    if (!me?.authenticated) {
      openJoinModal({
        campusId: campus.id,
        campusName: campus.name,
        campusSlug: campus.slug,
      });
      return;
    }
    setError(null);
    try {
      const res = await apiFetch<{
        states: ("correct" | "present" | "absent")[];
        solved: boolean;
      }>(`/modules/${encodeURIComponent(slug)}/wordle/guess`, {
        method: "POST",
        body: JSON.stringify({ campusId: campus.id, guess: wordleInput }),
      });
      setWordleRows((prev) => [...prev, { guess: wordleInput.toUpperCase(), states: res.states }]);
      setWordleInput("");
      if (res.solved) setWordleSolved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Guess failed.");
    }
  }

  async function submitApplicantQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!campus) return;
    setError(null);
    try {
      await apiFetch(`/modules/${encodeURIComponent(slug)}/qna/ask`, {
        method: "POST",
        body: JSON.stringify({ campusId: campus.id, question: askQuestion }),
      });
      setAskQuestion("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit question.");
    }
  }

  async function submitQnaAnswer(questionId: string) {
    if (!campus) return;
    if (!me?.authenticated) {
      openJoinModal({
        campusId: campus.id,
        campusName: campus.name,
        campusSlug: campus.slug,
      });
      return;
    }
    const body = answerDrafts[questionId]?.trim();
    if (!body) return;
    try {
      await apiFetch(`/modules/${encodeURIComponent(slug)}/qna/${questionId}/answer`, {
        method: "POST",
        body: JSON.stringify({ questionId, body }),
      });
      setAnswerDrafts((prev) => ({ ...prev, [questionId]: "" }));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to answer.");
    }
  }

  if (!campus) return <p className="text-sm text-[#6f6f6f]">Loading module...</p>;

  return (
    <div className="space-y-5">
      <CampusHeader campus={campus} activeTab={moduleKey} />

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {error}
        </p>
      )}

      {moduleKey === "mess" && (
        <div className="space-y-3 rounded-2xl border border-[#e7e7e5] bg-white p-5">
          <h2 className="inline-flex items-center gap-2 text-lg font-bold">
            <FiCoffee className="size-5 text-[#E8262B]" /> Today&apos;s Mess Menu Ratings
          </h2>
          {messItems.length === 0 ? (
            <p className="text-sm text-[#6f6f6f]">No mess items configured for today yet.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {messItems.map((item) => (
                <div key={item.id} className="rounded-xl border border-[#e7e7e5] p-4">
                  <span className="font-mono-label text-[10px] text-[#E8262B]">
                    {item.mealSlot}
                  </span>
                  <h3 className="mt-1 font-semibold text-[#0d0d0d]">{item.name}</h3>
                  <p className="mt-1 text-xs text-[#6f6f6f]">
                    Average: <strong className="text-[#0d0d0d]">{item.avgRating.toFixed(1)}</strong>{" "}
                    / 5 ({item.ratingCount} votes)
                  </p>
                  <div className="mt-3 flex gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => rateMess(item.id, n)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#e7e7e5] px-2 py-1 text-xs hover:border-[#E8262B] hover:text-[#E8262B]"
                      >
                        <FiStar className="size-3" /> {n}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {moduleKey === "wordle" && (
        <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-[#e7e7e5] bg-white p-6 text-center">
          <h2 className="text-lg font-bold text-[#0d0d0d]">Campus Wordle</h2>
          <p className="text-xs text-[#6f6f6f]">
            One 5-letter campus word a day. Verify once to play.
          </p>
          <div className="space-y-2">
            {wordleRows.map((row, idx) => (
              <div key={idx} className="flex justify-center gap-1.5">
                {row.guess.split("").map((ch, i) => {
                  const st = row.states[i];
                  const cls =
                    st === "correct"
                      ? "bg-[#E8262B] text-white border-[#E8262B]"
                      : st === "present"
                        ? "bg-amber-400 text-[#0d0d0d] border-amber-400"
                        : "bg-zinc-200 text-[#0d0d0d] border-zinc-200";
                  return (
                    <span
                      key={i}
                      className={`flex size-11 items-center justify-center rounded-lg border font-mono text-lg font-bold ${cls}`}
                    >
                      {ch}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
          {wordleSolved ? (
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
              <FiCheckCircle className="size-4" /> Solved! Recorded for today&apos;s campus board.
            </p>
          ) : (
            <form onSubmit={submitWordle} className="flex gap-2">
              <input
                type="text"
                maxLength={5}
                value={wordleInput}
                onChange={(e) =>
                  setWordleInput(e.target.value.replace(/[^a-zA-Z]/g, "").toUpperCase())
                }
                placeholder="5-LETTER WORD"
                className="flex-1 rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 text-center font-mono text-sm uppercase focus:border-[#E8262B] focus:outline-none"
              />
              <Button type="submit" size="sm" disabled={wordleInput.length !== 5}>
                Guess
              </Button>
            </form>
          )}
        </div>
      )}

      {moduleKey === "hostel-league" && (
        <div className="rounded-2xl border border-[#e7e7e5] bg-white p-5">
          <h2 className="inline-flex items-center gap-2 text-lg font-bold">
            <FiAward className="size-5 text-[#E8262B]" /> Hostel League Standings
          </h2>
          <div className="mt-4 space-y-2">
            {hostels.map((h, idx) => (
              <div
                key={h.hostelName}
                className="flex items-center justify-between rounded-xl border border-[#e7e7e5] px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm font-bold text-[#E8262B]">#{idx + 1}</span>
                  <span className="font-medium text-[#0d0d0d]">{h.hostelName}</span>
                </div>
                <span className="font-mono text-sm font-bold text-[#0d0d0d]">
                  {h.totalPoints} pts
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {moduleKey === "issues" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#e7e7e5] bg-white p-4">
            <h2 className="inline-flex items-center gap-2 text-base font-bold">
              <FiTool className="size-4 text-[#E8262B]" /> Facilities Issue Board
            </h2>
            <p className="mt-1 text-xs text-[#6f6f6f]">
              Report broken hostel or classroom infrastructure, upvote it, and track admin updates.
            </p>
          </div>
          <PostComposer
            campusId={campus.id}
            campusName={campus.shortName ?? campus.name}
            campusSlug={campus.slug}
            defaultModuleKey="issues"
            defaultKind="issue"
            onPosted={load}
          />
          <div className="space-y-3">
            {issues.map((i, idx) => (
              <PostCard key={i.id} post={i} isFirst={idx === 0} />
            ))}
          </div>
        </div>
      )}

      {moduleKey === "qna" && (
        <div className="space-y-4">
          <form
            onSubmit={submitApplicantQuestion}
            className="rounded-xl border border-[#e7e7e5] bg-white p-4"
          >
            <h2 className="inline-flex items-center gap-2 text-base font-bold">
              <FiHelpCircle className="size-4 text-[#E8262B]" /> Applicant Q&amp;A for{" "}
              {campus.shortName ?? campus.name}
            </h2>
            <p className="mt-1 text-xs text-[#6f6f6f]">
              Prospective students can ask anything with no account. Only verified students of{" "}
              {campus.shortName ?? campus.name} can answer.
            </p>
            <div className="mt-3 flex gap-2">
              <input
                required
                minLength={8}
                value={askQuestion}
                onChange={(e) => setAskQuestion(e.target.value)}
                placeholder={`Ask verified students: "How are placements and hostel curfew at ${campus.shortName ?? campus.name}?"`}
                className="flex-1 rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 text-sm focus:border-[#E8262B] focus:bg-white focus:outline-none"
              />
              <Button type="submit" size="sm">
                Ask
              </Button>
            </div>
          </form>

          <div className="space-y-3">
            {qna.map((item) => (
              <div key={item.id} className="rounded-xl border border-[#e7e7e5] bg-white p-4">
                <p className="font-mono-label text-[10px] text-[#6f6f6f]">
                  Asked by {item.applicantLabel} · {item.answerCount} verified answers
                </p>
                <h3 className="mt-1 text-base font-bold text-[#0d0d0d]">{item.question}</h3>
                {item.topAnswerPostId && (
                  <Link
                    href={`/c/${campus.slug}/p/${item.topAnswerPostId}`}
                    className="mt-2 inline-block text-xs font-medium text-[#E8262B] hover:underline"
                  >
                    Read verified answers →
                  </Link>
                )}
                <div className="mt-3 flex gap-2">
                  <input
                    value={answerDrafts[item.id] ?? ""}
                    onChange={(e) =>
                      setAnswerDrafts((prev) => ({
                        ...prev,
                        [item.id]: e.target.value,
                      }))
                    }
                    placeholder="Verified student answer..."
                    className="flex-1 rounded-lg border border-[#e7e7e5] bg-[#f6f6f4] px-3 py-1.5 text-xs focus:border-[#E8262B] focus:outline-none"
                  />
                  <Button size="sm" variant="secondary" onClick={() => submitQnaAnswer(item.id)}>
                    Answer
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {moduleKey === "bench-wars" && (
        <div className="rounded-2xl border border-[#e7e7e5] bg-white p-5">
          <h2 className="inline-flex items-center gap-2 text-lg font-bold">
            <FiAward className="size-5 text-[#E8262B]" /> Bench Wars · Global Campus Leaderboard
          </h2>
          <p className="mt-1 text-xs text-[#6f6f6f]">
            Ranked by active posts, replies, and top 9 PM Drop scores normalized by campus size.
          </p>
          <div className="mt-4 space-y-2">
            {benchWars.map((row, idx) => (
              <Link
                key={row.campus.id}
                href={`/c/${row.campus.slug}`}
                className="flex items-center justify-between rounded-xl border border-[#e7e7e5] px-4 py-3 hover:border-[#E8262B]"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm font-bold text-[#E8262B]">#{idx + 1}</span>
                  <CampusMonogram
                    campusId={row.campus.id}
                    name={row.campus.name}
                    shortName={row.campus.shortName}
                    size={32}
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#0d0d0d]">{row.campus.name}</p>
                    <p className="text-xs text-[#6f6f6f]">
                      {row.postsCount} posts · {row.commentsCount} replies
                    </p>
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-[#0d0d0d]">{row.score}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
