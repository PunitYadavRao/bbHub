import type { Metadata } from "next";
import { Suspense } from "react";
import { ComposeForm } from "@/components/app/forms";
import { findBoard } from "@/lib/boards";
import { requireStudent } from "@/lib/session";

export const metadata: Metadata = { title: "New post | BBHub" };

export default function NewPostPage({ searchParams }: PageProps<"/new">) {
  return (
    <div className="center grid-lines">
      <div className="sheet sheet--wide">
        <p className="mono eyebrow">New post</p>
        <h1 className="title">Say it from the back bench.</h1>
        <p className="fine mb-6">No name, no roll number. Just your username.</p>
        <Suspense fallback={<div className="skel h-72" />}>
          <Compose searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function Compose({ searchParams }: Pick<PageProps<"/new">, "searchParams">) {
  const [, params] = await Promise.all([requireStudent(), searchParams]);
  const board = findBoard(String(params.board))?.id ?? "general";
  return <ComposeForm key={board} initialBoard={board} />;
}
