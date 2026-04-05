import { ChatWindow } from "@/components/chat-window";

export default function HomePage() {
  return (
    <main className="app-shell">
      <section className="app-shell__inner">
        <header className="hero">
          <div className="hero__copy">
            <span className="eyebrow">
              <span className="eyebrow__star">✺</span>
              QuickBooks AI interface
            </span>
            <h1>Quiet luxury outside. Pure terminal inside.</h1>
            <p>
              A warm editorial frame for attention. A pitch-black command surface for authority.
              This demo turns plain-language accounting questions into live QuickBooks answers through your MCP backend.
            </p>
            <div className="hero__meta">
              <span className="hero__badge">Read-only MCP workflows</span>
              <span className="hero__badge">Natural-language answers</span>
              <span className="hero__badge">Built for screen demos</span>
            </div>
          </div>
        </header>

        <ChatWindow />
      </section>
    </main>
  );
}
