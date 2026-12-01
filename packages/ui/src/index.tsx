import type { ReactNode } from "react";

export function BrandWordmark({ label = "BackBencher Hub" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2.5 font-bold tracking-tight whitespace-nowrap">
      <span className="inline-flex size-8 items-center justify-center rounded-md bg-[#E8262B] font-mono text-sm font-bold text-white">
        BB
      </span>
      <span className="text-lg">
        {label === "BackBencher Hub" ? (
          <>
            <b className="text-[#E8262B] font-bold">B</b>ack
            <b className="text-[#E8262B] font-bold">B</b>encher Hub
          </>
        ) : (
          label
        )}
      </span>
    </span>
  );
}

const PALETTE = [
  "#E8262B",
  "#18181B",
  "#1D4ED8",
  "#047857",
  "#7C3AED",
  "#B45309",
  "#0F766E",
  "#BE185D",
] as const;

export function hashCampusColor(campusId: string): string {
  let acc = 0;
  for (let i = 0; i < campusId.length; i++) {
    acc = (acc * 31 + campusId.charCodeAt(i)) >>> 0;
  }
  return PALETTE[acc % PALETTE.length] ?? "#E8262B";
}

export function CampusMonogram({
  campusId,
  name,
  shortName,
  size = 40,
}: {
  campusId: string;
  name: string;
  shortName?: string | null;
  size?: number;
}) {
  const source = (shortName || name).trim();
  const initials =
    source.length <= 4 && !/\s/.test(source)
      ? source.toUpperCase()
      : source
          .split(/\s+/)
          .filter((w) => w.length > 1 || source.length <= 4)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() ?? "")
          .join("") || source.slice(0, 2).toUpperCase();

  const bg = hashCampusColor(campusId);

  return (
    <span
      style={{ width: size, height: size, backgroundColor: bg }}
      className="inline-flex shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold text-white select-none"
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

/** Clean button without colored shadows (neutral shadows only). */
export function Button({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  children: ReactNode;
}) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed";
  const sizes = size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2.5 text-sm";
  const variants = {
    primary: "bg-[#E8262B] text-white hover:bg-[#cf1f24] shadow-sm",
    secondary: "border border-[#d6d6d3] bg-white text-[#0d0d0d] hover:border-[#0d0d0d] shadow-xs",
    ghost: "text-[#6f6f6f] hover:bg-[#f6f6f4] hover:text-[#0d0d0d]",
    danger: "bg-[#b91c1c] text-white hover:bg-[#991b1b] shadow-sm",
  }[variant];

  return (
    <button className={`${base} ${sizes} ${variants} ${className}`} {...props}>
      {children}
    </button>
  );
}
