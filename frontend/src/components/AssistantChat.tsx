"use client";

import { FormEvent, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { StatusMessage } from "@/components/StatusMessage";
import { useAuthStore } from "@/store/authStore";
import { useChatStore } from "@/store/chatStore";

function WaitingDots({ label }: { label: string }) {
  return (
    <span className="waiting-dots" role="status" aria-live="polite" aria-label={label}>
      <span />
      <span />
      <span />
    </span>
  );
}

export function AssistantChat({ layout }: { layout: "dock" | "page" }) {
  const role = useAuthStore((state) => state.user?.role);
  const signedIn = useAuthStore((state) => state.status === "signedIn");
  const draft = useChatStore((state) => state.draft);
  const messages = useChatStore((state) => state.messages);
  const streaming = useChatStore((state) => state.streaming);
  const status = useChatStore((state) => state.status);
  const error = useChatStore((state) => state.error);
  const returnPath = useChatStore((state) => state.returnPath);
  const dispatch = useChatStore((state) => state.dispatch);
  const send = useChatStore((state) => state.send);
  const pathname = usePathname();
  const router = useRouter();
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, status]);

  const suggestions =
    role === "CUSTOMER"
      ? ["Which branches are taking orders?", "What vegetarian dishes are on the menu?", "What is the status of my recent orders?"]
      : role === "ADMIN"
        ? ["Which branches are open and how busy are they?", "Which branches are paused?", "Summarize current orders by status."]
        : ["Summarize current orders by status.", "Which dishes are unavailable?", "List pending orders."];

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    await send(draft);
  };

  const transcript = (
    <>
      {signedIn && (layout === "page" || messages.length === 0) ? (
        <div className="mb-4 flex flex-wrap gap-2">
          {suggestions.map((suggestion) => (
            <button key={suggestion} type="button" className="chip text-left" onClick={() => void send(suggestion)} disabled={streaming}>
              {suggestion}
            </button>
          ))}
        </div>
      ) : null}
      {messages.length === 0 ? (
        <StatusMessage kind="empty">Ask a question to start the chat.</StatusMessage>
      ) : null}
      <div className="space-y-4">
        {messages.map((message) => (
          <article key={message.id} className={message.role === "user" ? "ml-8 text-right" : "mr-8"}>
            <p className="text-[11px] uppercase tracking-[0.16em] text-[var(--gold)]">
              {message.role === "user" ? "You" : "Ferfer Tera"}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-6">
              {message.content || (streaming && message.role === "assistant" ? <WaitingDots label="Assistant is working" /> : "")}
            </p>
            {message.durationMs != null ? (
              <p className="mt-2 text-left text-xs text-[var(--muted)]">Answered in {message.durationMs} ms</p>
            ) : null}
            {message.toolCalls && message.toolCalls.length > 0 ? (
              <ul className="mt-3 space-y-2 text-left text-xs text-[var(--muted)]">
                {message.toolCalls.map((call, index) => (
                  <li key={`${call.toolName}-${index}`}>
                    {call.toolName} · {call.status} · {call.durationMs} ms
                    <span className="mt-0.5 block break-all">{call.summary}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </article>
        ))}
      </div>
      {status ? (
        <div className="mt-4">
          <StatusMessage kind="loading">
            <span className="inline-flex items-center gap-2">
              {status}
              <WaitingDots label={status} />
            </span>
          </StatusMessage>
        </div>
      ) : null}
      {error ? (
        <div className="mt-4">
          <StatusMessage kind="error">{error}</StatusMessage>
        </div>
      ) : null}
      <div ref={bottomRef} />
    </>
  );

  const composer = signedIn ? (
    <form className="flex gap-2" onSubmit={onSubmit}>
      <input
        className="field-grow text-sm"
        value={draft}
        onChange={(event) => dispatch({ type: "draft", value: event.target.value })}
        placeholder={role === "CUSTOMER" ? "Ask about a dish or your order" : "Ask about a restaurant or the kitchen"}
        aria-label="Message"
        required
      />
      <button type="submit" disabled={streaming} className="order-button shrink-0 disabled:opacity-60">
        {streaming ? <WaitingDots label="Sending" /> : "Send"}
      </button>
    </form>
  ) : (
    <p className="text-sm text-[var(--muted)]">
      <Link href="/login" className="text-[var(--clay)]">
        Sign in
      </Link>{" "}
      to ask about dishes, hours, or orders.
    </p>
  );

  if (layout === "dock") {
    return (
      <section
        className="flex h-[min(32rem,calc(100dvh-7rem))] w-[min(24rem,calc(100vw-2.5rem))] flex-col border border-[var(--line)] bg-[var(--paper)] shadow-sm"
        aria-label="Chat"
      >
        <header className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
          <p className="font-serif text-xl">Chat</p>
          <div className="flex items-center gap-3 text-sm">
            {signedIn ? (
              <Link
                href="/assistant"
                className="text-[var(--clay)]"
                onClick={() => dispatch({ type: "remember", returnPath: pathname })}
              >
                Expand
              </Link>
            ) : null}
            <button type="button" className="text-[var(--muted)]" onClick={() => dispatch({ type: "close" })}>
              Close
            </button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{signedIn ? transcript : null}</div>
        <div className="border-t border-[var(--line)] px-4 py-3">{composer}</div>
      </section>
    );
  }

  return (
    <section className="mx-auto flex min-h-[70vh] max-w-3xl flex-col">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl leading-tight sm:text-4xl">Chat</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--muted)]">
            {role === "CUSTOMER"
              ? "Ask about dishes, branch hours, or your own orders. Answers stream in as the assistant reads live data."
              : "Ask about restaurants, menus, or kitchen orders. Answers stream in as the assistant reads live data."}
          </p>
        </div>
        <button
          type="button"
          className="text-sm text-[var(--clay)]"
          onClick={() => {
            dispatch({ type: "open" });
            router.push(returnPath === "/assistant" ? "/" : returnPath);
          }}
        >
          Use the corner
        </button>
      </header>
      <div className="min-h-80 flex-1 border border-[var(--line)] bg-[var(--paper)] p-4">{transcript}</div>
      <div className="mt-4">{composer}</div>
    </section>
  );
}
