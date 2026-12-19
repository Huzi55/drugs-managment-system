"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Lock, Plus, ShieldCheck, UserCheck, UserX } from "lucide-react";
import { useAppSession } from "@/components/AppSessionProvider";
import {
  PASSWORD_MIN_LENGTH,
  PASSWORD_POLICY_MESSAGE,
  validateStrongPassword,
} from "@/lib/password-policy";
import type { UserRole } from "@/db/schema";
import type { PublicUser } from "@/db/store";
import {
  isPermissionLocked,
  PERMISSION_MATRIX_DEFINITIONS,
  type PermissionKey,
} from "@/lib/permissions";

const ROLES: UserRole[] = ["owner", "pharmacist", "cashier", "admin"];

export function UsersPermissionsView() {
  const { user, can, apiFetch, t, language, refreshSession } = useAppSession();
  const [usersList, setUsersList] = useState<PublicUser[]>([]);
  const [permissionsByRole, setPermissionsByRole] = useState<
    Record<UserRole, Record<string, boolean>> | null
  >(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create user modal state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("cashier");
  const [newLicenseNo, setNewLicenseNo] = useState("");
  const [creating, setCreating] = useState(false);

  // Update Owner PIN state
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [savingPin, setSavingPin] = useState(false);

  // Inline Role edit state (FR-9.4)
  const [editingRoleUserId, setEditingRoleUserId] = useState<string | null>(null);
  const [editRoleValue, setEditRoleValue] = useState<UserRole>("cashier");
  const [editRoleLicense, setEditRoleLicense] = useState("");
  const [savingRole, setSavingRole] = useState(false);

  // Inline Password reset state (FR-9.4)
  const [resetPasswordUser, setResetPasswordUser] = useState<PublicUser | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [resetPasswordConfirm, setResetPasswordConfirm] = useState("");
  const [savingResetPassword, setSavingResetPassword] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, permRes] = await Promise.all([
        apiFetch("/api/users"),
        apiFetch("/api/permissions"),
      ]);
      if (!usersRes.ok || !permRes.ok) {
        setError("Failed to load users or permissions.");
        setLoading(false);
        return;
      }
      const usersData = await usersRes.json();
      const permData = await permRes.json();
      setUsersList(usersData.users || []);
      setPermissionsByRole(permData.permissionsByRole || null);
    } catch {
      setError("Network error while loading data.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    if (can("system.admin")) {
      void loadData();
    } else {
      setLoading(false);
    }
  }, [can, loadData]);

  if (!can("system.admin")) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <Lock className="mx-auto h-8 w-8 text-red-600" />
        <h2 className="mt-3 text-base font-semibold text-slate-900">{t.users.accessDeniedTitle}</h2>
        <p className="mt-1 text-sm text-slate-600">{t.users.accessDeniedDesc}</p>
      </div>
    );
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const pwErr = validateStrongPassword(newPassword);
    if (pwErr) {
      setError(pwErr);
      return;
    }
    setCreating(true);
    try {
      const res = await apiFetch("/api/users", {
        method: "POST",
        body: JSON.stringify({
          name: newName,
          username: newUsername,
          password: newPassword,
          role: newRole,
          pharmacistLicenseNo: newRole === "pharmacist" ? newLicenseNo : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create user.");
        setCreating(false);
        return;
      }
      setNewName("");
      setNewUsername("");
      setNewPassword("");
      setNewRole("cashier");
      setNewLicenseNo("");
      setShowCreateForm(false);
      setNotice(`Created user ${data.user.username} (${data.user.role}).`);
      await loadData();
    } catch {
      setError("Network error creating user.");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(target: PublicUser) {
    setError(null);
    setNotice(null);
    const res = await apiFetch("/api/users", {
      method: "PATCH",
      body: JSON.stringify({
        action: "toggle_active",
        userId: target.id,
        isActive: !target.isActive,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not update user status.");
      return;
    }
    setNotice(
      `${target.username} is now ${data.user.isActive ? t.users.active : t.users.inactive}.`
    );
    await loadData();
  }

  function startEditRole(target: PublicUser) {
    setError(null);
    setNotice(null);
    setEditingRoleUserId(target.id);
    setEditRoleValue(target.role);
    setEditRoleLicense(target.pharmacistLicenseNo || "");
  }

  async function handleSaveRole(target: PublicUser) {
    setError(null);
    setNotice(null);
    setSavingRole(true);
    try {
      const res = await apiFetch("/api/users", {
        method: "PATCH",
        body: JSON.stringify({
          action: "update_role",
          userId: target.id,
          role: editRoleValue,
          pharmacistLicenseNo: editRoleValue === "pharmacist" ? editRoleLicense : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update role.");
        return;
      }
      setEditingRoleUserId(null);
      setNotice(`${t.users.roleUpdated} (${target.username} -> ${t.roles[editRoleValue]})`);
      await loadData();
    } catch {
      setError("Network error updating user role.");
    } finally {
      setSavingRole(false);
    }
  }

  async function handleResetPasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!resetPasswordUser) return;
    setError(null);
    setNotice(null);
    if (resetPasswordValue !== resetPasswordConfirm) {
      setError(t.users.passwordMismatch);
      return;
    }
    setSavingResetPassword(true);
    try {
      const res = await apiFetch("/api/users", {
        method: "PATCH",
        body: JSON.stringify({
          action: "reset_password",
          userId: resetPasswordUser.id,
          newPassword: resetPasswordValue,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to reset password.");
        return;
      }
      setNotice(`${t.users.passwordResetDone} (${resetPasswordUser.username})`);
      setResetPasswordUser(null);
      setResetPasswordValue("");
      setResetPasswordConfirm("");
    } catch {
      setError("Network error resetting password.");
    } finally {
      setSavingResetPassword(false);
    }
  }

  async function handleUpdateOwnerPin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (newPin !== confirmPin) {
      setError("PIN confirmation does not match.");
      return;
    }
    setSavingPin(true);
    try {
      const res = await apiFetch("/api/users", {
        method: "PATCH",
        body: JSON.stringify({
          action: "update_owner_pin",
          userId: user?.id,
          newPin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update Owner PIN.");
        setSavingPin(false);
        return;
      }
      setNewPin("");
      setConfirmPin("");
      setNotice(t.users.pinSaved);
    } catch {
      setError("Network error updating PIN.");
    } finally {
      setSavingPin(false);
    }
  }

  async function handleTogglePermission(role: UserRole, key: PermissionKey, currentValue: boolean) {
    setError(null);
    setNotice(null);
    const res = await apiFetch("/api/permissions", {
      method: "PATCH",
      body: JSON.stringify({
        role,
        permissionKey: key,
        allowed: !currentValue,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to update permission.");
      return;
    }
    setPermissionsByRole(data.permissionsByRole);
    setNotice(`Updated ${role} permission (${key}).`);
    await refreshSession();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t.users.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{t.users.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((prev) => !prev)}
          className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>{t.users.createUser}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {showCreateForm && (
        <form
          onSubmit={handleCreateUser}
          className="rounded-lg border border-slate-200 bg-white p-6 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-900">{t.users.createUser}</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">{t.users.name}</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">{t.users.username}</label>
              <input
                type="text"
                required
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">{t.users.password}</label>
              <input
                type="password"
                required
                minLength={PASSWORD_MIN_LENGTH}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
              />
              <p className="mt-1 text-xs text-slate-500">{PASSWORD_POLICY_MESSAGE}</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">{t.users.role}</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-700 focus:outline-none"
              >
                {ROLES.filter((r) => r !== "owner" || user?.role === "owner").map((r) => (
                  <option key={r} value={r}>
                    {t.roles[r]}
                  </option>
                ))}
              </select>
            </div>
            {newRole === "pharmacist" && (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.users.licenseNo}
                </label>
                <input
                  type="text"
                  required
                  value={newLicenseNo}
                  onChange={(e) => setNewLicenseNo(e.target.value)}
                  placeholder="PH-PB-XXXXX"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
                />
              </div>
            )}
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {t.users.cancel}
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {t.users.saveUser}
            </button>
          </div>
        </form>
      )}

      {/* Staff Accounts Table */}
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-start text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th className="py-2.5 pe-4 text-start">{t.users.name}</th>
                <th className="py-2.5 px-3 text-start">{t.users.username}</th>
                <th className="py-2.5 px-3 text-start">{t.users.role}</th>
                <th className="py-2.5 px-3 text-start">{t.users.licenseNo}</th>
                <th className="py-2.5 px-3 text-start">{t.users.status}</th>
                <th className="py-2.5 ps-3 text-end">{t.users.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-xs text-slate-500">
                    Loading...
                  </td>
                </tr>
              ) : (
                usersList.map((u) => {
                  const lockedOwnerForNonOwner = u.role === "owner" && user?.role !== "owner";
                  const isSelf = u.id === user?.id;
                  const isEditingRole = editingRoleUserId === u.id;

                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="py-3 pe-4 font-medium text-slate-900">{u.name}</td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-700">{u.username}</td>
                      <td className="py-3 px-3 text-xs font-medium text-slate-800">
                        {isEditingRole ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <select
                              value={editRoleValue}
                              onChange={(e) => setEditRoleValue(e.target.value as UserRole)}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs focus:border-teal-700 focus:outline-none"
                            >
                              {ROLES.filter((r) => r !== "owner" || user?.role === "owner").map((r) => (
                                <option key={r} value={r}>
                                  {t.roles[r]}
                                </option>
                              ))}
                            </select>
                            {editRoleValue === "pharmacist" && (
                              <input
                                type="text"
                                value={editRoleLicense}
                                onChange={(e) => setEditRoleLicense(e.target.value)}
                                placeholder="PH-PB-XXXXX"
                                className="w-28 rounded border border-slate-300 px-2 py-1 font-mono text-xs focus:border-teal-700 focus:outline-none"
                              />
                            )}
                            <button
                              type="button"
                              disabled={savingRole}
                              onClick={() => void handleSaveRole(u)}
                              className="rounded bg-teal-700 px-2 py-1 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                            >
                              {t.users.saveRole}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRoleUserId(null)}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                            >
                              {t.users.cancel}
                            </button>
                          </div>
                        ) : (
                          t.roles[u.role]
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600">
                        {u.pharmacistLicenseNo || "—"}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {u.isActive ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>{t.users.active}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                            <UserX className="h-3.5 w-3.5" />
                            <span>{t.users.inactive}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 ps-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isSelf || lockedOwnerForNonOwner || isEditingRole}
                            onClick={() => startEditRole(u)}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {t.users.editRole}
                          </button>
                          <button
                            type="button"
                            disabled={lockedOwnerForNonOwner}
                            onClick={() => {
                              setError(null);
                              setNotice(null);
                              setResetPasswordUser(u);
                              setResetPasswordValue("");
                              setResetPasswordConfirm("");
                            }}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {t.users.resetPassword}
                          </button>
                          <button
                            type="button"
                            disabled={isSelf || lockedOwnerForNonOwner}
                            onClick={() => handleToggleActive(u)}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {u.isActive ? t.users.deactivate : t.users.activate}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {resetPasswordUser && (
          <form
            onSubmit={handleResetPasswordSubmit}
            className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900">
                {t.users.resetPassword}:{" "}
                <span className="font-mono text-teal-800">{resetPasswordUser.username}</span>{" "}
                <span className="font-normal text-slate-500">({t.users.passwordHint})</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setResetPasswordUser(null);
                  setResetPasswordValue("");
                  setResetPasswordConfirm("");
                }}
                className="text-xs font-medium text-slate-600 hover:underline"
              >
                {t.users.cancel}
              </button>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.users.newPassword}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-teal-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  {t.users.confirmPassword}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={resetPasswordConfirm}
                  onChange={(e) => setResetPasswordConfirm(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-teal-700 focus:outline-none"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={savingResetPassword}
                  className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {t.users.savePassword}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Owner Override PIN Configuration (Owner Only) */}
      {user?.role === "owner" && (
        <form
          onSubmit={handleUpdateOwnerPin}
          className="rounded-lg border border-slate-200 bg-white p-6"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-teal-700" />
            <h2 className="text-sm font-semibold text-slate-900">{t.users.updateOwnerPin}</h2>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.users.newOwnerPin}
              </label>
              <input
                type="password"
                inputMode="numeric"
                required
                minLength={4}
                maxLength={8}
                pattern="\d{4,8}"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {t.users.confirmPin}
              </label>
              <input
                type="password"
                inputMode="numeric"
                required
                minLength={4}
                maxLength={8}
                pattern="\d{4,8}"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={savingPin}
                className="rounded-md bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {t.users.savePin}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* 12-Action Role Permission Matrix */}
      {permissionsByRole && (
        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <div className="border-b border-slate-200 pb-4">
            <h2 className="text-sm font-semibold text-slate-900">{t.users.permissionsTitle}</h2>
            <p className="mt-1 text-xs text-slate-500">{t.users.permissionsSubtitle}</p>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-start text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pe-4 text-start">{t.users.permissionsTitle}</th>
                  {ROLES.map((role) => (
                    <th key={role} className="py-2.5 px-3 text-center whitespace-nowrap">
                      {t.roles[role]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {PERMISSION_MATRIX_DEFINITIONS.map((perm) => (
                  <tr key={perm.key} className="hover:bg-slate-50">
                    <td className="py-3 pe-4">
                      <div className="font-medium text-slate-900">
                        {language === "ur" ? perm.labelUr : perm.labelEn}
                      </div>
                      <div className="text-xs text-slate-500">{perm.descriptionEn}</div>
                    </td>
                    {ROLES.map((role) => {
                      const lock = isPermissionLocked(role, perm.key);
                      const checked = lock.locked
                        ? Boolean(lock.enforcedValue)
                        : Boolean(permissionsByRole[role]?.[perm.key]);

                      return (
                        <td key={`${role}-${perm.key}`} className="py-3 px-3 text-center">
                          <div className="inline-flex flex-col items-center gap-1">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={checked}
                              disabled={lock.locked}
                              onClick={() => handleTogglePermission(role, perm.key, checked)}
                              className={`relative inline-flex h-6 w-11 items-center rounded-md border transition-colors ${
                                checked
                                  ? "border-teal-700 bg-teal-700"
                                  : "border-slate-300 bg-slate-200"
                              } ${lock.locked ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded bg-white transition-transform ${
                                  checked
                                    ? language === "ur"
                                      ? "-translate-x-6"
                                      : "translate-x-6"
                                    : language === "ur"
                                    ? "-translate-x-1"
                                    : "translate-x-1"
                                }`}
                              />
                            </button>
                            {lock.locked && (
                              <span className="inline-flex items-center gap-0.5 text-xs font-medium text-slate-500">
                                <ShieldCheck className="h-3 w-3" />
                                <span>{t.users.complianceLocked}</span>
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
