"use client";

export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="center grid-lines">
      <div className="sheet">
        <p className="mono eyebrow">Error</p>
        <h1 className="title">Something went wrong</h1>
        <p className="text-sm text-muted">It’s on our side. Give it another go.</p>
        <button type="button" onClick={() => retry()} className="btn btn-dark mt-6 w-full">
          Try again
        </button>
      </div>
    </div>
  );
}
