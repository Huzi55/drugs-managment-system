"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Lock, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import type { AuditLogRecord } from "@/db/schema";

export function AuditLogView() {
  const { can, apiFetch, t } = useAppSession();
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [actionFilter, setActionFilter] = useState("all");

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (roleFilter !== "all") params.set("role", roleFilter);
      if (actionFilter !== "all") params.set("action", actionFilter);
      if (search.trim()) params.set("search", search.trim());

      const res = await apiFetch(`/api/audit-logs?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, roleFilter, actionFilter, search]);

  useEffect(() => {
    if (can("system.admin")) {
      void fetchLogs();
    } else {
      setLoading(false);
    }
  }, [can, fetchLogs]);

  const distinctActions = useMemo(() => {
    const set = new Set<string>();
    for (const row of logs) {
      set.add(row.action);
    }
    return Array.from(set).sort();
  }, [logs]);

  if (!can("system.admin")) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <Lock className="mx-auto h-8 w-8 text-red-600" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">{t.users.accessDeniedTitle}</h2>
        <p className="mt-1 text-sm text-slate-600">{t.users.accessDeniedDesc}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t.audit.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{t.audit.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => void fetchLogs()}
          className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>{t.audit.refresh}</span>
        </button>
      </div>

      <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-700">
        <ShieldCheck className="h-4 w-4 shrink-0 text-teal-700" />
        <span>{t.audit.immutableNotice}</span>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 pb-4 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.audit.searchPlaceholder}
              className="w-full rounded-md border border-slate-300 bg-white py-2 ps-9 pe-3 text-sm focus:border-teal-700 focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            >
              <option value="all">{t.audit.allRoles}</option>
              <option value="owner">{t.roles.owner}</option>
              <option value="pharmacist">{t.roles.pharmacist}</option>
              <option value="cashier">{t.roles.cashier}</option>
              <option value="admin">{t.roles.admin}</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
            >
              <option value="all">{t.audit.allActions}</option>
              {distinctActions.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-start text-xs">
            <thead>
              <tr className="border-b border-slate-200 font-semibold text-slate-500">
                <th className="py-2.5 pe-3 text-start">{t.audit.timestamp}</th>
                <th className="py-2.5 px-3 text-start">{t.audit.actor}</th>
                <th className="py-2.5 px-3 text-start">{t.audit.action}</th>
                <th className="py-2.5 px-3 text-start">{t.audit.entity}</th>
                <th className="py-2.5 px-3 text-start">{t.audit.changeDiff}</th>
                <th className="py-2.5 px-3 text-start">{t.audit.overrideBy}</th>
                <th className="py-2.5 ps-3 text-start">{t.audit.reason}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Loading...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    {t.audit.noEntries}
                  </td>
                </tr>
              ) : (
                logs.map((entry) => (
                  <tr key={entry.id} className="align-top hover:bg-slate-50">
                    <td className="py-3 pe-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {new Date(entry.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="font-semibold text-slate-900">{entry.username}</span>
                      <span className="mx-1 text-slate-400">·</span>
                      <span className="text-slate-600">{t.roles[entry.role]}</span>
                    </td>
                    <td className="py-3 px-3 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {entry.action}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {entry.entityType} · {entry.entityId}
                    </td>
                    <td className="py-3 px-3 max-w-xs font-mono text-xs text-slate-700 break-all">
                      {entry.oldValue || entry.newValue ? (
                        <div>
                          {entry.oldValue && (
                            <div className="text-slate-500">old: {entry.oldValue}</div>
                          )}
                          {entry.newValue && (
                            <div className="text-slate-900">new: {entry.newValue}</div>
                          )}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-slate-700">
                      {entry.overrideByName ? (
                        <span className="font-semibold text-amber-800">{entry.overrideByName}</span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-3 ps-3 text-slate-700">{entry.reason || "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
