"use client";

import React, { createContext, useContext, useState } from "react";

interface MobileShellCtx {
  mobileOpen: boolean;
  toggle: () => void;
  close: () => void;
}

const Ctx = createContext<MobileShellCtx>({
  mobileOpen: false,
  toggle: () => {},
  close: () => {},
});

export function MobileShellProvider({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  return (
    <Ctx.Provider
      value={{
        mobileOpen,
        toggle: () => setMobileOpen((o) => !o),
        close: () => setMobileOpen(false),
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useMobileShell() {
  return useContext(Ctx);
}
