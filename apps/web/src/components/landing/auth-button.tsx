"use client";

import Link from "next/link";
import { useAuth } from "@/components/auth-context";

/**
 * The navbar's corner: "Log in", or for signed-in students a way back in plus the
 * Grievance Officer link (it left the main nav for "Feed").
 */
export function NavAuthButton() {
  const { me } = useAuth();
  const signedIn = Boolean(me?.authenticated);
  return (
    <>
      {signedIn && (
        <Link href="/grievance" className="top-extra">
          Grievance Officer
        </Link>
      )}
      <Link
        href={signedIn ? "/home" : "/join"}
        className="btn btn-dark btn-sm shrink-0 whitespace-nowrap"
      >
        {signedIn ? "Open BBHub" : "Log in"}
      </Link>
    </>
  );
}
