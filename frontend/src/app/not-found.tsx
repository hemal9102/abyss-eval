import Link from "next/link";
import { Logo } from "@/components/Logo";

export default function NotFound() {
  return (
    <main className="container narrow" style={{ padding: "12vh 0", textAlign: "center" }}>
      <Logo compact />
      <p className="eyebrow mt-24" style={{ justifyContent: "center" }}>404</p>
      <h1 className="h1" style={{ fontSize: "clamp(42px, 8vw, 84px)" }}>
        Nothing here.
      </h1>
      <p className="lead mt-16">The page moved, expired or never existed.</p>
      <div className="row mt-24" style={{ justifyContent: "center" }}>
        <Link href="/" className="btn btn-primary">Home</Link>
        <Link href="/pricing" className="btn btn-outline">Pricing</Link>
      </div>
    </main>
  );
}
