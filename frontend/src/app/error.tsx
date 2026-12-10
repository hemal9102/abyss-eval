"use client";

import Link from "next/link";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="container narrow" style={{ padding: "12vh 0", textAlign: "center" }}>
      <p className="eyebrow" style={{ justifyContent: "center" }}>500</p>
      <h1 className="h1" style={{ fontSize: "clamp(42px, 8vw, 84px)" }}>
        Something broke.
      </h1>
      <p className="lead mt-16">The page failed to render. A retry usually fixes it.</p>
      <div className="row mt-24" style={{ justifyContent: "center" }}>
        <button type="button" className="btn btn-primary" onClick={reset}>Retry</button>
        <Link href="/" className="btn btn-outline">Home</Link>
      </div>
    </main>
  );
}
