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
  Ban,
  Leaf,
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
  const keyTrace =
    traces.find((t) => t.isError) ||
    traces.find((t) => hasSanitizedInjection(t.result)) ||
    traces[0];
  const toolChain =
    traces.length > 0
      ? traces
          .map((t) => t.tool)
          .slice(0, 3)
          .join(" → ") + (traces.length > 3 ? ` → +${traces.length - 3}` : "")
      : activeTool?.tool || "";

  return (
    <div className="my-2 rounded-md border border-[var(--inverse-surface)] bg-[var(--inverse-surface)] text-[var(--inverse-on-surface)] text-xs overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-3 py-2 border-b border-white/15 flex items-center justify-between gap-2 text-left hover:bg-white/5 transition-colors"
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <Terminal className="w-4 h-4 text-[#8BD79B] shrink-0" />
          <span className="font-mono text-[13px] font-medium truncate">
            MCP Tool Trace · {toolChain}
          </span>
          <span className="font-mono text-[12px] opacity-70 tabular-nums shrink-0">
            {totalMs} ms
          </span>
        </span>
        <span className="inline-flex items-center gap-2 shrink-0">
          <span
            role="status"
            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
              hasError ? "bg-danger-bg text-danger-fg" : "bg-safe-bg text-safe-fg"
            }`}
          >
            {hasError ? "GUARDRAIL BLOCKED" : "3 GUARDRAILS ENFORCED"}
          </span>
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 opacity-75" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 opacity-75" />
          )}
        </span>
      </button>

      {!expanded && (
        <div className="p-3 flex flex-col gap-2">
          {keyTrace && (
            <code className="block font-mono text-[12px] opacity-85 truncate">
              {JSON.stringify(keyTrace.args)}
            </code>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-white/15">
            <div className="flex items-center gap-1.5">
              <Leaf className="w-3.5 h-3.5 text-[#8BD79B] shrink-0" />
              <span className="font-mono text-[12px] opacity-90 truncate">
                Diet & allergen check
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Ban className="w-3.5 h-3.5 text-[#FFB4AB] shrink-0" />
              <span className="font-mono text-[12px] opacity-90 truncate">
                {blockedCount > 0 ? `Blocked: ${blockedCount} unsafe` : "0 violations"}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-[#A0CAFF] shrink-0" />
              <span className="font-mono text-[12px] opacity-90 truncate">
                {sanitizedCount > 0
                  ? `${sanitizedCount} injection stripped`
                  : `${traces.length} calls verified`}
              </span>
            </div>
          </div>
          {activeTool && (
            <div className="flex items-center gap-2 opacity-80 font-mono text-[12px]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8BD79B]" />
              Running {activeTool.tool}…
            </div>
          )}
        </div>
      )}

      {expanded && (
        <div className="divide-y divide-white/15 max-h-60 overflow-y-auto">
          {traces.map((t) => {
            const sanitized = hasSanitizedInjection(t.result);
            const errMsg =
              t.isError && t.result && typeof t.result === "object"
                ? String((t.result as Record<string, unknown>).error || "BLOCKED")
                : null;
            return (
              <div key={t.id} className="p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[12px] font-medium">
                    {t.isError ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-[#FFB4AB] shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#8BD79B] shrink-0" />
                    )}
                    {t.tool}
                  </span>
                  <span className="text-[11px] font-mono opacity-70 tabular-nums">
                    {t.durationMs} ms
                  </span>
                </div>
                <code className="block font-mono text-[12px] opacity-80 break-all">
                  {JSON.stringify(t.args)}
                </code>
                {(sanitized || errMsg) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-white/15">
                    {errMsg && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-danger-bg text-danger-fg">
                        BLOCKED: {errMsg}
                      </span>
                    )}
                    {sanitized && (
                      <span className="inline-flex items-center gap-1 text-[12px] text-[#A0CAFF]">
                        <Shield className="w-3.5 h-3.5 shrink-0" />
                        Injection stripped from untrusted metadata.
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {activeTool && (
            <div className="px-3 py-2 flex items-center gap-2 opacity-80 font-mono text-[12px]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8BD79B]" />
              Running {activeTool.tool}…
            </div>
          )}
        </div>
      )}
    </div>
  );
}
