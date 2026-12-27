import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Wrench, XCircle } from 'lucide-react';
import type { ToolTrace } from '../types';

export const ToolTraceCard: React.FC<{ traces: ToolTrace[] }> = ({ traces }) => {
  const [open, setOpen] = useState(false);
  if (!traces || traces.length === 0) return null;

  return (
    <div className="mb-2 rounded-xl border border-stone-200 bg-stone-50/80 overflow-hidden text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-1.5 text-stone-600 hover:bg-stone-100 transition"
      >
        <span className="flex items-center gap-1.5 font-medium">
          <Wrench className="w-3.5 h-3.5 text-brand-500" />
          {traces.length} MCP tool call{traces.length > 1 ? 's' : ''}
        </span>
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>
      {open && (
        <div className="divide-y divide-stone-200 border-t border-stone-200">
          {traces.map((t) => (
            <div key={t.id} className="px-3 py-2 flex items-start gap-2 bg-white">
              {t.success ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <code className="font-semibold text-stone-800">{t.tool}</code>
                  <span className="text-[10px] text-stone-400">{t.durationMs}ms</span>
                </div>
                <p className="text-stone-500 truncate">{t.inputSummary}</p>
                <p className="text-stone-700 mt-0.5">{t.resultSummary}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

