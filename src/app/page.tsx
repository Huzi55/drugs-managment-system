"use client";

import React from "react";
import { useAppSession } from "@/components/AppSessionProvider";
import { LoginView } from "@/components/LoginView";
import { WorkspaceShell } from "@/components/WorkspaceShell";

export default function HomePage() {
  const { user, loading } = useAppSession();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="rounded-lg border border-slate-200 bg-white px-6 py-4 text-sm font-medium text-slate-600">
          Loading Pharmacy Workspace...
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginView />;
  }

  return <WorkspaceShell />;
}
