"use client";

export function PrintButton() {
  return <button type="button" className="btn btn-primary mt-16" onClick={() => window.print()}>Print / PDF</button>;
}
