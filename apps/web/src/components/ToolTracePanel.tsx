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
  const totalMs = traces.reduce((s, t) => s + (t.durationMs || 0), 0);
  const keyTrace =
    traces.find((t) => t.isError) ||
    traces.find((t) => hasSanitizedInjection(t.result)) ||
    traces[traces.length - 1];

  return (
    <div className="my-2 rounded-sm border border-surfaceBorder bg-surface text-xs overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-3 py-2 bg-surfaceLow border-b border-surfaceBorder flex items-center justify-between gap-2 text-left hover:bg-surfaceHover/60 transition-colors"
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <Terminal className="w-4 h-4 text-safe shrink-0" />
          <span className="font-mono text-[13px] font-medium text-foreground truncate">
            MCP Tool Trace ({traces.length} calls)
          </span>
          <span className="font-mono text-[11px] text-mutedFg tabular-nums shrink-0">
            {totalMs} ms
          </span>
        </span>
        <span className="inline-flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
              hasError ? "bg-danger-bg text-danger-fg" : "bg-safe-bg text-safe-fg"
            }`}
          >
            {hasError ? "GUARDRAIL BLOCKED" : "GUARDRAIL PASS"}
          </span>
          {expanded ? <ChevronDown className="w-3.5 h-3.5 text-mutedFg" /> : <ChevronRight className="w-3.5 h-3.5 text-mutedFg" />}
        </span>
      </button>

      {!expanded && keyTrace && (
        <div className="p-2.5 bg-surface flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-mono text-foreground truncate">
              {traces.map((t) => t.tool).slice(0, 4).join(" → ")}
              {traces.length > 4 ? ` → +${traces.length - 4} more` : ""}
            </span>
            {sanitizedCount > 0 && (
              <span className="inline-flex items-center gap-1 text-amber-600 font-medium shrink-0">
                <ShieldAlert className="w-3.5 h-3.5" />
                Sanitized {sanitizedCount} untrusted injection(s)
              </span>
            )}
          </div>
        </div>
      )}

      {expanded && (
        <div className="divide-y divide-surfaceBorder max-h-56 overflow-y-auto">
          {traces.map((t) => {
            const sanitized = hasSanitizedInjection(t.result);
            const errMsg =
              t.isError && t.result && typeof t.result === "object"
                ? String((t.result as Record<string, unknown>).error || "BLOCKED")
                : null;
            return (
              <div key={t.id} className="p-3 space-y-2 bg-surface">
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
                <code className="block font-mono text-[12px] text-mutedFg break-all">
                  {JSON.stringify(t.args)}
                </code>
                {(sanitized || errMsg) && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-surfaceBorder">
                    {errMsg && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-danger-bg text-danger-fg">
                        BLOCKED: {errMsg}
                      </span>
                    )}
                    {sanitized && (
                      <span className="inline-flex items-center gap-1 text-[12px] text-mutedFg">
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                        Ignored injected instruction in untrusted restaurant/dish metadata.
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {sanitizedCount > 0 && traces.every((t) => !hasSanitizedInjection(t.result)) && null}

          {activeTool && (
            <div className="px-3 py-2 flex items-center gap-2 text-mutedFg font-mono text-[12px]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
              Running {activeTool.tool}…
            </div>
          )}
        </div>
      )}
    </div>
  );
}
