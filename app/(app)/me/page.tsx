import { ChevronRight, Lock, ShieldAlert } from "lucide-react";
import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PostList } from "@/components/app/post-card";
import { DropCard } from "@/components/app/side";
import { SignOutButton } from "@/components/app/sign-out-button";
import { Avatar, Empty, Skeleton, timeAgo } from "@/components/app/ui";
import { LineIcon } from "@/components/line-icons";
import { getDb } from "@/db";
import { presetAvatars } from "@/db/schema";
import { getMyReplies, getMyStats, getPosts } from "@/lib/feed";
import { requireStudent } from "@/lib/session";
import { setAvatar } from "../actions";

export const metadata: Metadata = { title: "Your profile | BBHub" };

const LISTS = [
  { tab: "posts", label: "My posts" },
  { tab: "replies", label: "My replies" },
  { tab: "upvoted", label: "Upvoted" },
] as const;

export default function ProfilePage({ searchParams }: PageProps<"/me">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Profile searchParams={searchParams} />
    </Suspense>
  );
}

async function Profile({ searchParams }: Pick<PageProps<"/me">, "searchParams">) {
  const [me, params] = await Promise.all([requireStudent(), searchParams]);
  const list = LISTS.find((entry) => entry.tab === params.tab) ?? LISTS[0];

  const [stats, avatars, posts, replies] = await Promise.all([
    getMyStats(me),
    getDb().select().from(presetAvatars).orderBy(asc(presetAvatars.sortOrder)),
    list.tab === "replies" ? [] : getPosts(me, { filter: list.tab === "posts" ? "mine" : "upvoted", sort: "new" }),
    list.tab === "replies" ? getMyReplies(me) : [],
  ]);
  const joined = me.joinedAt.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

  return (
    <div className="page">
      <header className="bhero">
        <span aria-hidden className="bhero-art">
          <LineIcon name="mask" />
        </span>
        <p className="mono eyebrow">Your profile</p>
        <div className="who mt-4">
          <Avatar url={me.avatarUrl} name={me.username} size={88} />
          <div className="min-w-0">
            <h1 style={{ marginTop: 0 }}>{me.username}</h1>
            <p className="sub" style={{ marginTop: 8 }}>
              {me.collegeName} / joined {joined}
            </p>
          </div>
        </div>
        <dl className="stats">
          <div>
            <dt>Posts</dt>
            <dd>{stats.posts}</dd>
          </div>
          <div>
            <dt>Replies</dt>
            <dd>{stats.replies}</dd>
          </div>
          <div>
            <dt>Score</dt>
            <dd>{stats.score}</dd>
          </div>
        </dl>
      </header>

      <div className="cols">
        <section aria-label={list.label}>
          <nav aria-label="Your activity" className="tabs mono">
            {LISTS.map(({ tab, label }) => (
              <Link key={tab} href={`/me?tab=${tab}`} aria-current={tab === list.tab ? "page" : undefined}>
                {label}
              </Link>
            ))}
          </nav>
          {list.tab === "replies" ? (
            replies.length === 0 ? (
              <Empty title="No replies yet" hint="Jump into a thread." />
            ) : (
              <ol className="feed">
                {replies.map((reply) => (
                  <li key={reply.id}>
                    <Link href={`/p/${reply.postId}`} className="post block">
                      <span className="mono post-kicker">
                        On “{reply.postTitle}” / {timeAgo(reply.createdAt)}
                      </span>
                      <span className="post-text post-text--clamp block">{reply.body}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            )
          ) : (
            <PostList
              posts={posts}
              empty={
                list.tab === "posts"
                  ? { title: "You haven’t posted yet", hint: "Your posts will show up here." }
                  : { title: "No upvotes yet", hint: "Posts you upvote will show up here." }
              }
            />
          )}
        </section>

        <aside aria-label="Account">
          <DropCard />
          <div className="side">
            <p className="mono">Account</p>
            <details>
              <summary>
                <LineIcon name="mask" /> Change picture
                <ChevronRight className="chev size-4" aria-hidden />
              </summary>
              <form action={setAvatar} className="avatars">
                {avatars.map((avatar) => (
                  <button key={avatar.id} name="avatarId" value={avatar.id} aria-label={avatar.label} aria-pressed={avatar.id === me.avatarId}>
                    <Avatar url={avatar.imageUrl} name={avatar.label} size={40} />
                  </button>
                ))}
              </form>
            </details>
            <Link href="/#vault">
              <Lock className="size-5" aria-hidden /> How your privacy works
              <ChevronRight className="chev size-4" aria-hidden />
            </Link>
            <Link href="/grievance">
              <ShieldAlert className="size-5" aria-hidden /> Grievance officer
              <ChevronRight className="chev size-4" aria-hidden />
            </Link>
          </div>
          <p className="fine">Your college email stays private. Your username can’t be changed.</p>
          <div>
            <SignOutButton />
          </div>
        </aside>
      </div>
    </div>
  );
}
