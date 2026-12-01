import type { ReactNode } from "react";
import { BrandLockup } from "./brand-lockup";

/** The full-width page with a sticky top bar that every page sits on. */
export function SiteShell({ nav, action, children, className = "" }: { nav?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`shell ${className}`}>
      <header className="top">
        <BrandLockup />
        {nav}
        <div className="top-action">{action}</div>
      </header>
      {children}
    </div>
  );
}
