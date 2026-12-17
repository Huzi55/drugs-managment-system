"use client";

import React from "react";
import { Database, Layers } from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";

interface UpcomingModuleViewProps {
  moduleName: string;
  tables: string[];
}

export function UpcomingModuleView({ moduleName, tables }: UpcomingModuleViewProps) {
  const { t } = useAppSession();

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-8">
      <div className="flex items-start gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-teal-700">
          <Layers className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-900">{moduleName}</h1>
          <p className="mt-1 text-sm font-medium text-teal-800">{t.upcoming.title}</p>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            {t.upcoming.description}
          </p>

          <div className="mt-5 border-t border-slate-200 pt-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Database className="h-3.5 w-3.5 text-teal-700" />
              <span>{t.upcoming.schemaReady}</span>
            </div>
            <div className="mt-2 font-mono text-xs text-slate-600">{tables.join(" · ")}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
