"use client";

import { startTransition, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Summary = {
  totalStudents: number;
  totalFaculty: number;
  pendingApprovals: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export default function UserManagementPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [summary, setSummary] = useState<Summary | null>(null);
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
      if (user.mustChangePassword === true) {
        router.replace("/admin/change-password");
        return;
      }
      window.setTimeout(() => {
        startTransition(() => {
          setToken(savedToken);
          setCheckingAuth(false);
        });
      }, 0);
    } catch {
      sessionStorage.removeItem("visionmark_admin_token");
      sessionStorage.removeItem("visionmark_admin_user");
      router.replace("/");
    }
  }, [router]);

  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => {
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
      if (!apiBaseUrl) {
        setError("Admin API service is not configured.");
        return;
      }
      void fetch(`${apiBaseUrl.replace(/\/$/, "")}/admin/dashboard/stats`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(async (response) => {
          if (response.status === 401) {
            sessionStorage.removeItem("visionmark_admin_token");
            sessionStorage.removeItem("visionmark_admin_user");
            router.replace("/");
            throw new Error("Your administrator session has expired.");
          }
          if (!response.ok) {
            throw new Error(`Unable to load user summary (${response.status}).`);
          }
          const data: unknown = await response.json();
          if (
            !isRecord(data) ||
            typeof data.totalStudents !== "number" ||
            typeof data.totalFaculty !== "number" ||
            typeof data.pendingApprovals !== "number"
          ) {
            throw new Error("The dashboard service returned invalid data.");
          }
          setSummary({
            totalStudents: data.totalStudents,
            totalFaculty: data.totalFaculty,
            pendingApprovals: data.pendingApprovals,
          });
        })
        .catch((loadError: unknown) => {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load user summary.",
          );
        });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [router, token]);

  if (checkingAuth || !token) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Verifying administrator access...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f5f7fb]">
      <header className="flex min-h-[76px] items-center justify-between border-b border-slate-200 bg-white px-5 sm:px-8">
        <div>
          <button
            type="button"
            onClick={() => router.push("/dashboard")}
            className="text-xs font-medium text-blue-700 hover:text-blue-900"
          >
            ← Dashboard
          </button>
          <h1 className="mt-1 text-xl font-bold text-slate-900">
            User management
          </h1>
        </div>
      </header>
      <section className="mx-auto max-w-5xl space-y-6 p-5 sm:p-8">
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            ["Students", summary?.totalStudents],
            ["Faculty", summary?.totalFaculty],
            ["Pending approvals", summary?.pendingApprovals],
          ].map(([label, count]) => (
            <article
              key={label}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {typeof count === "number" ? count : summary ? "—" : "..."}
              </p>
            </article>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <button
            type="button"
            onClick={() => router.push("/dashboard/students")}
            className="rounded-xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:border-blue-300"
          >
            <h2 className="font-semibold text-slate-900">Student accounts</h2>
            <p className="mt-2 text-sm text-slate-500">
              Search, review applications, and manage student records in your
              authorized institution scope.
            </p>
            <span className="mt-4 inline-block text-sm font-semibold text-blue-700">
              Open student management →
            </span>
          </button>
          <button
            type="button"
            onClick={() => router.push("/dashboard/faculty")}
            className="rounded-xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:border-blue-300"
          >
            <h2 className="font-semibold text-slate-900">Faculty accounts</h2>
            <p className="mt-2 text-sm text-slate-500">
              Create faculty logins and view faculty accounts for your
              authorized institution scope.
            </p>
            <span className="mt-4 inline-block text-sm font-semibold text-blue-700">
              Open faculty management →
            </span>
          </button>
        </div>
      </section>
    </main>
  );
}
