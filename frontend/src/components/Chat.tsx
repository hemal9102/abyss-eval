"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Markdown } from "./Markdown";
import { Logo } from "./Logo";
import { BRAND } from "@/lib/brand";
import { credits, tokensShort } from "@shared/money";

interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  reasoning?: string;
  done?: boolean;
}

interface PresetLite {
  id: string;
  title: string;
  description: string;
  emoji: string;
}

const STARTERS = [
  { preset: "dark", text: "Break my business idea: [two sentences]. No fluff." },
  { preset: "code", text: "Write a TypeScript retry helper with jitter and AbortSignal. With tests." },
  { preset: "strategy", text: "I have $500 to launch. Where do I put it to return 3× in 60 days?" },
  { preset: "roast", text: "Pressure-test my offer: “uncensored AI for founders”." },
];

export function Chat({
  chatId: initialChatId,
  chatTitle,
  initialMessages,
  initialPreset,
  initialModel,
  presets,
  canPro,
  balance: initialBalance,
  planName,
  planTotal,
  tokenLimit,
  tokenUsed,
  intent = "user",
  partnerLink = "",
}: {
  chatId: string | null;
  chatTitle: string;
  initialMessages: UiMessage[];
  initialPreset: string;
  initialModel: "flash" | "pro";
  presets: PresetLite[];
  canPro: boolean;
  balance: number;
  planName: string;
  planTotal: number;
  tokenLimit: number;
  tokenUsed: number;
  intent?: "user" | "partner";
  partnerLink?: string;
}) {
  const [chatId, setChatId] = useState(initialChatId);
  const [messages, setMessages] = useState<UiMessage[]>(initialMessages);
  const [input, setInput] = useState("");
  const [preset, setPreset] = useState(initialPreset);
  const [model, setModel] = useState<"flash" | "pro">(canPro ? initialModel : "flash");
  const [balance, setBalance] = useState(initialBalance);
  const [tokensLeft, setTokensLeft] = useState(tokenLimit > 0 ? Math.max(0, tokenLimit - tokenUsed) : -1);
  const [tokensCap, setTokensCap] = useState(tokenLimit);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const [upgrade, setUpgrade] = useState(false);
  const [shared, setShared] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const aiIdRef = useRef<string>("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 240) + "px";
    }
  }, [input]);

  useEffect(() => {
    if (messages.length === 0) {
      scrollRef.current?.scrollTo({ top: 0 });
    } else {
      endRef.current?.scrollIntoView({ behavior: streaming ? "auto" : "smooth", block: "end" });
    }
  }, [messages, streaming]);

  async function send(override?: string) {
    const text = (override ?? input).trim();
    if (!text || streaming) return;
    setError("");
    setUpgrade(false);
    setInput("");
    const userMsg: UiMessage = { id: "tmp_u_" + Date.now(), role: "user", content: text };
    const aiId = "tmp_a_" + Date.now();
    aiIdRef.current = aiId;
    const aiMsg: UiMessage = { id: aiId, role: "assistant", content: "", reasoning: "", done: false };
    setMessages((prev) => [...prev, userMsg, aiMsg]);
    setStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId, message: text, preset, model }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 402 || data.code === "NO_CREDITS" || data.code === "TOKEN_LIMIT") setUpgrade(true);
        throw new Error(typeof data.error === "string" ? data.error : "Request failed");
      }
      if (!res.body) throw new Error("No response");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let gotMeta = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() || "";
        for (const block of blocks) {
          const line = block.split("\n").find((l) => l.startsWith("data:"));
          if (!line) continue;
          let event: Record<string, unknown>;
          try {
            event = JSON.parse(line.slice(5).trim());
          } catch {
            continue;
          }
          if (event.type === "meta") {
            gotMeta = true;
            const realChatId = String(event.chatId);
            const realMessageId = String(event.assistantMessageId);
            setChatId(realChatId);
            aiIdRef.current = realMessageId;
            if (typeof event.tokensRemaining === "number") setTokensLeft(Number(event.tokensRemaining));
            if (typeof event.tokensLimit === "number") setTokensCap(Number(event.tokensLimit));
            setMessages((prev) => prev.map((m) => (m.id === aiId ? { ...m, id: realMessageId } : m)));
            window.history.replaceState(null, "", `/app/c/${realChatId}`);
          } else if (event.type === "delta") {
            setMessages((prev) =>
              prev.map((m) => (m.id === aiIdRef.current ? { ...m, content: m.content + String(event.text) } : m))
            );
          } else if (event.type === "reasoning") {
            setMessages((prev) =>
              prev.map((m) => (m.id === aiIdRef.current ? { ...m, reasoning: (m.reasoning || "") + String(event.text) } : m))
            );
          } else if (event.type === "done") {
            setMessages((prev) =>
              prev.map((m) => (m.id === aiIdRef.current ? { ...m, done: true, content: m.content || "…" } : m))
            );
            setBalance(Number(event.balance) || 0);
            if (typeof event.tokensRemaining === "number") setTokensLeft(Number(event.tokensRemaining));
            if (typeof event.tokensUsed === "number" && tokensCap > 0) setTokensLeft(Math.max(0, tokensCap - Number(event.tokensUsed)));
            setStreaming(false);
            router.refresh();
          } else if (event.type === "error") {
            setError(String(event.message || "Error"));
            setMessages((prev) =>
              prev
                .filter((m) => !(m.role === "assistant" && m.id === aiIdRef.current && !m.content && !m.reasoning))
                .map((m) => (m.id === aiIdRef.current ? { ...m, done: true } : m))
            );
            setStreaming(false);
          } else if (event.type === "refunded") {
            setMessages((prev) => prev.filter((m) => m.id !== aiIdRef.current));
          }
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : "Could not send");
      }
      setMessages((prev) =>
        prev
          .filter((m) => !(m.role === "assistant" && m.id === aiIdRef.current && !m.content && !m.reasoning))
          .map((m) => (m.id === aiIdRef.current ? { ...m, done: true } : m))
      );
    } finally {
      setStreaming(false);
      abortRef.current = null;
      router.refresh();
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  async function share(id: string) {
    try {
      const res = await fetch(`/api/messages/${id}/share`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const url = `${window.location.origin}${data.url}`;
      await navigator.clipboard.writeText(url).catch(() => {});
      setShared(id);
      setTimeout(() => setShared(null), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not share");
    }
  }

  function regenerate() {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (lastUser) send(lastUser.content);
  }

  const selectedPreset = presets.find((p) => p.id === preset);
  const usedPct = planTotal > 0 ? Math.min(100, Math.max(0, (balance / (planTotal * 1000)) * 100)) : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      <div className="chat-head">
        <div>
          <div className="row" style={{ gap: 8 }}>
            <span className="badge">{planName}</span>
            {selectedPreset && <span className="badge">{selectedPreset.emoji} {selectedPreset.title}</span>}
          </div>
          <p className="tiny dim mt-8">{chatTitle || "New chat"}</p>
        </div>
        <div className="row">
          <span className="tiny dim mono" title="Monthly token allowance left">
            {tokensLeft < 0 ? `∞ tokens` : `${tokensShort(tokensLeft)} / ${tokensShort(tokensCap)} tokens`}
          </span>
          <span className="tiny dim mono">· {credits(balance)} cr.</span>
          <Link href="/app/billing" className="btn btn-sm btn-ghost">
            + Credits
          </Link>
        </div>
      </div>

      <div className="chat-scroll" ref={scrollRef}>
        {messages.length === 0 && (
          <div className="chat-empty">
            <span className="badge badge-live mb-16">model online</span>
            <h1>
              What are we
              <br />
              <span className="lime">breaking today?</span>
            </h1>
            <p className="lead mt-16">Code, strategy, copy, brutal reviews. No “great question!” and no filler.</p>
            {intent === "partner" && (
              <div className="card-soft mt-16" style={{ textAlign: "left", maxWidth: 560 }}>
                <div className="between">
                  <div>
                    <span className="eyebrow">partner mode</span>
                    <p className="small mt-8">
                      You get <b className="lime">5%</b> of every payment. Grab your link and share it.
                    </p>
                  </div>
                  <Link href="/app/referrals" className="btn btn-primary btn-sm">
                    Link
                  </Link>
                </div>
                {partnerLink && <p className="tiny dim mono mt-8">{partnerLink}</p>}
              </div>
            )}
            <div className="starter-grid">
              {STARTERS.map((starter) => (
                <button
                  key={starter.text}
                  type="button"
                  className="starter"
                  onClick={() => {
                    setPreset(starter.preset);
                    send(starter.text);
                  }}
                >
                  {starter.text}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) => (
          <div key={message.id} className={`msg ${message.role === "user" ? "msg-user" : "msg-ai"}`}>
            <div className="msg-head">
              {message.role === "user" ? "you" : `abyss · ${message.done ? "done" : "writing"}`}
              {message.role === "assistant" && message.done && (
                <span className="msg-tools">
                  <button type="button" className="icon-btn" aria-label="Copy" title="Copy" onClick={() => navigator.clipboard.writeText(message.content)}>
                    ⧉
                  </button>
                  <button type="button" className="icon-btn" aria-label="Share" title="Share" onClick={() => share(message.id)}>
                    ↗
                  </button>
                  <button type="button" className="icon-btn" aria-label="Regenerate" title="Another take" onClick={regenerate}>
                    ↻
                  </button>
                </span>
              )}
            </div>
            {message.role === "user" ? (
              <div className="msg-body">{message.content}</div>
            ) : (
              <div className="msg-body">
                {message.reasoning && (
                  <details className="reasoning">
                    <summary>Reasoning</summary>
                    <p>{message.reasoning}</p>
                  </details>
                )}
                {message.content ? <Markdown>{message.content}</Markdown> : <span className="dim mono tiny">typing<span className="caret" /></span>}
                {shared === message.id && <p className="tiny lime mt-8">Link copied</p>}
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {error && (
        <div className="form-error mt-16">
          {error}{" "}
          {upgrade && (
            <Link href="/app/billing" className="lime">
              Top up →
            </Link>
          )}
        </div>
      )}

      <div className="composer-wrap">
        <div className="composer">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Ask hard and specific…"
            rows={2}
            maxLength={14000}
          />
          <div className="composer-bar">
            <select className="mini-select" value={preset} onChange={(e) => setPreset(e.target.value)} aria-label="Mode">
              {presets.map((p) => (
                <option key={p.id} value={p.id} style={{ background: "#0c0d12" }}>
                  {p.emoji} {p.title}
                </option>
              ))}
            </select>
            <select
              className="mini-select"
              value={model}
              onChange={(e) => setModel(e.target.value as "flash" | "pro")}
              aria-label="Model"
            >
              <option value="flash" style={{ background: "#0c0d12" }}>ABYSS-1 Flash</option>
              <option value="pro" disabled={!canPro} style={{ background: "#0c0d12" }}>
                ABYSS-1 Pro{canPro ? "" : " · Abyss plan"}
              </option>
            </select>
            <span className="composer-spacer" />
            <span className="tiny dim" style={{ display: usedPct > 0 ? "block" : "none" }}>
              {tokensLeft < 0 ? "∞ tokens" : `${tokensShort(tokensLeft)} tokens`}
            </span>
            {streaming ? (
              <button type="button" className="send-btn" onClick={stop} title="Stop" aria-label="Stop the answer" style={{ background: "#ff4d6d", color: "#fff" }}>
                ■
              </button>
            ) : (
              <button type="button" className="send-btn" onClick={() => send()} disabled={!input.trim()} title="Send" aria-label="Send">
                ↑
              </button>
            )}
          </div>
        </div>
        <p className="composer-note">
          Enter to send · Shift+Enter for a new line. {BRAND.name} can be wrong; check what matters.{" "}
          <Link href="/app/billing" className="dim">
            {tokensLeft < 0 ? "no limit" : `${tokensShort(tokensLeft)} tokens left`}
          </Link>
        </p>
      </div>
    </div>
  );
}
