"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { SettingsRecord, UserRole } from "@/db/schema";
import type { PublicUser } from "@/db/store";
import { getDirection, translations, type AppLanguage, type TranslationDictionary } from "@/lib/i18n";
import { hasPermission, type PermissionKey } from "@/lib/permissions";
import type { DefaultCredentialsWarning, DemoAccountDescriptor } from "@/lib/security-config";

interface SessionState {
  user: PublicUser | null;
  permissions: Record<string, boolean>;
  settings: SettingsRecord | null;
  expiresAt: number | null;
  idleTimeoutMinutes: number;
  token: string | null;
  loading: boolean;
  sessionExpiredNotice: boolean;
  demoMode: boolean;
  demoAccounts: DemoAccountDescriptor[];
  securityWarning: DefaultCredentialsWarning | null;
}

export type AppTheme = "light" | "dark";

interface AppContextValue extends SessionState {
  language: AppLanguage;
  direction: "ltr" | "rtl";
  theme: AppTheme;
  t: TranslationDictionary;
  setLanguage: (lang: AppLanguage) => void;
  toggleLanguage: () => void;
  setTheme: (theme: AppTheme) => void;
  toggleTheme: () => void;
  can: (key: PermissionKey) => boolean;
  apiFetch: (input: string, init?: RequestInit) => Promise<Response>;
  login: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  setSettingsLocal: (settings: SettingsRecord) => void;
}

const AppSessionContext = createContext<AppContextValue | null>(null);

