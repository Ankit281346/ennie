"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Plus,
  ShoppingBag,
  Send,
  ShieldCheck,
  Clock,
  Trash2,
  Minus,
  CheckCircle2,
  AlertTriangle,
  MessageSquare,
  User as UserIcon,
  Receipt,
  Menu,
  X,
  LogOut,
  Sun,
  Moon,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Users,
  Copy,
  CloudSun,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { DishCard } from "@/components/DishCard";
import { ToolTracePanel } from "@/components/ToolTracePanel";
import type { DishCard as DishCardType, ToolTrace } from "@/lib/genie-agent";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");

const SUGGESTED_PROMPTS = [
  "Order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian",
  "Get me a light jain lunch",
  "Bhai 300 ke andar kuch teekha veg bhej do 30 min me, bina mungfali",
  "Order 10 paneer biryanis for the office",
];

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  traces?: ToolTrace[];
  cards?: DishCardType[];
}

interface CartState {
  cartId?: string;
  version?: number;
  restaurant?: { id: string; name: string; city: string; cuisine: string } | null;
  items: Array<{
    dishId: string;
    name: string;
    vegType: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  subtotal: number;
  tax: number;
  deliveryFee: number;
  total: number;
  etaMinutes: number;
  requiresHighValueAck?: boolean;
}

interface PreviewState {
  confirmationId: string;
  expiresAt: string;
  approvalStatus?: "PENDING" | "APPROVED";
  total: number;
  etaMinutes: number;
  requiresHighValueAck: boolean;
  highValueMessage?: string | null;
}

interface OrderRecord {
  id: string;
  status: string;
  total: number;
  etaMinutes: number;
  restaurant: { name: string; city: string };
  items: Array<{ dishName: string; quantity: number }>;
}

interface ProfileState {
  id: string;
  name: string;
  email: string;
  diet: "veg" | "jain" | "egg" | "nonveg";
  allergens: string[];
  defaultBudget: number;
  defaultAddress?: { city: string; street: string } | null;
}

interface ConversationSummary {
  id: string;
  title: string;
}

function renderFormattedText(text: string) {
  return text.split("\n").map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return (
      <span key={lineIdx} className="block min-h-[1em]">
        {parts.map((part, idx) => {
          if (part.startsWith("**") && part.endsWith("**")) {
            return (
              <strong key={idx} className="font-semibold">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith("`") && part.endsWith("`")) {
            return (
              <code
                key={idx}
                className="font-mono text-[12px] px-1.5 py-0.5 rounded bg-surfaceLow border border-surfaceBorder"
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          return <span key={idx}>{part}</span>;
        })}
      </span>
    );
  });
}

export default function HomePage() {
  const [authenticated, setAuthenticated] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [backendWaking, setBackendWaking] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [csrfToken, setCsrfToken] = useState<string>("");
  const [profile, setProfile] = useState<ProfileState | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvoId, setActiveConvoId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeTool, setActiveTool] = useState<{ tool: string } | null>(null);
  const [cart, setCart] = useState<CartState>({
    items: [],
    subtotal: 0,
    tax: 0,
    deliveryFee: 0,
    total: 0,
    etaMinutes: 0,
  });
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [highValueAckChecked, setHighValueAckChecked] = useState(false);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [engineInfo, setEngineInfo] = useState<{ mode: string; provider: string } | null>(null);
  const [isDark, setIsDark] = useState(false);
  const [voiceAutoSpeak, setVoiceAutoSpeak] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const [contextSuggestions, setContextSuggestions] = useState<{
    city: string;
    mealTime: { period: string; label: string };
    weather: { tempC: number; condition: string; tag: string; cravingHint: string };
    picks: Array<DishCardType & { contextReason?: string }>;
    suggestedPrompts: string[];
  } | null>(null);
  const [activeGroup, setActiveGroup] = useState<{
    code: string;
    title: string;
    participants: string[];
    items: Array<{ id: string; participantName: string; dishName: string; quantity: number; lineTotal: number }>;
    subtotal: number;
  } | null>(null);
  const [copiedGroupLink, setCopiedGroupLink] = useState(false);

  const speakText = useCallback((rawText: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const cleaned = rawText
        .replace(/\*\*|`/g, "")
        .replace(/₹/g, "rupees ")
        .replace(/•/g, ", ");
      const utter = new SpeechSynthesisUtterance(cleaned);
      utter.lang = "en-IN";
      utter.rate = 1.03;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore unsupported TTS engines
    }
  }, []);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
  };

  // Mobile drawers
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);

  // Onboarding / Profile form
  const [authMode, setAuthMode] = useState<"eval" | "login" | "register">("eval");
  const [diet, setDiet] = useState<"veg" | "jain" | "egg" | "nonveg">("veg");
  const [allergensInput, setAllergensInput] = useState("peanut");
  const [city, setCity] = useState("Bengaluru");
  const [budget, setBudget] = useState(500);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null);

  const authedFetch = useCallback(
    async (path: string, init?: RequestInit) => {
      const method = (init?.method || "GET").toUpperCase();
      const needsCsrf = method !== "GET" && method !== "HEAD";
      const res = await fetch(`${API_URL}${path}`, {
        ...init,
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(needsCsrf && csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
          ...(init?.headers || {}),
        },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || "Request failed");
      }
      return data;
    },
    [csrfToken]
  );

  const refreshWorkspace = useCallback(async () => {
    if (!authenticated) return;
    try {
      const [p, c, o, convs, ctxSugg] = await Promise.all([
        authedFetch("/api/profile"),
        authedFetch("/api/cart"),
        authedFetch("/api/orders"),
        authedFetch("/api/conversations"),
        authedFetch("/api/suggestions/context").catch(() => null),
      ]);
      setProfile(p);
      setCart(c);
      setOrders(o.orders || []);
      setConversations(convs.conversations || []);
      if (ctxSugg) setContextSuggestions(ctxSugg);
    } catch {
      // Session may have expired
    }
  }, [authenticated, authedFetch]);

  useEffect(() => {
    let cancelled = false;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      if (!cancelled) {
        ctrl.abort();
        setBackendWaking(true);
        setAuthChecking(false);
      }
    }, 2500);

    fetch(`${API_URL}/api/auth/session`, {
      credentials: "include",
      signal: ctrl.signal,
    })
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const data = await res.json();
        setBackendWaking(false);
        if (data?.authenticated) {
          setCsrfToken(String(data.csrfToken || ""));
          setProfile(data.user || null);
          setAuthenticated(true);
        }
      })
      .catch(() => {
        // Retry once in background with longer timeout if initial check aborted during cold start
        if (cancelled) return;
        fetch(`${API_URL}/api/auth/session`, { credentials: "include" })
          .then(async (res) => {
            if (!res.ok || cancelled) return;
            setBackendWaking(false);
            const data = await res.json();
            if (data?.authenticated) {
              setCsrfToken(String(data.csrfToken || ""));
              setProfile(data.user || null);
              setAuthenticated(true);
            }
          })
          .catch(() => {});
      })
      .finally(() => {
        clearTimeout(timer);
        if (!cancelled) setAuthChecking(false);
      });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, []);

  useEffect(() => {
    if (authenticated) {
      refreshWorkspace();
    }
  }, [authenticated, refreshWorkspace]);

  useEffect(() => {
    if (!authenticated) return;
    const interval = setInterval(() => {
      authedFetch("/api/orders")
        .then((o) => setOrders(o.orders || []))
        .catch(() => {});
      if (activeGroup?.code) {
        fetch(`${API_URL}/api/group-orders/${encodeURIComponent(activeGroup.code)}`)
          .then(async (r) => (r.ok ? r.json() : null))
          .then((g) => {
            if (g) setActiveGroup(g);
          })
          .catch(() => {});
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [authenticated, authedFetch, activeGroup?.code]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);

    const endpoint =
      authMode === "eval"
        ? "/api/auth/eval-session"
        : authMode === "register"
          ? "/api/auth/register"
          : "/api/auth/login";
    const payload =
      authMode === "eval"
        ? {
            diet,
            allergens: allergensInput
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            city,
            budget: Number(budget) || 500,
          }
        : authMode === "register"
          ? {
              email,
              password,
              name: name || "Twiggy User",
              diet,
              allergens: allergensInput
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
              city,
              defaultBudget: Number(budget) || 500,
            }
          : { email, password };

    try {
      let data: { authenticated?: boolean; csrfToken?: string; user?: ProfileState; message?: string } | null = null;
      const maxAttempts = 4;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const res = await fetch(`${API_URL}${endpoint}`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          const rawText = await res.text();
          let parsed: { authenticated?: boolean; csrfToken?: string; user?: ProfileState; message?: string } = {};
          try {
            parsed = rawText ? JSON.parse(rawText) : {};
          } catch {
            parsed = {};
          }

          if (res.status >= 502 && attempt < maxAttempts) {
            setBackendWaking(true);
            fetch(`${API_URL}/api/health`).catch(() => {});
            await new Promise((r) => setTimeout(r, 3000));
            continue;
          }

          if (!res.ok) {
            throw new Error(
              parsed.message ||
                (res.status >= 500
                  ? "Backend server is waking up; please wait a moment and try again."
                  : authMode === "eval"
                    ? "Failed to create isolated session"
                    : authMode === "register"
                      ? "Registration failed"
                      : "Login failed")
            );
          }

          data = parsed;
          setBackendWaking(false);
          break;
        } catch (err) {
          const isNetwork = err instanceof TypeError;
          if (isNetwork && attempt < maxAttempts) {
            setBackendWaking(true);
            fetch(`${API_URL}/api/health`).catch(() => {});
            await new Promise((r) => setTimeout(r, 3000));
            continue;
          }
          throw err;
        }
      }

      if (!data) throw new Error("Backend server is still waking up; please retry.");

      setCsrfToken(String(data.csrfToken || ""));
      setProfile(data.user || null);
      setAuthenticated(true);
      setMessages([]);
      setPreview(null);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication error");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch(`${API_URL}/api/auth/logout`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        },
        body: JSON.stringify({}),
      });
    } catch {
      // Clear local state regardless
    }
    setAuthenticated(false);
    setCsrfToken("");
    setProfile(null);
    setMessages([]);
    setCart({ items: [], subtotal: 0, tax: 0, deliveryFee: 0, total: 0, etaMinutes: 0 });
    setPreview(null);
    setOrders([]);
  };

  const startNewConversation = () => {
    setActiveConvoId(null);
    setMessages([]);
    setPreview(null);
  };

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || !authenticated || isStreaming) return;

    if (!textOverride) setInput("");
    setStatusMessage(null);

    let convoId = activeConvoId;
    if (!convoId) {
      try {
        const c = await authedFetch("/api/conversations", {
          method: "POST",
          body: JSON.stringify({ title: content.slice(0, 50) }),
        });
        convoId = c.id;
        setActiveConvoId(c.id);
        setConversations((prev) => [{ id: c.id, title: c.title }, ...prev]);
      } catch {
        // Non-fatal if persistence fails
      }
    }

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content,
    };
    const assistantId = `a_${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      traces: [],
      cards: [],
    };

    const historyForApi = [...messages, userMsg].map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setIsStreaming(true);

    if (convoId) {
      authedFetch(`/api/conversations/${convoId}/messages`, {
        method: "POST",
        body: JSON.stringify({ role: "user", content }),
      }).catch(() => {});
    }

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        },
        body: JSON.stringify({
          messages: historyForApi,
          pendingConfirmationId: preview?.confirmationId ?? null,
          pendingRequiresHighValue: preview?.requiresHighValueAck ?? false,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error("Failed to connect to Genie streaming endpoint");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finalText = "";
      let finalTraces: ToolTrace[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const rawEvent of events) {
          const lines = rawEvent.split("\n");
          const evType = lines.find((l) => l.startsWith("event:"))?.slice(6).trim();
          const dataLine = lines.find((l) => l.startsWith("data:"))?.slice(5).trim();
          if (!evType || !dataLine) continue;
          const payload = JSON.parse(dataLine);

          if (evType === "tool_start") {
            setActiveTool({ tool: payload.tool });
          } else if (evType === "tool_result") {
            setActiveTool(null);
            finalTraces = [...finalTraces, payload];
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, traces: [...(m.traces || []), payload] } : m
              )
            );
          } else if (evType === "text_delta") {
            finalText += payload.delta;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: m.content + payload.delta } : m
              )
            );
          } else if (evType === "cards") {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, cards: payload.cards } : m))
            );
          } else if (evType === "cart_update") {
            setCart(payload);
            setPreview(null);
          } else if (evType === "preview_update") {
            setPreview(payload);
            setHighValueAckChecked(false);
          } else if (evType === "done") {
            if (payload.mode) {
              setEngineInfo({ mode: String(payload.mode), provider: String(payload.provider || "") });
            }
          } else if (evType === "error") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: `Error: ${payload.message}` } : m
              )
            );
          }
        }
      }

      if (convoId && finalText) {
        authedFetch(`/api/conversations/${convoId}/messages`, {
          method: "POST",
          body: JSON.stringify({
            role: "assistant",
            content: finalText,
            toolTracesJson: finalTraces,
          }),
        }).catch(() => {});
      }

      if (voiceAutoSpeak && finalText) {
        speakText(finalText);
      }

      const o = await authedFetch("/api/orders");
      setOrders(o.orders || []);
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: err instanceof Error ? err.message : "Stream error" }
            : m
        )
      );
    } finally {
      setActiveTool(null);
      setIsStreaming(false);
    }
  };

  const handleAddDish = async (dishId: string) => {
    try {
      setStatusMessage(null);
      const updated = await authedFetch("/api/cart/items", {
        method: "POST",
        body: JSON.stringify({ dishId, quantity: 1, replaceRestaurant: true }),
      });
      setCart(updated);
      setPreview(null);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Could not add item");
    }
  };

  const handleUpdateQty = async (dishId: string, quantity: number) => {
    try {
      setStatusMessage(null);
      const updated = await authedFetch(`/api/cart/items/${dishId}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity }),
      });
      setCart(updated);
      setPreview(null);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Could not update cart");
    }
  };

  const handlePreviewOrder = async () => {
    try {
      setStatusMessage(null);
      const p = await authedFetch("/api/orders/preview", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setPreview(p);
      setHighValueAckChecked(false);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Preview failed");
    }
  };

  const handleApproveOrder = async () => {
    if (!preview) return;
    try {
      setStatusMessage(null);
      await authedFetch(`/api/orders/confirmations/${preview.confirmationId}/approve`, {
        method: "POST",
        body: JSON.stringify({
          highValueConfirmed: preview.requiresHighValueAck ? highValueAckChecked : undefined,
        }),
      });
      setPreview((prev) => (prev ? { ...prev, approvalStatus: "APPROVED" } : prev));
      setStatusMessage("Order preview approved. Ready to place order.");
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Approval failed");
    }
  };

  const handlePlaceOrder = async () => {
    if (!preview) return;
    try {
      setStatusMessage(null);
      const order = await authedFetch("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          confirmationId: preview.confirmationId,
          highValueConfirmed: preview.requiresHighValueAck ? highValueAckChecked : undefined,
        }),
      });
      setPreview(null);
      setCart({ items: [], subtotal: 0, tax: 0, deliveryFee: 0, total: 0, etaMinutes: 0 });
      const o = await authedFetch("/api/orders");
      setOrders(o.orders || []);
      setStatusMessage(`Order ${order.id} placed! ETA ${order.etaMinutes}m.`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Order failed");
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      await authedFetch(`/api/orders/${orderId}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Cancelled from UI" }),
      });
      const o = await authedFetch("/api/orders");
      setOrders(o.orders || []);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Cancel failed");
    }
  };

  const toggleVoiceInput = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setStatusMessage("Browser voice input unavailable here — type English or Hinglish anytime.");
      return;
    }
    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const last = event.results[event.results.length - 1];
      const transcript = last?.[0]?.transcript || "";
      setInput(transcript);
      if (last?.isFinal && transcript.trim()) {
        setIsListening(false);
        sendMessage(transcript);
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    recognitionRef.current = rec;
    setIsListening(true);
    rec.start();
  };

  const handleStartGroupOrder = async () => {
    try {
      setStatusMessage(null);
      const group = await authedFetch("/api/group-orders", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setActiveGroup(group);
      setStatusMessage(`Group order ${group.code} created! Share the link with friends.`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Could not start group order");
    }
  };

  const handleSyncGroupOrder = async () => {
    if (!activeGroup) return;
    try {
      setStatusMessage(null);
      const synced = await authedFetch(`/api/group-orders/${activeGroup.code}/sync-to-cart`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setCart(synced);
      setPreview(null);
      setStatusMessage(`Synced ${activeGroup.items.length} group items into your Live Cart!`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Could not sync group items");
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background text-mutedFg text-sm gap-3">
        <div className="w-10 h-10 rounded-md bg-accent text-[#241912] flex items-center justify-center animate-pulse">
          <Sparkles className="w-5 h-5" />
        </div>
        <span>Restoring secure session…</span>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-background text-foreground">
        <div className="w-full max-w-md rounded-md border border-surfaceBorder bg-surface p-6 shadow-2xl space-y-6">
          {backendWaking && (
            <div className="rounded-sm border border-warning/30 bg-warning-bg text-warning-fg px-3 py-2 text-xs">
              Waking backend API server (free-tier cold start can take ~45s). You can choose your profile below and sign in as soon as it finishes booting.
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-md bg-accent text-[#241912] flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-headline text-xl font-bold tracking-tight">Twiggy Genie</h1>
                <p className="text-xs font-mono text-mutedFg">MCP v1.0 · Guardrails Active</p>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              title="Toggle Light / Dark Theme"
              className="p-2 rounded-sm border border-surfaceBorder bg-surfaceLow text-mutedFg hover:text-foreground transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 rounded-sm bg-surfaceLow border border-surfaceBorder text-xs">
            {(["eval", "login", "register"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setAuthMode(m)}
                className={`py-1.5 rounded-sm font-medium capitalize transition-colors ${
                  authMode === m ? "bg-surface text-foreground border border-surfaceBorder shadow-sm" : "text-mutedFg hover:text-foreground"
                }`}
              >
                {m === "eval" ? "Quick Profile" : m}
              </button>
            ))}
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4 text-sm">
            {authMode !== "eval" && (
              <>
                {authMode === "register" && (
                  <div>
                    <label className="block text-xs text-mutedFg mb-1">Full Name</label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ankit Jaiswal"
                      className="w-full rounded-sm bg-surfaceLow border border-surfaceBorder px-3 py-2 text-sm text-foreground focus:outline-none focus:border-accent"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs text-mutedFg mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-sm bg-surfaceLow border border-surfaceBorder px-3 py-2 text-sm text-foreground focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-xs text-mutedFg mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-sm bg-surfaceLow border border-surfaceBorder px-3 py-2 text-sm text-foreground focus:outline-none focus:border-accent"
                  />
                </div>
              </>
            )}

            {authMode !== "login" && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-mutedFg mb-1">Diet</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as typeof diet)}
                    className="w-full rounded-sm bg-surfaceLow border border-surfaceBorder px-3 py-2 text-sm text-foreground focus:outline-none focus:border-accent"
                  >
                    <option value="veg">Vegetarian</option>
                    <option value="jain">Jain</option>
                    <option value="egg">Eggetarian</option>
                    <option value="nonveg">Non-Veg</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-mutedFg mb-1">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-sm bg-surfaceLow border border-surfaceBorder px-3 py-2 text-sm text-foreground focus:outline-none focus:border-accent"
                  >
                    {["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-mutedFg mb-1">Allergens</label>
                  <input
                    type="text"
                    value={allergensInput}
                    onChange={(e) => setAllergensInput(e.target.value)}
                    placeholder="peanut, dairy"
                    className="w-full rounded-sm bg-surfaceLow border border-surfaceBorder px-3 py-2 text-sm text-foreground focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-xs text-mutedFg mb-1">Default Budget (₹)</label>
                  <input
                    type="number"
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="w-full rounded-sm bg-surfaceLow border border-surfaceBorder px-3 py-2 text-sm text-foreground focus:outline-none focus:border-accent"
                  />
                </div>
              </div>
            )}

            {authError && (
              <p className="text-xs text-danger-fg bg-danger-bg border border-danger/30 rounded-sm px-3 py-2">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-2.5 rounded-sm bg-accent hover:bg-accent-hover disabled:opacity-60 text-[#241912] font-semibold transition-colors"
            >
              {authSubmitting
                ? "Connecting to Twiggy Genie…"
                : authMode === "eval"
                  ? "Start Isolated Session"
                  : authMode === "register"
                    ? "Create Account"
                    : "Sign In"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-background text-foreground overflow-hidden">
      {/* Mobile Header */}
      <header className="lg:hidden flex items-center justify-between px-4 py-3 border-b border-surfaceBorder bg-surface">
        <button onClick={() => setLeftOpen(true)} className="p-1.5 rounded-sm hover:bg-surfaceHover">
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 font-headline font-semibold text-sm">
          <Sparkles className="w-4 h-4 text-accent" /> Twiggy Genie
        </div>
        <button
          onClick={() => setRightOpen(true)}
          className="relative p-1.5 rounded-sm hover:bg-surfaceHover"
        >
          <ShoppingBag className="w-5 h-5" />
          {cart.items.length > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-accent text-white text-[10px] font-bold flex items-center justify-center">
              {cart.items.reduce((s, i) => s + i.quantity, 0)}
            </span>
          )}
        </button>
      </header>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[232px_1fr_376px] min-h-0 relative">
        {/* LEFT SIDEBAR */}
        <aside
          className={`${
            leftOpen ? "fixed inset-y-0 left-0 z-40 flex w-64" : "hidden"
          } lg:static lg:flex lg:w-full flex-col border-r border-surfaceBorder bg-surfaceLow shrink-0 min-h-0`}
        >
          <div className="p-4 border-b border-surfaceBorder flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-md bg-accent text-[#241912] flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h1 className="font-headline text-[16px] tracking-tight leading-none text-foreground">
                  Twiggy Genie
                </h1>
                <p className="text-[11px] font-mono text-mutedFg mt-0.5">
                  {engineInfo
                    ? engineInfo.mode === "llm"
                      ? `LLM (${engineInfo.provider})`
                      : "MCP v1.0 · 6 Cities"
                    : "MCP v1.0 · 6 Cities"}
                </p>
              </div>
            </div>
            <button onClick={() => setLeftOpen(false)} className="lg:hidden p-1 text-mutedFg">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 space-y-1.5">
            <button
              type="button"
              onClick={startNewConversation}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded bg-surface border border-surfaceBorder text-accentInk text-xs font-semibold hover:bg-surfaceHover transition-colors"
            >
              <span className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4" />
                Genie Chat
              </span>
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-3 space-y-3">
            {/* MCP Server Telemetry Card */}
            <div className="bg-surface border border-surfaceBorder rounded-md p-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-safe">
                  <span className="w-2 h-2 rounded-full bg-safe inline-block" />
                  MCP CONNECTED
                </span>
                <span className="font-mono text-[11px] text-mutedFg tabular-nums">
                  {(() => {
                    const lastTraces = [...messages].reverse().find((m) => m.traces?.length)?.traces;
                    return lastTraces
                      ? `${lastTraces.reduce((s, t) => s + (t.durationMs || 0), 0)} ms`
                      : "ready";
                  })()}
                </span>
              </div>
              <div className="font-mono text-[11px] text-foreground">Streamable HTTP /mcp</div>
              <div className="text-[11px] text-mutedFg">8 tools · 120 kitchens seeded</div>
            </div>

            {/* Preference Memory Card */}
            <div className="bg-surface border border-surfaceBorder rounded-md p-2.5 space-y-1">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold tracking-wider text-mutedFg uppercase">
                Preference Memory
              </span>
              <p className="text-[11px] text-foreground leading-relaxed">
                {profile?.defaultAddress?.city
                  ? `Active city: ${profile.defaultAddress.city} · Budget ₹${profile.defaultBudget}.`
                  : "Safe restaurants filtered automatically."}
              </p>
            </div>

            {/* Recent Conversations */}
            <div>
              <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-mutedFg mb-1.5">
                Recent Chats
              </h2>
              {conversations.length === 0 ? (
                <p className="px-1 text-xs text-mutedFg">No conversations yet</p>
              ) : (
                <div className="space-y-1">
                  {conversations.slice(0, 6).map((c) => (
                    <button
                      key={c.id}
                      onClick={async () => {
                        setActiveConvoId(c.id);
                        const data = await authedFetch(`/api/conversations/${c.id}`);
                        setMessages(
                          (data.messages || []).map((m: Record<string, unknown>) => ({
                            id: String(m.id),
                            role: m.role as "user" | "assistant",
                            content: String(m.content),
                            traces: (m.toolTracesJson as ToolTrace[]) || [],
                          }))
                        );
                        setLeftOpen(false);
                      }}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-sm text-xs text-left truncate transition-colors ${
                        activeConvoId === c.id
                          ? "bg-surface border border-surfaceBorder text-accent font-medium"
                          : "text-mutedFg hover:bg-surface hover:text-foreground"
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{c.title}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Order History */}
            <div>
              <div className="px-1 flex items-center justify-between mb-1.5">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-mutedFg">
                  Live Order
                </h2>
                {orders.some((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED") && (
                  <span
                    role="status"
                    aria-label="Active order"
                    className="w-2 h-2 rounded-full bg-safe"
                  />
                )}
              </div>
              {orders.length === 0 ? (
                <p className="px-1 text-xs text-mutedFg">No orders placed yet</p>
              ) : (
                <div className="space-y-2">
                  {orders.slice(0, 5).map((o) => (
                    <div
                      key={o.id}
                      className="rounded-md border border-surfaceBorder bg-surface p-2.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-foreground">{o.id}</span>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                            o.status === "DELIVERED"
                              ? "bg-safe-bg text-safe-fg"
                              : o.status === "CANCELLED"
                                ? "bg-danger-bg text-danger-fg"
                                : "bg-accent-muted text-accent"
                          }`}
                        >
                          {o.status}
                        </span>
                      </div>
                      <p className="text-mutedFg truncate tabular-nums">
                        {o.restaurant.name} · ₹{o.total}
                      </p>
                      {(o.status === "PLACED" || o.status === "ACCEPTED") && (
                        <button
                          onClick={() => handleCancelOrder(o.id)}
                          className="text-[11px] text-danger hover:underline"
                        >
                          Cancel Order
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* User Profile */}
          {profile && (
            <div className="p-3 border-t border-surfaceBorder bg-surfaceLow space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-full bg-surface border border-surfaceBorder flex items-center justify-center shrink-0">
                    <UserIcon className="w-3.5 h-3.5 text-mutedFg" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-semibold truncate">{profile.name}</p>
                      <span className="font-mono text-[11px] text-safe tabular-nums">
                        ₹{profile.defaultBudget}
                      </span>
                    </div>
                    <p className="text-[11px] text-mutedFg truncate">
                      {profile.defaultAddress?.city || "Bengaluru"}
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleLogout}
                  title="Switch Profile / Logout"
                  className="p-1.5 rounded-sm text-mutedFg hover:text-foreground hover:bg-surfaceHover"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1 pt-0.5">
                <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-safe-bg text-safe-fg">
                  {profile.diet}
                </span>
                {profile.allergens.map((a) => (
                  <span
                    key={a}
                    className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-danger-bg text-danger-fg"
                  >
                    no {a}
                  </span>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* MAIN CHAT */}
        <main className="flex-1 flex flex-col min-w-0 bg-background min-h-0">
          {/* Desktop Workbench Header */}
          <header className="hidden lg:flex h-14 px-6 border-b border-surfaceBorder bg-surface items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3">
              <h2 className="font-headline text-[19px] tracking-tight text-foreground">
                Genie Workbench
              </h2>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-safe-bg text-safe-fg font-mono text-[11px] font-medium">
                <span
                  role="status"
                  aria-label="MCP Connected"
                  className="inline-block w-2 h-2 rounded-full bg-safe"
                />
                MCP /mcp
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-safe-bg text-safe-fg text-[11px] font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                GUARDRAILS ACTIVE
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[12px] text-[var(--tertiary)] bg-surfaceLow border border-surfaceBorder px-2.5 py-1 rounded-sm">
                POST /mcp · Session Cookie + CSRF
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = !voiceAutoSpeak;
                  setVoiceAutoSpeak(next);
                  if (!next && typeof window !== "undefined" && "speechSynthesis" in window) {
                    window.speechSynthesis.cancel();
                  }
                }}
                title={voiceAutoSpeak ? "Voice Auto-Reply ON" : "Voice Auto-Reply OFF"}
                className={`p-1.5 rounded-sm border transition-colors ${
                  voiceAutoSpeak
                    ? "border-accent bg-accent-muted text-accent"
                    : "border-surfaceBorder bg-surfaceLow text-mutedFg hover:text-foreground"
                }`}
              >
                {voiceAutoSpeak ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                title="Toggle Light / Dark Theme"
                className="p-1.5 rounded-sm border border-surfaceBorder bg-surfaceLow text-mutedFg hover:text-foreground transition-colors"
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </header>

          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
            {messages.length === 0 ? (
              <div className="max-w-2xl mx-auto mt-10 space-y-8">
                <div className="space-y-3 text-center">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-surfaceBorder bg-surface text-xs text-mutedFg">
                    <ShieldCheck className="w-3.5 h-3.5 text-safe" />
                    Backend-Enforced Dietary, Allergen & Confirmation Guardrails
                  </div>
                  <h2 className="font-headline text-3xl font-bold tracking-tight">
                    What are you craving today?
                  </h2>
                  <p className="text-sm text-mutedFg max-w-lg mx-auto">
                    Ask Genie in natural language. Every search, safety check, cart update, and
                    confirmation runs through the authenticated{" "}
                    <code className="font-mono text-accent">/mcp</code> server.
                  </p>
                </div>

                {contextSuggestions && (
                  <div className="rounded-md border border-surfaceBorder bg-surface p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
                        <CloudSun className="w-4 h-4 text-accent" />
                        <span>
                          {contextSuggestions.mealTime.label} · {contextSuggestions.weather.tempC}°C{" "}
                          {contextSuggestions.weather.condition} ({contextSuggestions.city})
                        </span>
                      </div>
                      <span className="text-[11px] text-mutedFg">
                        {contextSuggestions.weather.cravingHint}
                      </span>
                    </div>
                    {contextSuggestions.picks.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {contextSuggestions.picks.slice(0, 2).map((pick) => (
                          <button
                            key={pick.id}
                            type="button"
                            onClick={() => handleAddDish(pick.id)}
                            className="flex items-center justify-between gap-2 p-2.5 rounded-sm border border-surfaceBorder bg-surfaceLow hover:bg-surfaceHover text-left text-xs transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold truncate text-foreground">{pick.name}</p>
                              <p className="text-[11px] text-mutedFg truncate">
                                {pick.restaurantName} · {pick.etaMinutes} min
                              </p>
                            </div>
                            <span className="font-mono font-semibold text-accent shrink-0">
                              + ₹{pick.price}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {contextSuggestions.suggestedPrompts.map((cp) => (
                        <button
                          key={cp}
                          type="button"
                          onClick={() => sendMessage(cp)}
                          className="text-[11px] px-2.5 py-1 rounded-full border border-surfaceBorder bg-surfaceLow hover:bg-surfaceHover text-foreground"
                        >
                          {cp}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-3">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      onClick={() => sendMessage(prompt)}
                      className="text-left p-4 rounded-md border border-surfaceBorder bg-surface hover:bg-surfaceLow transition-all text-xs leading-relaxed text-foreground"
                    >
                      “{prompt}”
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="max-w-3xl mx-auto space-y-6">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"} gap-2`}
                  >
                    {m.role === "assistant" && (m.traces?.length || activeTool) ? (
                      <div className="w-full">
                        <ToolTracePanel
                          traces={m.traces || []}
                          activeTool={isStreaming && m === messages[messages.length - 1] ? activeTool : null}
                        />
                      </div>
                    ) : null}

                    <div
                      className={`max-w-[85%] rounded-lg px-4 py-3 text-[15px] leading-relaxed ${
                        m.role === "user"
                          ? "bg-[var(--bubble-user)] text-[var(--bubble-user-fg)] border border-surfaceBorder"
                          : "bg-surface border border-surfaceBorder text-foreground space-y-1"
                      }`}
                    >
                      {m.content
                        ? renderFormattedText(m.content)
                        : isStreaming && m.role === "assistant"
                          ? "Thinking…"
                          : ""}
                      {m.role === "assistant" && m.content && (
                        <div className="pt-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => speakText(m.content)}
                            title="Speak reply aloud"
                            className="inline-flex items-center gap-1 text-[11px] text-mutedFg hover:text-accent"
                          >
                            <Volume2 className="w-3 h-3" /> Speak
                          </button>
                        </div>
                      )}
                    </div>

                    {m.role === "assistant" && m.cards && m.cards.length > 0 && (
                      <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-4 mt-1">
                        {m.cards.map((card) => {
                          const qty = cart.items.find((ci) => ci.dishId === card.id)?.quantity ?? 0;
                          return (
                            <DishCard
                              key={card.id}
                              dish={card}
                              inCartQty={qty}
                              onAdd={handleAddDish}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>
            )}
          </div>

          {/* Chat Input */}
          <div className="border-t border-surfaceBorder bg-surface p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="max-w-3xl mx-auto flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Genie to find dishes in English or Hinglish, or tap mic..."
                className="flex-1 rounded-sm bg-surfaceLow border border-surfaceBorder px-4 py-3 text-sm text-foreground focus:outline-none focus:border-accent"
              />
              <button
                type="button"
                onClick={toggleVoiceInput}
                title={isListening ? "Stop listening" : "Speak order (English / Hinglish)"}
                className={`p-3 rounded-sm border transition-colors ${
                  isListening
                    ? "border-accent bg-accent text-white animate-pulse"
                    : "border-surfaceBorder bg-surfaceLow text-mutedFg hover:text-foreground"
                }`}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button
                type="submit"
                disabled={isStreaming || !input.trim()}
                className="p-3 rounded-sm bg-accent hover:bg-accent-hover disabled:opacity-40 text-[#241912] transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </main>

        {/* RIGHT SIDEBAR: LIVE CART */}
        <aside
          className={`${
            rightOpen ? "fixed inset-y-0 right-0 z-40 flex w-80" : "hidden"
          } lg:static lg:flex lg:w-full flex-col border-l border-surfaceBorder bg-surfaceLow shrink-0 min-h-0`}
        >
          <div className="p-4 h-14 border-b border-surfaceBorder bg-surface flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-accent" />
              <h2 className="font-headline text-sm font-bold">Live Cart</h2>
            </div>
            <button onClick={() => setRightOpen(false)} className="xl:hidden p-1 text-mutedFg">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {statusMessage && (
              <div className="rounded-md border border-surfaceBorder bg-surface px-3 py-2 text-xs text-foreground">
                {statusMessage}
              </div>
            )}

            {/* Shared Group Order Card */}
            <div className="rounded-md border border-surfaceBorder bg-surface p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Users className="w-3.5 h-3.5 text-accent" />
                  Group Order
                </span>
                {!activeGroup ? (
                  <button
                    type="button"
                    onClick={handleStartGroupOrder}
                    className="text-[11px] font-semibold px-2.5 py-1 rounded-sm bg-accent-muted text-accent hover:bg-accent hover:text-white transition-colors"
                  >
                    + Share Link
                  </button>
                ) : (
                  <span className="font-mono text-[11px] text-safe font-semibold">
                    {activeGroup.code}
                  </span>
                )}
              </div>

              {activeGroup && (
                <div className="space-y-2 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <code className="flex-1 font-mono bg-surfaceLow border border-surfaceBorder px-2 py-1 rounded-sm truncate">
                      {typeof window !== "undefined"
                        ? `${window.location.origin}/group/${activeGroup.code}`
                        : `/group/${activeGroup.code}`}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        const url = `${window.location.origin}/group/${activeGroup.code}`;
                        navigator.clipboard?.writeText(url);
                        setCopiedGroupLink(true);
                        setTimeout(() => setCopiedGroupLink(false), 1800);
                      }}
                      title="Copy invite link"
                      className="p-1.5 rounded-sm border border-surfaceBorder bg-surfaceLow hover:bg-surfaceHover"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <a
                      href={`/group/${activeGroup.code}`}
                      target="_blank"
                      rel="noreferrer"
                      title="Open friend invite page"
                      className="p-1.5 rounded-sm border border-surfaceBorder bg-surfaceLow hover:bg-surfaceHover"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  {copiedGroupLink && (
                    <span className="text-safe font-medium block">Link copied!</span>
                  )}
                  <div className="flex items-center justify-between text-mutedFg">
                    <span>
                      {activeGroup.participants.length} friend(s) · {activeGroup.items.length} item(s) · ₹
                      {activeGroup.subtotal}
                    </span>
                    <button
                      type="button"
                      disabled={activeGroup.items.length === 0}
                      onClick={handleSyncGroupOrder}
                      className="inline-flex items-center gap-1 font-semibold px-2 py-1 rounded-sm bg-safe-bg text-safe-fg disabled:opacity-40"
                    >
                      <RefreshCw className="w-3 h-3" /> Sync to Cart
                    </button>
                  </div>
                </div>
              )}
            </div>

            {cart.items.length === 0 ? (
              <div className="text-center py-12 space-y-2 text-mutedFg">
                <ShoppingBag className="w-8 h-8 mx-auto opacity-40" />
                <p className="text-xs">Your cart is empty.</p>
                <p className="text-[11px]">Ask Genie to recommend and add dishes.</p>
              </div>
            ) : (
              <>
                {cart.restaurant && (
                  <div className="rounded-md border border-surfaceBorder bg-surface p-3">
                    <p className="font-headline text-xs font-semibold text-foreground">
                      {cart.restaurant.name}
                    </p>
                    <p className="text-[11px] text-mutedFg flex items-center gap-1 mt-0.5 tabular-nums">
                      <Clock className="w-3 h-3 text-safe" /> ETA {cart.etaMinutes} mins ·{" "}
                      {cart.restaurant.city}
                    </p>
                  </div>
                )}

                <div className="space-y-2.5">
                  {cart.items.map((item) => (
                    <div
                      key={item.dishId}
                      className="rounded-md border border-surfaceBorder bg-surface p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-foreground">{item.name}</span>
                        <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
                          ₹{item.lineTotal}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono text-mutedFg tabular-nums">
                          ₹{item.unitPrice} each
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleUpdateQty(item.dishId, item.quantity - 1)}
                            className="w-6 h-6 rounded-sm border border-surfaceBorder flex items-center justify-center hover:bg-surfaceHover"
                          >
                            {item.quantity === 1 ? (
                              <Trash2 className="w-3 h-3 text-danger" />
                            ) : (
                              <Minus className="w-3 h-3" />
                            )}
                          </button>
                          <span className="text-xs font-mono font-semibold w-5 text-center tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => handleUpdateQty(item.dishId, item.quantity + 1)}
                            className="w-6 h-6 rounded-sm border border-surfaceBorder flex items-center justify-center hover:bg-surfaceHover"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Pricing Breakdown */}
                <div className="rounded-md border border-surfaceBorder bg-surface p-3 space-y-1.5 text-xs tabular-nums">
                  <div className="flex justify-between text-mutedFg">
                    <span>Subtotal</span>
                    <span className="font-mono">₹{cart.subtotal}</span>
                  </div>
                  <div className="flex justify-between text-mutedFg">
                    <span>GST (5%)</span>
                    <span className="font-mono">₹{cart.tax}</span>
                  </div>
                  <div className="flex justify-between text-mutedFg">
                    <span>Delivery Fee</span>
                    <span className="font-mono">₹{cart.deliveryFee}</span>
                  </div>
                  <div className="flex justify-between font-bold text-sm text-foreground pt-1.5 border-t border-surfaceBorder">
                    <span>Total</span>
                    <span className="font-mono">₹{cart.total}</span>
                  </div>
                </div>

                {/* Preview / Confirm Flow */}
                {!preview ? (
                  <button
                    onClick={handlePreviewOrder}
                    className="w-full py-2.5 rounded-sm bg-surface hover:bg-surfaceHover border border-surfaceBorder text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Receipt className="w-4 h-4 text-accent" /> Preview Order
                  </button>
                ) : (
                  <div className="rounded-md border border-safe/40 bg-safe-bg/20 p-3 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-safe">
                        <CheckCircle2 className="w-4 h-4" /> Order Preview Ready
                      </div>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          preview.approvalStatus === "APPROVED"
                            ? "bg-safe-bg text-safe-fg"
                            : "bg-warning-bg text-warning-fg border border-warning/30"
                        }`}
                      >
                        {preview.approvalStatus === "APPROVED" ? "APPROVED" : "PENDING APPROVAL"}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-mutedFg break-all">
                      ID: {preview.confirmationId.slice(0, 18)}…
                    </p>

                    {preview.requiresHighValueAck && (
                      <label className="flex items-start gap-2 text-[11px] text-warning-fg bg-warning-bg border border-warning/30 rounded-sm p-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={highValueAckChecked}
                          onChange={(e) => setHighValueAckChecked(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>
                          <AlertTriangle className="w-3.5 h-3.5 inline mr-1" />
                          Order exceeds ₹2,000. I explicitly confirm placing this ₹{preview.total}{" "}
                          order.
                        </span>
                      </label>
                    )}

                    {preview.approvalStatus !== "APPROVED" ? (
                      <button
                        onClick={handleApproveOrder}
                        disabled={preview.requiresHighValueAck && !highValueAckChecked}
                        className="w-full py-2.5 rounded-sm bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold transition-colors"
                      >
                        Approve Order (₹{preview.total})
                      </button>
                    ) : (
                      <button
                        onClick={handlePlaceOrder}
                        disabled={preview.requiresHighValueAck && !highValueAckChecked}
                        className="w-full py-2.5 rounded-sm bg-accent hover:bg-accent-hover disabled:opacity-40 text-[#241912] text-xs font-semibold transition-colors"
                      >
                        Confirm & Place Order (₹{preview.total})
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
