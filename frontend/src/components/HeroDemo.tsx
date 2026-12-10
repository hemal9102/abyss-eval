"use client";

import { useEffect, useState } from "react";
import { BRAND } from "@/lib/brand";

const SCRIPT = [
  {
    prompt: "Roast my dating app idea. No fluff.",
    answer:
      "The idea is toothless: you are competing with Tinder on a feature, not a market. Pick a narrow segment the giants hate. Dating by music taste, no photos at signup. Metric #1 is not signups — it is a second conversation within 7 days.",
  },
  {
    prompt: "Write a TypeScript retry helper with jitter.",
    answer:
      "Here is a working wrapper with exponential backoff, AbortSignal and a circuit breaker. Only wrap idempotent calls. Below: a three-case test and a latency budget.",
  },
  {
    prompt: "Why is my Telegram channel stuck at 400 subscribers?",
    answer:
      "Because you sell instead of giving a reason to return. 400 is a contact list, not an audience. Kill 70% of the content, keep one format with a recognizable rhythm, add a series people wait for. Stop measuring subscribers — measure forwards.",
  },
];

export function HeroDemo() {
  const [idx, setIdx] = useState(0);
  const [typed, setTyped] = useState("");
  const [showAnswer, setShowAnswer] = useState(false);

  useEffect(() => {
    setTyped("");
    setShowAnswer(false);
    const prompt = SCRIPT[idx].prompt;
    let i = 0;
    const timer = setInterval(() => {
      i += 2;
      setTyped(prompt.slice(0, i));
      if (i >= prompt.length) {
        clearInterval(timer);
        setTimeout(() => setShowAnswer(true), 300);
        setTimeout(() => setIdx((v) => (v + 1) % SCRIPT.length), 6500);
      }
    }, 35);
    return () => clearInterval(timer);
  }, [idx]);

  return (
    <div className="terminal" aria-hidden="true">
      <div className="terminal-bar">
        <span className="terminal-dot" />
        <span className="terminal-dot" />
        <span className="terminal-dot" />
        <span className="terminal-title">abyss://chat</span>
      </div>
      <div className="terminal-body">
        <div className="bubble bubble-user">
          <div className="bubble-name">You</div>
          {typed}
          <span className="caret" />
        </div>
        {showAnswer && (
          <div className="bubble bubble-ai">
            <div className="bubble-name">ABYSS · dark mode</div>
            {SCRIPT[idx].answer}
          </div>
        )}
        {!showAnswer && <div className="tiny dim mono">generating…</div>}
      </div>
      <div className="terminal-foot">
        <span className="lime">●</span> {BRAND.engineFlash} · 0.9s · 3.1 credits
      </div>
    </div>
  );
}
