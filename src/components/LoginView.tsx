"use client";

import React, { useState } from "react";
import { Languages, Lock, ShieldCheck, User } from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";

export function LoginView() {
  const {
    login,
    t,
    language,
    toggleLanguage,
    sessionExpiredNotice,
    demoMode,
    demoAccounts,
  } = useAppSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const showDemoPanel = demoMode && demoAccounts.length > 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const res = await login(username, password);
    setSubmitting(false);

    if (!res.ok) {
      if (res.error === "ACCOUNT_INACTIVE") {
        setError(t.auth.accountInactive);
      } else {
        setError(t.auth.invalidCredentials);
      }
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 md:px-8 md:py-12">
      <div className={showDemoPanel ? "mx-auto max-w-5xl" : "mx-auto max-w-md"}>
        <div className="mb-8 flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-teal-700 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold tracking-tight text-slate-900">
                {t.appTitle}
              </h1>
              <p className="truncate text-xs text-slate-600">{t.appSubtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleLanguage}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            <Languages className="h-4 w-4 text-teal-700" />
            <span>{t.header.languageToggle}</span>
          </button>
        </div>

        {sessionExpiredNotice && (
          <div className="mb-6 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
            {t.auth.sessionExpired}
          </div>
        )}

        <div
          className={
            showDemoPanel
              ? "grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12"
              : "w-full"
          }
        >
          {/* Sign-In Form */}
          <div
            className={
              showDemoPanel
                ? "rounded-lg border border-slate-200 bg-white p-6 md:p-8 lg:col-span-5"
                : "rounded-lg border border-slate-200 bg-white p-6 md:p-8 shadow-sm"
            }
          >
            <h2 className="text-xl font-semibold text-slate-900">{t.auth.heading}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{t.auth.subheading}</p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login-username" className="block text-xs font-medium text-slate-700">
                  {t.auth.username}
                </label>
                <div className="relative mt-1.5">
                  <User className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-username"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={showDemoPanel ? "owner" : ""}
                    className="w-full rounded-md border border-slate-300 bg-white py-2.5 ps-9 pe-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">
                  {t.auth.password}
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-md border border-slate-300 bg-white py-2.5 ps-9 pe-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/15"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50"
              >
                {submitting ? t.auth.signingIn : t.auth.signIn}
              </button>
            </form>
          </div>

          {/* Seeded Role Accounts Table (Non-production demo mode only) */}
          {showDemoPanel && (
            <div className="rounded-lg border border-slate-200 bg-white p-6 md:p-8 lg:col-span-7">
              <h3 className="text-lg font-semibold text-slate-900">{t.auth.demoAccountsTitle}</h3>
              <p className="mt-1 text-sm text-slate-600">{t.auth.demoAccountsHint}</p>

              <div className="mt-5 overflow-x-auto">
                <table className="w-full border-collapse text-start text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 pe-3 text-start">{t.auth.roleCol}</th>
                      <th className="py-2.5 px-3 text-start">{t.auth.usernameCol}</th>
                      <th className="py-2.5 px-3 text-start">{t.auth.passwordCol}</th>
                      <th className="py-2.5 ps-3 text-end">{t.auth.actionCol}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {demoAccounts.map((acc) => (
                      <tr key={acc.username} className="hover:bg-slate-50">
                        <td className="py-3 pe-3 align-top">
                          <div className="font-semibold text-slate-900">{t.roles[acc.role]}</div>
                          <div className="mt-0.5 text-xs text-slate-600">
                            {language === "ur" ? acc.noteUr : acc.noteEn}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top font-mono text-sm text-slate-800">
                          {acc.username}
                        </td>
                        <td className="py-3 px-3 align-top font-mono text-sm text-slate-700">
                          {acc.password}
                        </td>
                        <td className="py-3 ps-3 text-end align-top">
                          <button
                            type="button"
                            onClick={() => {
                              setUsername(acc.username);
                              setPassword(acc.password);
                              setError(null);
                            }}
                            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
                          >
                            {t.auth.fillCredentials}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
