"use client";

import { useRouter } from "next/navigation";
import { JoinModal } from "@/components/join-modal";

export default function JoinPage() {
  const router = useRouter();
  return (
    <div className="flex justify-center py-8">
      <JoinModal
        embedded
        onClose={() => router.push("/home")}
        onVerified={async () => {
          router.push("/home");
          router.refresh();
        }}
      />
    </div>
  );
}