export function AppSessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<SessionState>({
    user: null,
    permissions: {},
    settings: null,
    expiresAt: null,
    idleTimeoutMinutes: 30,
    token: null,
    loading: true,
    sessionExpiredNotice: false,
    demoMode: false,
    demoAccounts: [],
    securityWarning: null,
  });

  const [language, setLanguageState] = useState<AppLanguage>("en");
  const [theme, setThemeState] = useState<AppTheme>("light");
  const lastActivityRef = useRef<number>(Date.now());

  const direction = useMemo(() => getDirection(language), [language]);
  const t = useMemo(() => translations[language], [language]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = direction;
  }, [language, direction]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("sdh_theme");
      const initial: AppTheme = saved === "dark" ? "dark" : "light";
      setThemeState(initial);
      document.documentElement.classList.toggle("dark", initial === "dark");
      document.documentElement.dataset.theme = initial;
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  const applyTheme = useCallback((next: AppTheme) => {
    setThemeState(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem("sdh_theme", next);
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  const setTheme = useCallback(
    (next: AppTheme) => {
      applyTheme(next);
    },
    [applyTheme]
  );

  const toggleTheme = useCallback(() => {
    applyTheme(theme === "dark" ? "light" : "dark");
  }, [applyTheme, theme]);

  const setLanguage = useCallback((lang: AppLanguage) => {
    setLanguageState(lang);
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguageState((prev) => (prev === "en" ? "ur" : "en"));
  }, []);

  const apiFetch = useCallback(
    async (input: string, init?: RequestInit): Promise<Response> => {
      const headers = new Headers(init?.headers || {});
      headers.set("X-Requested-With", "XMLHttpRequest");
      if (state.token) {
        headers.set("Authorization", `Bearer ${state.token}`);
      }
      if (init?.body && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
      lastActivityRef.current = Date.now();
      const res = await fetch(input, {
        ...init,
        headers,
        credentials: "include",
      });

      if (res.status === 401 && state.user) {
        setState((prev) => ({
          ...prev,
          user: null,
          permissions: {},
          expiresAt: null,
          token: null,
          sessionExpiredNotice: true,
          securityWarning: null,
        }));
      }
      return res;
    },
    [state.token, state.user]
  );

  const refreshSession = useCallback(async () => {
    try {
      const headers = new Headers({ "X-Requested-With": "XMLHttpRequest" });
      if (state.token) {
        headers.set("Authorization", `Bearer ${state.token}`);
      }
      const res = await fetch("/api/auth/session", {
        method: "GET",
        headers,
        credentials: "include",
      });
      if (!res.ok) {
        setState((prev) => ({
          ...prev,
          user: null,
          permissions: {},
          expiresAt: null,
          token: null,
          loading: false,
          securityWarning: null,
        }));
        return;
      }
      const data = await res.json();
      const nextDemoMode = Boolean(data.demoMode);
      const nextDemoAccounts = Array.isArray(data.demoAccounts) ? data.demoAccounts : [];
      if (!data.authenticated || !data.user) {
        setState((prev) => ({
          ...prev,
          user: null,
          permissions: {},
          expiresAt: null,
          token: null,
          loading: false,
          demoMode: nextDemoMode,
          demoAccounts: nextDemoAccounts,
          securityWarning: null,
        }));
        return;
      }
      lastActivityRef.current = Date.now();
      setState((prev) => ({
        ...prev,
        user: data.user,
        permissions: data.permissions || {},
        settings: data.settings || prev.settings,
        expiresAt: data.expiresAt || null,
        idleTimeoutMinutes:
          typeof data.idleTimeoutMinutes === "number"
            ? data.idleTimeoutMinutes
            : prev.idleTimeoutMinutes,
        loading: false,
        sessionExpiredNotice: false,
        demoMode: nextDemoMode,
        demoAccounts: nextDemoAccounts,
        securityWarning: data.securityWarning || null,
      }));
      if (data.settings?.defaultLanguage && !state.user) {
        setLanguageState(data.settings.defaultLanguage);
      }
    } catch {
      setState((prev) => ({ ...prev, loading: false }));
    }
  }, [state.token, state.user]);

  useEffect(() => {
    void refreshSession();
    // Only run on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Client-side session timeout enforcement
  useEffect(() => {
    if (!state.expiresAt || !state.user) return;
    const msRemaining = state.expiresAt - Date.now();
    if (msRemaining <= 0) {
      setState((prev) => ({
        ...prev,
        user: null,
        permissions: {},
        expiresAt: null,
        token: null,
        sessionExpiredNotice: true,
        securityWarning: null,
      }));
      return;
    }
    const timer = window.setTimeout(() => {
      setState((prev) => ({
        ...prev,
        user: null,
        permissions: {},
        expiresAt: null,
        token: null,
        sessionExpiredNotice: true,
        securityWarning: null,
      }));
    }, msRemaining);
    return () => window.clearTimeout(timer);
  }, [state.expiresAt, state.user]);

  // Client-side idle / inactivity timeout enforcement (resets on user interaction & API activity)
  useEffect(() => {
    if (!state.user || state.idleTimeoutMinutes <= 0) return;
    const idleMs = state.idleTimeoutMinutes * 60 * 1000;
    lastActivityRef.current = Date.now();

    const markActive = () => {
      lastActivityRef.current = Date.now();
    };
    const events: Array<keyof WindowEventMap> = [
      "click",
      "keydown",
      "mousemove",
      "touchstart",
      "scroll",
    ];
    for (const evt of events) {
      window.addEventListener(evt, markActive, { passive: true });
    }

    const interval = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= idleMs) {
        const logoutHeaders = new Headers({ "X-Requested-With": "XMLHttpRequest" });
        if (state.token) {
          logoutHeaders.set("Authorization", `Bearer ${state.token}`);
        }
        void fetch("/api/auth/logout", {
          method: "POST",
          headers: logoutHeaders,
          credentials: "include",
        }).catch(() => {});
        setState((prev) => ({
          ...prev,
          user: null,
          permissions: {},
          expiresAt: null,
          token: null,
          sessionExpiredNotice: true,
          securityWarning: null,
        }));
      }
    }, 30_000);

    return () => {
      for (const evt of events) {
        window.removeEventListener(evt, markActive);
      }
      window.clearInterval(interval);
    };
  }, [state.user, state.idleTimeoutMinutes, state.token]);

  const login = useCallback(
    async (username: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          credentials: "include",
          body: JSON.stringify({ username, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || "LOGIN_FAILED" };
        }
        lastActivityRef.current = Date.now();
        setState((prev) => ({
          user: data.user,
          permissions: data.permissions || {},
          settings: data.settings || null,
          expiresAt: data.expiresAt || null,
          idleTimeoutMinutes:
            typeof data.idleTimeoutMinutes === "number"
              ? data.idleTimeoutMinutes
              : prev.idleTimeoutMinutes,
          token: data.token || null,
          loading: false,
          sessionExpiredNotice: false,
          demoMode: typeof data.demoMode === "boolean" ? data.demoMode : prev.demoMode,
          demoAccounts: Array.isArray(data.demoAccounts) ? data.demoAccounts : prev.demoAccounts,
          securityWarning: data.securityWarning || null,
        }));
        if (data.settings?.defaultLanguage) {
          setLanguageState(data.settings.defaultLanguage);
        }
        return { ok: true };
      } catch {
        return { ok: false, error: "NETWORK_ERROR" };
      }
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore network errors during logout
    }
    setState((prev) => ({
      ...prev,
      user: null,
      permissions: {},
      expiresAt: null,
      token: null,
      sessionExpiredNotice: false,
      securityWarning: null,
    }));
  }, [apiFetch]);

  const can = useCallback(
    (key: PermissionKey): boolean => {
      if (!state.user) return false;
      return hasPermission(state.user.role as UserRole, key, state.permissions);
    },
    [state.user, state.permissions]
  );

  const setSettingsLocal = useCallback((settings: SettingsRecord) => {
    setState((prev) => ({ ...prev, settings }));
  }, []);

  const value: AppContextValue = {
    ...state,
    language,
    direction,
    theme,
    t,
    setLanguage,
    toggleLanguage,
    setTheme,
    toggleTheme,
    can,
    apiFetch,
    login,
    logout,
    refreshSession,
    setSettingsLocal,
  };

  return <AppSessionContext.Provider value={value}>{children}</AppSessionContext.Provider>;
}

export function useAppSession(): AppContextValue {
  const ctx = useContext(AppSessionContext);
  if (!ctx) {
    throw new Error("useAppSession must be used inside AppSessionProvider");
  }
  return ctx;
}
