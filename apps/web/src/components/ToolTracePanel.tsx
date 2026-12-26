"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, CheckCircle2, AlertTriangle, Loader2, Terminal, ShieldAlert } from "lucide-react";
import type { ToolTrace } from "@/lib/genie-agent";

function hasSanitizedInjection(result: unknown): boolean {
  if (!result || typeof result !== "object") return false;
  const r = result as Record<string, unknown>;
  if (r.restaurant && typeof r.restaurant === "object") {
    if ((r.restaurant as Record<string, unknown>).untrustedDataSanitized === true) return true;
  }
  if (Array.isArray(r.restaurants)) {
    return r.restaurants.some((item) => (item as Record<string, unknown>)?.untrustedDataSanitized === true);
  }
  return false;
}

export function ToolTracePanel({
  traces,
  activeTool,
}: {
  traces: ToolTrace[];
  activeTool?: { tool: string } | null;
}) {
  const [expanded, setExpanded] = useState(false);

  if (traces.length === 0 && !activeTool) return null;

  const hasError = traces.some((t) => t.isError);
  const sanitizedCount = traces.filter((t) => hasSanitizedInjection(t.result)).length;

  return (
    <div className="my-2.5 rounded-md border border-surfaceBorder bg-surface text-xs overflow-hidden shadow-sm">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-3 py-2 bg-surfaceLow/80 flex items-center justify-between gap-2 text-mutedFg hover:text-foreground transition-colors"
      >
        <span className="inline-flex items-center gap-2 font-medium min-w-0">
          <Terminal className="w-3.5 h-3.5 text-safe shrink-0" />
          <span className="truncate font-mono text-[11px] text-foreground">
            MCP Tool Trace ({traces.length} calls{activeTool ? `, running ${activeTool.tool}…` : ""})
          </span>
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {sanitizedCount > 0 && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
              <ShieldAlert className="w-3 h-3" /> INJECTION REDACTED
            </span>
          )}
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide ${
              hasError
                ? "bg-danger-bg text-danger-fg"
                : "bg-safe-bg text-safe-fg"
            }`}
          >
            {hasError ? "GUARDRAIL BLOCKED" : "GUARDRAIL PASS"}
          </span>
          {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-surfaceBorder divide-y divide-surfaceBorder/70 max-h-72 overflow-y-auto">
          {traces.map((t) => {
            const sanitized = hasSanitizedInjection(t.result);
            return (
              <div key={t.id} className="px-3 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[12px] font-medium text-foreground">
                    {t.isError ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-danger shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-safe shrink-0" />
                    )}
                    {t.tool}
                  </span>
                  <span className="text-[11px] font-mono text-mutedFg tabular-nums">
                    {t.durationMs} ms
                  </span>
                </div>
                <pre className="text-[11px] text-mutedFg font-mono bg-surfaceLow/60 rounded px-2 py-1 overflow-x-auto whitespace-pre-wrap break-all">
                  {JSON.stringify(t.args)}
                </pre>
                {sanitized && (
                  <p className="text-[11px] text-amber-400">
                    Untrusted restaurant/dish metadata sanitized before reaching agent context.
                  </p>
                )}
              </div>
            );
          })}
          {activeTool && (
            <div className="px-3 py-2 flex items-center gap-2 text-mutedFg font-mono text-[11px]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
              Running {activeTool.tool}…
            </div>
          )}
        </div>
      )}
    </div>
  );
}
