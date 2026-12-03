import type { ReactNode } from "react";
import { BrandLockup } from "./brand-lockup";

/** The full-width page with a sticky top bar that the landing page sits on. */
export function SiteShell({
  nav,
  action,
  children,
}: {
  nav?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="landing">
      <div className="shell">
        <header className="top">
          <BrandLockup />
          {nav}
          <div className="top-action">{action}</div>
        </header>
        {children}
      </div>
    </div>
  );
}
