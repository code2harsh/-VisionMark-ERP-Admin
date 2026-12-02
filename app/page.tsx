
"use client";

import { useState } from "react";

export default function AdminLoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
const [email, setEmail] = useState("");
const [password, setPassword] = useState("");
const [loading, setLoading] = useState(false);
const [error, setError] = useState("");

const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();

  setError("");
  setLoading(true);

  try {
    const apiUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

    const response = await fetch(`${apiUrl}/auth/admin/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        password,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Login failed.");
    }

    if (
      !["admin", "super_admin", "institution_admin"].includes(
        data.user?.role,
      )
    ) {
      throw new Error("Access denied. Administrator account required.");
    }

    if (!data.accessToken) {
      throw new Error("Authentication token was not received.");
    }

    sessionStorage.setItem("visionmark_admin_token", data.accessToken);
    sessionStorage.setItem(
      "visionmark_admin_user",
      JSON.stringify(data.user),
    );

    window.location.href = data.user.mustChangePassword
      ? "/admin/change-password"
      : "/dashboard";
  } catch (err) {
    setError(
      err instanceof Error
        ? err.message
        : "Unable to connect to the server.",
    );
  } finally {
    setLoading(false);
  }
};

  return (
    <main className="min-h-screen bg-[#f4f7fb] flex">
      {/* Left branding panel */}
      <section className="hidden lg:flex lg:w-1/2 bg-[#10264a] relative overflow-hidden flex-col justify-between p-14 text-white">
        <div className="absolute inset-0 opacity-20">
          <div className="absolute -top-32 -left-32 h-[500px] w-[500px] rounded-full border border-white/20" />
          <div className="absolute -top-20 -left-20 h-[400px] w-[400px] rounded-full border border-white/20" />
          <div className="absolute bottom-[-180px] right-[-150px] h-[550px] w-[550px] rounded-full border border-white/20" />
          <div className="absolute bottom-[-120px] right-[-100px] h-[400px] w-[400px] rounded-full border border-white/20" />
        </div>

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white text-[#10264a] font-bold text-xl">
            V
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-wide">
              VisionMark
            </h1>
            <p className="text-xs tracking-[0.2em] text-blue-200">
              ERP SYSTEM
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-xl">
          <div className="mb-6 inline-flex rounded-full border border-blue-300/30 bg-white/10 px-4 py-2 text-sm text-blue-100">
            Administrative Portal
          </div>

          <h2 className="text-5xl font-bold leading-tight">
            Manage your institution
            <span className="text-blue-300"> smarter.</span>
          </h2>

          <p className="mt-6 max-w-lg text-lg leading-8 text-blue-100/80">
            A centralized platform for managing students, faculty,
            academics, institutions, and essential operations.
          </p>

          <div className="mt-10 space-y-5">
            {[
              "Centralized institution management",
              "Student and faculty administration",
              "Academic insights and reports",
            ].map((item) => (
              <div key={item} className="flex items-center gap-3">
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-400/20 text-blue-300">
                  ✓
                </div>
                <span className="text-sm text-blue-100">{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 text-sm text-blue-200/60">
          © 2026 VisionMark ERP. All rights reserved.
        </div>
      </section>

      {/* Login section */}
      <section className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-md">
          {/* Mobile branding */}
          <div className="mb-10 flex items-center justify-center gap-3 lg:hidden">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#10264a] text-white font-bold text-xl">
              V
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#10264a]">
                VisionMark
              </h1>
              <p className="text-xs tracking-[0.2em] text-slate-500">
                ERP SYSTEM
              </p>
            </div>
          </div>

          <div className="mb-8">
            <p className="text-sm font-semibold uppercase tracking-wider text-blue-700">
              Administrator Access
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
              Welcome back
            </h2>
            <p className="mt-2 text-slate-500">
              Sign in to access your administration dashboard.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            {/* Email */}
            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                Email address
              </label>
              <div className="relative">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-slate-400">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                  >
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <path d="m3 7 9 6 9-6" />
                  </svg>
                </div>
                <input
  id="email"
  type="email"
  value={email}
  onChange={(e) => setEmail(e.target.value)}
  placeholder="admin@institution.com"
  required
  className="w-full rounded-xl border border-slate-200 bg-white py-3.5 pl-12 pr-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
/>
              </div>
            </div>

            {/* Password */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="password"
                  className="text-sm font-medium text-slate-700"
                >
                  Password
                </label>
              </div>

              <div className="relative">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-slate-400">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                  >
                    <rect x="4" y="10" width="16" height="11" rx="2" />
                    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                    <path d="M12 14v3" />
                  </svg>
                </div>

                <input
  id="password"
  type={showPassword ? "text" : "password"}
  value={password}
  onChange={(e) => setPassword(e.target.value)}
  placeholder="Enter your password"
  required
  className="w-full rounded-xl border border-slate-200 bg-white py-3.5 pl-12 pr-12 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
/>

                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 flex items-center px-4 text-slate-400 hover:text-slate-700"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                    >
                      <path d="M3 3l18 18" />
                      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                      <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5.5 0 9 7 9 7a15 15 0 0 1-3.2 4.2" />
                      <path d="M6.2 6.2C3.7 8 2 12 2 12s3.5 7 10 7a10 10 0 0 0 3-.5" />
                    </svg>
                  ) : (
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                    >
                      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {/* Remember me */}
            <div className="flex items-center justify-between">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-blue-700"
                />
                Remember me
              </label>
              <span className="text-xs text-slate-400">
                Secure administrator access
              </span>
            </div>

            {/* Sign in button */}
            <button
  type="submit"
  disabled={loading}
  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#163765] py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-900/10 transition hover:bg-[#204a83] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
>
  {loading ? "Signing in..." : "Sign in to Dashboard"}
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M5 12h14" />
                <path d="m12 5 7 7-7 7" />
              </svg>
            </button>
{error && (
  <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
    {error}
  </div>
)}
          </form>

          {/* Security notice */}
          <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex gap-3">
              <svg
                className="mt-0.5 shrink-0 text-blue-700"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
              >
                <path d="M12 3 20 6v5c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
              <div>
                <p className="text-sm font-medium text-slate-700">
                  Secure administrator portal
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  This portal is restricted to authorized administrators.
                  All access is protected by authentication.
                </p>
              </div>
            </div>
          </div>

          <p className="mt-8 text-center text-xs text-slate-400">
            VisionMark ERP · Administration Portal
            <span className="mx-2">|</span>
            <a href="/faculty" className="text-blue-700 hover:underline">
              Faculty attendance
            </a>
          </p>
        </div>
      </section>
    </main>
  );
}
