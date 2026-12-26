"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, CheckCircle2, AlertTriangle, Loader2, Terminal } from "lucide-react";
import type { ToolTrace } from "@/lib/genie-agent";

export function ToolTracePanel({
  traces,
  activeTool,
}: {
  traces: ToolTrace[];
  activeTool?: { tool: string } | null;
}) {
  const [expanded, setExpanded] = useState(false);

  if (traces.length === 0 && !activeTool) return null;

  return (
    <div className="my-2 rounded-xl border border-zinc-800/90 bg-zinc-950/70 text-xs overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-3 py-2 flex items-center justify-between text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50 transition-colors"
      >
        <span className="inline-flex items-center gap-2 font-medium">
          <Terminal className="w-3.5 h-3.5 text-accent" />
          MCP Tool Trace ({traces.length} calls{activeTool ? `, running ${activeTool.tool}…` : ""})
        </span>
        {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>

      {expanded && (
        <div className="border-t border-zinc-800/80 divide-y divide-zinc-800/60 max-h-64 overflow-y-auto">
          {traces.map((t) => (
            <div key={t.id} className="px-3 py-2 space-y-1">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-zinc-200">
                  {t.isError ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  {t.tool}
                </span>
                <span className="text-[10px] text-zinc-500">{t.durationMs}ms</span>
              </div>
              <pre className="text-[10px] text-zinc-400 font-mono overflow-x-auto whitespace-pre-wrap break-all">
                args: {JSON.stringify(t.args)}
              </pre>
            </div>
          ))}
          {activeTool && (
            <div className="px-3 py-2 flex items-center gap-2 text-zinc-400 font-mono text-[11px]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
              Running {activeTool.tool}…
            </div>
          )}
        </div>
      )}
    </div>
  );
}
