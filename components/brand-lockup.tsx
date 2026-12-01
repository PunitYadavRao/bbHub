import Image from "next/image";
import Link from "next/link";

/** The BB icon plus "BackBencher Hub" wordmark, linking home. */
export function BrandLockup() {
  return (
    <Link href="/" className="logo">
      <Image src="/icon-192.png" alt="" width={32} height={32} priority />
      <span>
        <b>B</b>ack<b>B</b>encher Hub
      </span>
    </Link>
  );
}
