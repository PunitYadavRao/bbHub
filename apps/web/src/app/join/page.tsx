"use client";

import { useRouter } from "next/navigation";
import { JoinModal } from "@/components/join-modal";

export default function JoinPage() {
  const router = useRouter();
  return (
    <div className="flex justify-center py-8">
      <JoinModal
        embedded
        onClose={() => router.push("/")}
        onVerified={async () => {
          router.push("/");
          router.refresh();
        }}
      />
    </div>
  );
}
