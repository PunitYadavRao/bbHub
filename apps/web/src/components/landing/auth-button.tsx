"use client";

import Link from "next/link";
import { useAuth } from "@/components/auth-context";

/** The navbar's corner button: "Log in", or a way back in for signed-in students. */
export function NavAuthButton() {
  const { me } = useAuth();
  const signedIn = Boolean(me?.authenticated);
  return (
    <Link href={signedIn ? "/home" : "/join"} className="btn btn-dark btn-sm">
      {signedIn ? "Open BBHub" : "Log in"}
    </Link>
  );
}
