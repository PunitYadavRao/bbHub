import Image from "next/image";
import { LineIcon } from "@/components/line-icons";

export function Avatar({ url, name, size = 32 }: { url?: string | null; name: string; size?: number }) {
  const style = { width: size, height: size };
  return url ? (
    <Image src={url} alt="" width={size} height={size} unoptimized style={style} className="shrink-0 rounded-full" />
  ) : (
    <span
      aria-hidden
      style={style}
      className="flex shrink-0 items-center justify-center rounded-full bg-border-strong text-[11px] font-bold"
    >
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
}

export function timeAgo(date: Date): string {
  const minutes = Math.floor((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / (60 * 24))}d ago`;
}

export function Empty({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="empty dots">
      <LineIcon name="bench" />
      <h2>{title}</h2>
      <p>{hint}</p>
    </div>
  );
}

export function Skeleton() {
  return (
    <div className="page space-y-3" aria-label="Loading">
      <div className="skel h-14 w-2/3" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="skel h-28" />
      ))}
    </div>
  );
}
