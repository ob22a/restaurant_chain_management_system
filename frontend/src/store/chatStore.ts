"use client";

import { create } from "zustand";
import { streamAssistantChat } from "@/lib/aiChat";
import { ApiError } from "@/lib/api";
import { ToolCallRecord } from "@/lib/types";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolCalls?: ToolCallRecord[];
  durationMs?: number;
};

type ChatState = {
  draft: string;
  messages: ChatMessage[];
  streaming: boolean;
  status: string | null;
  error: string | null;
  open: boolean;
  returnPath: string;
};

type ChatAction =
  | { type: "draft"; value: string }
  | { type: "open" }
  | { type: "close" }
  | { type: "remember"; returnPath: string }
  | { type: "submit"; userMessage: ChatMessage; assistantMessage: ChatMessage }
  | { type: "status"; value: string }
  | { type: "token"; value: string }
  | { type: "done"; answer: string; toolCalls: ToolCallRecord[]; durationMs?: number }
  | { type: "fail"; error: string }
  | { type: "reset" };

const initialState: ChatState = {
  draft: "",
  messages: [],
  streaming: false,
  status: null,
  error: null,
  open: false,
  returnPath: "/",
};

function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "draft":
      return { ...state, draft: action.value };
    case "open":
      return { ...state, open: true };
    case "close":
      return { ...state, open: false };
    case "remember":
      return { ...state, returnPath: action.returnPath };
    case "submit":
      return {
        ...state,
        draft: "",
        streaming: true,
        status: "Looking up live restaurant data...",
        error: null,
        messages: [...state.messages, action.userMessage, action.assistantMessage],
      };
    case "status":
      return { ...state, status: action.value };
    case "token": {
      const messages = [...state.messages];
      const last = messages[messages.length - 1];
      if (last?.role === "assistant") {
        messages[messages.length - 1] = { ...last, content: last.content + action.value };
      }
      return { ...state, status: null, messages };
    }
    case "done": {
      const messages = [...state.messages];
      const last = messages[messages.length - 1];
      if (last?.role === "assistant") {
        messages[messages.length - 1] = {
          ...last,
          content: action.answer || last.content,
          toolCalls: action.toolCalls,
          durationMs: action.durationMs,
        };
      }
      return { ...state, streaming: false, status: null, messages };
    }
    case "fail":
      return { ...state, streaming: false, status: null, error: action.error };
    case "reset":
      return initialState;
  }
}

interface ChatStore extends ChatState {
  dispatch: (action: ChatAction) => void;
  send: (question: string) => Promise<void>;
}

export const useChatStore = create<ChatStore>((set, get) => ({
  ...initialState,
  dispatch: (action) => set(chatReducer(get(), action)),
  send: async (question) => {
    const trimmed = question.trim();
    if (!trimmed || get().streaming) {
      return;
    }
    const history = get()
      .messages.filter((message) => message.content.trim())
      .slice(-12)
      .map((message) => ({ role: message.role, content: message.content }));
    get().dispatch({
      type: "submit",
      userMessage: { id: crypto.randomUUID(), role: "user", content: trimmed },
      assistantMessage: { id: crypto.randomUUID(), role: "assistant", content: "" },
    });
    try {
      await streamAssistantChat(trimmed, history, {
        onStatus: (text) => get().dispatch({ type: "status", value: text }),
        onToken: (text) => get().dispatch({ type: "token", value: text }),
        onDone: (event) => get().dispatch({ type: "done", answer: event.answer, toolCalls: event.toolCalls ?? [], durationMs: event.durationMs }),
      });
    } catch (error) {
      get().dispatch({
        type: "fail",
        error: error instanceof ApiError ? error.message : "The assistant could not answer.",
      });
    }
  },
}));
