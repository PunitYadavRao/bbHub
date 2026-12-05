import Image from "next/image";
import Link from "next/link";

/** The BB icon, linking home. */
export function BrandLockup() {
  return (
    <Link href="/" className="logo" aria-label="BBHub home">
      <Image src="/icon-192.png" alt="" width={32} height={32} priority />
    </Link>
  );
}
