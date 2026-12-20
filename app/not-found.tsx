import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
      <h1 className="text-2xl font-semibold tracking-tight">This page doesn&apos;t exist</h1>
      <p className="mt-3 text-muted">The link may be mistyped, or the item was removed.</p>
      <div className="mt-8 flex gap-3">
        <Link href="/demo" className="inline-flex min-h-10 items-center rounded-md bg-ink px-4 text-sm font-medium text-surface">
          Open the demo
        </Link>
        <Link href="/" className="inline-flex min-h-10 items-center rounded-md border border-line bg-surface px-4 text-sm font-medium">
          Back to start
        </Link>
      </div>
    </main>
  );
}
