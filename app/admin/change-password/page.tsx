"use client";

import { FormEvent, startTransition, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function responseMessage(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.message === "string") {
      return body.message;
    }
    if (
      isRecord(body) &&
      Array.isArray(body.message) &&
      body.message.every((item) => typeof item === "string")
    ) {
      return body.message.join(", ");
    }
  } catch {
    return `Request failed (${response.status}).`;
  }
  return `Request failed (${response.status}).`;
}

export default function AdminChangePasswordPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const savedToken = sessionStorage.getItem("visionmark_admin_token");
    const savedUser = sessionStorage.getItem("visionmark_admin_user");
    try {
      const user: unknown = savedUser ? JSON.parse(savedUser) : null;
      if (
        !savedToken ||
        !isRecord(user) ||
        !["admin", "super_admin", "institution_admin"].includes(
          String(user.role),
        )
      ) {
        router.replace("/");
        return;
      }
      if (user.mustChangePassword !== true) {
        router.replace("/dashboard");
        return;
      }
      const timer = window.setTimeout(() => {
        startTransition(() => setToken(savedToken));
      }, 0);
      return () => window.clearTimeout(timer);
    } catch {
      sessionStorage.removeItem("visionmark_admin_token");
      sessionStorage.removeItem("visionmark_admin_user");
      router.replace("/");
    }
  }, [router]);

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }
    if (!token) {
      setError("Your administrator session is unavailable. Please sign in again.");
      return;
    }

    setBusy(true);
    try {
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
      if (!apiBaseUrl) throw new Error("Admin API service is not configured.");

      const response = await fetch(
        `${apiBaseUrl.replace(/\/$/, "")}/auth/change-password`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ currentPassword, newPassword }),
        },
      );
      if (!response.ok) {
        if (response.status === 401) {
          sessionStorage.removeItem("visionmark_admin_token");
          sessionStorage.removeItem("visionmark_admin_user");
          router.replace("/");
        }
        throw new Error(await responseMessage(response));
      }

      const data: unknown = await response.json();
      if (
        !isRecord(data) ||
        typeof data.accessToken !== "string" ||
        !isRecord(data.user)
      ) {
        throw new Error("The server returned an invalid password-change response.");
      }

      sessionStorage.setItem("visionmark_admin_token", data.accessToken);
      sessionStorage.setItem("visionmark_admin_user", JSON.stringify(data.user));
      router.replace("/dashboard");
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Unable to update the password.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <form
        onSubmit={changePassword}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"
      >
        <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">
          Account security
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          Change your temporary password
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Set a new password before opening your administration workspace.
        </p>

        {error && (
          <p
            role="alert"
            className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        <label className="mt-5 block text-sm font-medium text-slate-700">
          Temporary password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2.5 outline-none focus:border-blue-500"
          />
        </label>
        <label className="mt-4 block text-sm font-medium text-slate-700">
          New password
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2.5 outline-none focus:border-blue-500"
          />
        </label>
        <label className="mt-4 block text-sm font-medium text-slate-700">
          Confirm new password
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2.5 outline-none focus:border-blue-500"
          />
        </label>
        <button
          type="submit"
          disabled={busy || !token}
          className="mt-6 w-full rounded-lg bg-[#163765] px-4 py-3 text-sm font-semibold text-white hover:bg-[#204a83] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? "Updating password..." : "Update password"}
        </button>
      </form>
    </main>
  );
}
