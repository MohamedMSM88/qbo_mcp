"use client";

import { FormEvent, useEffect, useState } from "react";

type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  meta?: string;
  data?: unknown;
};

type ChatResponse = {
  answer: string;
  tool: string;
  arguments: Record<string, unknown>;
  result: unknown;
};

const starterQuestions = [
  "How many overdue invoices do I have?",
  "How much balance do I owe right now?",
  "Show my company info.",
];

const previewExamples = [
  {
    question: "How many overdue invoices do I have right now?",
    answer: "You have 20 overdue invoices with a combined open balance of $5,281.52. The largest balances are concentrated in a handful of customer accounts.",
  },
  {
    question: "What does my balance sheet look like today?",
    answer: "As of today, total assets are $23,436.29, total liabilities are $31,131.33, and total equity is negative at $7,695.04.",
  },
  {
    question: "Give me a quick company snapshot.",
    answer: "Your QuickBooks company is set up in the US and the primary contact profile is configured correctly for day-to-day operations.",
  },
];

export function ChatWindow() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [previewPhase, setPreviewPhase] = useState<"user" | "thinking" | "assistant">("user");
  const [previewChars, setPreviewChars] = useState(0);

  useEffect(() => {
    if (messages.length > 0 || loading) {
      return;
    }

    const active = previewExamples[previewIndex];
    const targetText = previewPhase === "user" ? active.question : previewPhase === "assistant" ? active.answer : "";
    const isComplete = previewChars >= targetText.length;

    const timeout = window.setTimeout(() => {
      if (previewPhase === "thinking") {
        setPreviewPhase("assistant");
        setPreviewChars(0);
        return;
      }

      if (!isComplete) {
        setPreviewChars((current) => current + 1);
        return;
      }

      if (previewPhase === "user") {
        setPreviewPhase("thinking");
        return;
      }

      setPreviewIndex((current) => (current + 1) % previewExamples.length);
      setPreviewPhase("user");
      setPreviewChars(0);
    }, previewPhase === "thinking"
      ? 1600
      : isComplete
        ? (previewPhase === "user" ? 900 : 2800)
        : (previewPhase === "user" ? 52 : 34));

    return () => window.clearTimeout(timeout);
  }, [loading, messages.length, previewChars, previewIndex, previewPhase]);

  const activePreview = previewExamples[previewIndex];
  const previewQuestion = previewPhase === "user"
    ? activePreview.question.slice(0, previewChars)
    : activePreview.question;
  const previewAnswer = previewPhase === "assistant"
    ? activePreview.answer.slice(0, previewChars)
    : "";
  const previewThinking = previewPhase === "thinking";
  const previewButtonThinking = messages.length === 0 && (previewPhase === "thinking" || previewPhase === "assistant");

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) {
      return;
    }

    setLoading(true);
    setError(null);

    const nextUserMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      text: trimmed,
    };

    setMessages((current) => [...current, nextUserMessage]);
    setInput("");

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: trimmed,
          history: messages.map(({ role, text }) => ({ role, text })),
        }),
      });

      const payload = (await response.json()) as ChatResponse | { error: string };
      if (!response.ok || "error" in payload) {
        throw new Error("error" in payload ? payload.error : "Request failed");
      }

      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: payload.answer,
          meta: `${payload.tool} ${JSON.stringify(payload.arguments)}`,
          data: payload.result,
        },
      ]);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Unexpected error";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(input);
  }

  return (
    <div className="chat-layout">
      <aside className="side-stack">
        <div className="side-card">
          <span className="side-card__label">Accounting workflow</span>
          <h3>Ask QuickBooks questions in plain language.</h3>
          <p>
            Check overdue invoices, read the balance sheet, inspect vendor context, and get fast operational answers from
            your QuickBooks data without digging through the dashboard manually.
          </p>
        </div>

        <div className="side-card">
          <span className="side-card__label">Typical asks</span>
          <div className="proof-grid">
            <div className="proof-grid__row">
              <span>Overdue invoices</span>
              <span>AR snapshot</span>
            </div>
            <div className="proof-grid__row">
              <span>Balance sheet</span>
              <span>financial position</span>
            </div>
            <div className="proof-grid__row">
              <span>Vendor status</span>
              <span>AP context</span>
            </div>
          </div>
        </div>

        <div className="side-card">
          <span className="side-card__label">What you can do</span>
          <ul>
            <li>Check overdue invoices and accounts receivable in seconds.</li>
            <li>Read balance-sheet and company-level QuickBooks context in plain language.</li>
            <li>Move from question to answer without digging through multiple QBO screens.</li>
          </ul>
        </div>
      </aside>

      <section className="terminal">
        <div className="terminal__inner">
          <div className="terminal__topbar">
            <div className="terminal__title-wrap">
              <span className="terminal__label">Console / QBO session</span>
              <h2 className="terminal__title">Chat with your senior accountant.</h2>
              <p className="terminal__subtitle">Minimal surface. Live QuickBooks data. Clear financial answers.</p>
            </div>
            <span className="terminal__badge">MCP-backed</span>
          </div>

          <div className="terminal__messages">
            {messages.length === 0 ? (
              <>
                <div className="terminal__empty">
                  <div>[ready] customers, invoices, company info, financial reports</div>
                </div>
                <section className="preview-stage" aria-label="Sample conversation preview">
                  <div className="preview-stage__halo" />
                  <article className="preview-card preview-card--question">
                    <span className="preview-card__label">Sample question</span>
                    <p className="preview-card__text">
                      {previewQuestion}
                      <span className="bubble__cursor">█</span>
                    </p>
                  </article>
                  <article className={`preview-card preview-card--answer ${previewPhase === "assistant" ? "preview-card--visible" : ""}`}>
                    <span className="preview-card__label">Sample answer</span>
                    <p className="preview-card__text preview-card__text--answer">
                      {previewAnswer || (previewThinking ? "Thinking..." : "Waiting for response...")}
                    </p>
                  </article>
                </section>
              </>
            ) : null}

            {messages.map((message) => (
              <article
                key={message.id}
                className={`bubble ${message.role === "user" ? "bubble--user" : "bubble--assistant"}`}
              >
                <span className="bubble__role">{message.role === "user" ? "user input" : "assistant output"}</span>
                <div>{message.text}</div>
                {message.role === "assistant" && message.meta ? (
                  <details className="bubble__meta">
                    <summary>Debug details</summary>
                    <div className="bubble__meta-body">{message.meta}</div>
                    {message.data ? <pre>{JSON.stringify(message.data, null, 2)}</pre> : null}
                  </details>
                ) : null}
              </article>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="terminal__composer">
            <textarea
              className="terminal__textarea"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask something like: how much balance do I owe right now?"
              rows={4}
            />
            <div className="terminal__controls">
              <div className="terminal__chips">
                {starterQuestions.map((question) => (
                  <button
                    key={question}
                    type="button"
                    className="terminal__chip"
                    onClick={() => void sendMessage(question)}
                  >
                    {question}
                  </button>
                ))}
              </div>
              <button type="submit" disabled={loading} className={`terminal__submit ${previewButtonThinking ? "terminal__submit--raised" : ""}`}>
                {loading ? "Running..." : previewButtonThinking ? "Thinking" : "Run query"}
              </button>
            </div>
            {error ? <p className="terminal__error">{error}</p> : null}
          </form>
        </div>
      </section>
    </div>
  );
}
