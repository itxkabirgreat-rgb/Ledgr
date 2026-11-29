import Link from "next/link";
import { Logo } from "@/components/Logo";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-cream px-4 text-center">
      <Logo variant="mark" size={56} />
      <h1 className="mt-5 font-display text-2xl font-bold text-text">
        Page not found
      </h1>
      <p className="mt-2 max-w-sm text-sm text-muted">
        The page or customer record you requested does not exist in your shop.
      </p>
      <Link
        href="/shop"
        className="mt-6 inline-flex min-h-12 items-center justify-center rounded-2xl bg-ink px-6 text-sm font-semibold text-white hover:bg-ink-700"
      >
        Go to Dashboard
      </Link>
    </div>
  );
}
