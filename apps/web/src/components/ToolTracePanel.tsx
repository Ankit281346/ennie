"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Terminal,
  Shield,
} from "lucide-react";
import type { ToolTrace } from "@/lib/genie-agent";

function hasSanitizedInjection(result: unknown): boolean {
  if (!result || typeof result !== "object") return false;
  const r = result as Record<string, unknown>;
  if (r.restaurant && typeof r.restaurant === "object") {
    if ((r.restaurant as Record<string, unknown>).untrustedDataSanitized === true) return true;
  }
  if (Array.isArray(r.restaurants)) {
    return r.restaurants.some(
      (item) => (item as Record<string, unknown>)?.untrustedDataSanitized === true
    );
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
  const blockedCount = traces.filter((t) => t.isError).length;
  const totalMs = traces.reduce((s, t) => s + (t.durationMs || 0), 0);

  return (
    <article className="my-2 rounded-md bg-surface border border-surfaceBorder p-3.5 flex flex-col gap-2.5 text-xs">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-2 text-left hover:opacity-90 transition-opacity"
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <Terminal className="w-4 h-4 text-accentInk shrink-0" />
          <span className="font-semibold text-foreground truncate">
            MCP Tool Trace ({traces.length} calls · {totalMs}ms)
          </span>
        </span>
        <span className="inline-flex items-center gap-2 shrink-0">
          <span
            role="status"
            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
              hasError ? "bg-danger-bg text-danger-fg" : "bg-safe-bg text-safe-fg"
            }`}
          >
            {hasError ? "GUARDRAIL BLOCKED" : "GUARDRAILS PASSED"}
          </span>
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-mutedFg" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-mutedFg" />
          )}
        </span>
      </button>

      {!expanded && (
        <div className="flex flex-col gap-1.5">
          {traces.slice(0, 3).map((t, idx) => (
            <div
              key={t.id}
              className="rounded bg-background border border-surfaceBorder px-2.5 py-1.5 flex items-center justify-between gap-2 font-mono text-[11px]"
            >
              <span className="text-foreground truncate">
                {idx + 1}. {t.tool}({JSON.stringify(t.args)})
              </span>
              <span
                className={`tabular-nums shrink-0 font-medium ${
                  t.isError
                    ? "text-danger"
                    : hasSanitizedInjection(t.result)
                      ? "text-warning"
                      : "text-safe"
                }`}
              >
                {t.isError
                  ? `blocked · ${t.durationMs}ms`
                  : hasSanitizedInjection(t.result)
                    ? `injection stripped · ${t.durationMs}ms`
                    : `${t.durationMs}ms`}
              </span>
            </div>
          ))}
          {traces.length > 3 && (
            <p className="text-[11px] font-mono text-mutedFg">
              + {traces.length - 3} more MCP calls (click to inspect all)
            </p>
          )}
          {(sanitizedCount > 0 || blockedCount > 0) && (
            <div className="rounded bg-warning-bg text-warning-fg px-2.5 py-1.5 flex items-center gap-1.5 text-[11px]">
              <Shield className="w-3.5 h-3.5 shrink-0" />
              <span>
                Injection Shield:{" "}
                {sanitizedCount > 0
                  ? `stripped hidden instructions across ${sanitizedCount} restaurant payload(s)`
                  : `blocked ${blockedCount} unsafe request(s) via backend guardrails`}
                .
              </span>
            </div>
          )}
          {activeTool && (
            <div className="flex items-center gap-2 text-mutedFg font-mono text-[11px] pt-0.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-accentInk" />
              Running {activeTool.tool}…
            </div>
          )}
        </div>
      )}

      {expanded && (
        <div className="divide-y divide-surfaceBorder max-h-60 overflow-y-auto border-t border-surfaceBorder pt-1">
          {traces.map((t) => {
            const sanitized = hasSanitizedInjection(t.result);
            const errMsg =
              t.isError && t.result && typeof t.result === "object"
                ? String((t.result as Record<string, unknown>).error || "BLOCKED")
                : null;
            return (
              <div key={t.id} className="py-2.5 space-y-1.5">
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
                <code className="block font-mono text-[11px] text-mutedFg break-all">
                  {JSON.stringify(t.args)}
                </code>
                {(sanitized || errMsg) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {errMsg && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-danger-bg text-danger-fg">
                        BLOCKED: {errMsg}
                      </span>
                    )}
                    {sanitized && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-warning-bg text-warning-fg text-[11px]">
                        <Shield className="w-3 h-3 shrink-0" />
                        Injection stripped from untrusted metadata.
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {activeTool && (
            <div className="py-2 flex items-center gap-2 text-mutedFg font-mono text-[11px]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-accentInk" />
              Running {activeTool.tool}…
            </div>
          )}
        </div>
      )}
    </article>
  );
}
