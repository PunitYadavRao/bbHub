import Link from "next/link";

export default function AppNotFound() {
  return (
    <div className="center grid-lines">
      <div className="sheet">
        <p className="mono eyebrow">404</p>
        <h1 className="title">Nothing here</h1>
        <p className="text-sm text-muted">This post or board doesn’t exist any more.</p>
        <Link href="/home" className="btn btn-dark mt-6 w-full">
          Back to the feed
        </Link>
      </div>
    </div>
  );
}
