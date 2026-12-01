import { Search } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { PostList } from "@/components/app/post-card";
import { Side } from "@/components/app/side";
import { Skeleton } from "@/components/app/ui";
import { SORTS, getPosts, toSort } from "@/lib/feed";
import { requireStudent } from "@/lib/session";

export const metadata: Metadata = { title: "Feed | BBHub" };

const LABELS = { best: "Best", hot: "Hot", new: "New", top: "Top" };

export default function HomePage({ searchParams }: PageProps<"/home">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Home searchParams={searchParams} />
    </Suspense>
  );
}

async function Home({ searchParams }: Pick<PageProps<"/home">, "searchParams">) {
  const [me, params] = await Promise.all([requireStudent(), searchParams]);
  const sort = toSort(params.sort);
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const posts = await getPosts(me, { sort, query });

  return (
    <div className="page">
      <div className="heading">
        <div>
          <p className="mono eyebrow">Campus feed / {me.collegeName}</p>
          <h1 className="mt-4">The bench</h1>
        </div>
        <Form action="/home" role="search" className="search">
          <input type="hidden" name="sort" value={sort} />
          <label htmlFor="q" className="sr-only">
            Search posts
          </label>
          <input id="q" type="search" name="q" key={query} defaultValue={query} placeholder="Search posts" maxLength={80} className="field" />
          <button type="submit" className="btn btn-line btn-sm" aria-label="Search">
            <Search className="size-4" />
          </button>
        </Form>
      </div>

      <div className="cols">
        <section aria-label="Posts">
          <nav aria-label="Sort posts" className="tabs mono">
            {SORTS.map((option) => (
              <Link
                key={option}
                href={{ pathname: "/home", query: query ? { sort: option, q: query } : { sort: option } }}
                aria-current={option === sort ? "page" : undefined}
              >
                {LABELS[option]}
              </Link>
            ))}
          </nav>
          {query && (
            <p className="fine py-3">
              Results for “{query}” •{" "}
              <Link href={{ pathname: "/home", query: { sort } }} className="underline">
                Clear
              </Link>
            </p>
          )}
          <PostList
            posts={posts}
            empty={
              query
                ? { title: "Nothing matches that", hint: "Try a shorter word." }
                : { title: "The bench is empty", hint: "Be the first to post something." }
            }
          />
        </section>
        <Side />
      </div>
    </div>
  );
}
