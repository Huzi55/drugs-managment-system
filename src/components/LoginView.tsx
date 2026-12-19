"use client";

import React, { useState } from "react";
import { Eye, EyeOff, Languages, Lock, Moon, ShieldCheck, Sun, User } from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";

export function LoginView() {
  const {
    login,
    t,
    language,
    theme,
    toggleLanguage,
    toggleTheme,
    sessionExpiredNotice,
    demoMode,
    demoAccounts,
  } = useAppSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Clean top control strip */}
      <div className="mx-auto flex w-full max-w-6xl items-center justify-end gap-2 px-4 pt-5 md:px-8">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === "dark" ? t.header.lightMode : t.header.darkMode}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4 text-slate-600" />
          )}
          <span>{theme === "dark" ? t.header.lightMode : t.header.darkMode}</span>
        </button>

        <button
          type="button"
          onClick={toggleLanguage}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <Languages className="h-4 w-4 text-teal-700 dark:text-teal-400" />
          <span>{t.header.languageToggle}</span>
        </button>
      </div>

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-8 md:px-8">
        {sessionExpiredNotice && (
          <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
            {t.auth.sessionExpired}
          </div>
        )}

        {/* Main Split Card */}
        <div
          className={
            showDemoPanel
              ? "mx-auto w-full max-w-5xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 grid grid-cols-1 lg:grid-cols-12"
              : "mx-auto w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
          }
        >
          {/* Left subtle geometric brand accent panel */}
          {showDemoPanel && (
            <div className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-teal-800 via-teal-700 to-emerald-800 p-8 text-white lg:col-span-5 dark:from-slate-900 dark:via-teal-950 dark:to-slate-900">
              {/* Subtle offline geometric medical motif */}
              <svg
                aria-hidden="true"
                viewBox="0 0 240 240"
                className="pointer-events-none absolute -bottom-10 -end-10 h-64 w-64 opacity-10"
                fill="none"
              >
                <rect x="92" y="20" width="56" height="200" rx="14" fill="currentColor" />
                <rect x="20" y="92" width="200" height="56" rx="14" fill="currentColor" />
                <circle cx="120" cy="120" r="108" stroke="currentColor" strokeWidth="6" />
              </svg>

              <div className="relative">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
                  <ShieldCheck className="h-7 w-7 text-white" />
                </div>
                <h1 className="mt-6 text-2xl font-semibold tracking-tight text-white">
                  {t.appTitle}
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-teal-100/90">
                  {t.appSubtitle}
                </p>
              </div>

              <div className="relative mt-10 space-y-3 border-t border-white/15 pt-6 text-xs text-teal-50/90">
                <div className="flex items-center gap-2.5">
                  <span className="status-dot bg-emerald-300" aria-hidden="true" />
                  <span>{language === "ur" ? "تیز اور آسان کاؤنٹر بلنگ" : "Fast counter billing & receipts"}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="status-dot bg-teal-200" aria-hidden="true" />
                  <span>{language === "ur" ? "ایکسپائری اور کم اسٹاک الرٹس" : "Batch expiry & low-stock tracking"}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="status-dot bg-sky-200" aria-hidden="true" />
                  <span>{language === "ur" ? "آف لائن محفوظ ریکارڈ اور بیک اپ" : "Offline records & encrypted backups"}</span>
                </div>
              </div>
            </div>
          )}

          {/* Right Form Area */}
          <div className={showDemoPanel ? "p-6 sm:p-8 lg:col-span-7" : "p-6 sm:p-8"}>
            {!showDemoPanel && (
              <div className="mb-6 flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white dark:bg-teal-600">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <h1 className="truncate text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                    {t.appTitle}
                  </h1>
                  <p className="truncate text-xs text-slate-600 dark:text-slate-400">
                    {t.appSubtitle}
                  </p>
                </div>
              </div>
            )}

            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {t.auth.heading}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {t.auth.subheading}
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="login-username"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {t.auth.username}
                </label>
                <div className="relative mt-1.5">
                  <User className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                  <input
                    id="login-username"
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={showDemoPanel ? "owner" : ""}
                    className="app-input w-full ps-11 pe-3.5"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {t.auth.password}
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="app-input w-full ps-11 pe-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    {showPassword ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300">
                  {error}
                </div>
              )}

              <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
                {submitting ? t.auth.signingIn : t.auth.signIn}
              </button>
            </form>

            {/* Subtle demo accounts strip (strictly hidden in production) */}
            {showDemoPanel && (
              <div className="mt-8 border-t border-slate-200 pt-5 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t.auth.demoAccountsTitle}
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {t.auth.fillCredentials}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t.auth.demoAccountsHint}
                </p>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {demoAccounts.map((acc) => (
                    <button
                      key={acc.username}
                      type="button"
                      onClick={() => {
                        setUsername(acc.username);
                        setPassword(acc.password);
                        setError(null);
                      }}
                      className="flex flex-col items-start rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-start transition-colors hover:border-teal-600 hover:bg-teal-50/60 dark:border-slate-700 dark:bg-slate-800/60 dark:hover:border-teal-500 dark:hover:bg-teal-500/10"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {t.roles[acc.role]}
                        </span>
                        <span className="font-mono text-xs text-teal-700 dark:text-teal-400">
                          {acc.username}
                        </span>
                      </div>
                      <span className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                        {language === "ur" ? acc.noteUr : acc.noteEn}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
