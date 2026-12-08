"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";

type FacultySession = {
  id: string;
  courseName: string;
  room: string | null;
  status: "active" | "ended";
  timezone: string;
  startsAt: string;
  expiresAt: string;
  endedAt: string | null;
};

type PendingClaim = {
  id: string;
  status: "pending";
  submittedAt: string;
  student: {
    id: string;
    fullName: string;
    email: string;
    studentId: string | null;
  } | null;
};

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

export default function FacultyAttendancePage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [loggingIn, setLoggingIn] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [courseName, setCourseName] = useState("");
  const [room, setRoom] = useState("");
  const [session, setSession] = useState<FacultySession | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [codeExpiresAt, setCodeExpiresAt] = useState<string | null>(null);
  const [claims, setClaims] = useState<PendingClaim[]>([]);
  const [reviewingClaimId, setReviewingClaimId] = useState<string | null>(null);

  const accessTokenRef = useRef<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);
  const refreshInProgress = useRef<Promise<boolean> | null>(null);
  const signingOut = useRef(false);
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "");

  const saveTokens = useCallback((access: string, refresh?: string) => {
    accessTokenRef.current = access;
    setAccessToken(access);
    sessionStorage.setItem("visionmark_faculty_token", access);
    if (refresh) {
      refreshTokenRef.current = refresh;
      sessionStorage.setItem("visionmark_faculty_refresh_token", refresh);
    }
  }, []);

  const clearFacultySession = useCallback(() => {
    accessTokenRef.current = null;
    refreshTokenRef.current = null;
    setAccessToken(null);
    setMustChangePassword(false);
    setSession(null);
    setCode(null);
    setCodeExpiresAt(null);
    setClaims([]);
    sessionStorage.removeItem("visionmark_faculty_token");
    sessionStorage.removeItem("visionmark_faculty_refresh_token");
    sessionStorage.removeItem("visionmark_faculty_user");
  }, []);

  const refreshAccessToken = useCallback((): Promise<boolean> => {
    if (refreshInProgress.current) return refreshInProgress.current;
    if (signingOut.current) return Promise.resolve(false);
    const refreshToken = refreshTokenRef.current;
    if (!apiBaseUrl || !refreshToken) return Promise.resolve(false);

    const pending = (async () => {
      try {
        const response = await fetch(`${apiBaseUrl}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        });
        if (!response.ok) return false;
        const data: unknown = await response.json();
        if (
          !isRecord(data) ||
          typeof data.accessToken !== "string" ||
          typeof data.refreshToken !== "string"
        ) {
          return false;
        }
        saveTokens(data.accessToken, data.refreshToken);
        return true;
      } catch {
        return false;
      }
    })();

    refreshInProgress.current = pending;
    void pending.finally(() => {
      if (refreshInProgress.current === pending) {
        refreshInProgress.current = null;
      }
    });
    return pending;
  }, [apiBaseUrl, saveTokens]);

  const apiRequest = useCallback(
    async (path: string, init: RequestInit = {}): Promise<Response> => {
      if (!apiBaseUrl) {
        throw new Error("The attendance API is not configured.");
      }

      const request = (token: string | null) => {
        const headers = new Headers(init.headers);
        if (token) headers.set("Authorization", `Bearer ${token}`);
        if (init.body) headers.set("Content-Type", "application/json");
        return fetch(`${apiBaseUrl}${path}`, { ...init, headers });
      };

      let response = await request(accessTokenRef.current);
      if (response.status === 401 && (await refreshAccessToken())) {
        response = await request(accessTokenRef.current);
      }
      if (response.status === 401) {
        if (signingOut.current) {
          throw new Error("Signing out. Please wait for server revocation.");
        }
        clearFacultySession();
        throw new Error("Your faculty session expired. Please sign in again.");
      }
      return response;
    },
    [apiBaseUrl, clearFacultySession, refreshAccessToken],
  );

  useEffect(() => {
    const token = sessionStorage.getItem("visionmark_faculty_token");
    const refreshToken = sessionStorage.getItem(
      "visionmark_faculty_refresh_token",
    );
    const storedUser = sessionStorage.getItem("visionmark_faculty_user");
    try {
      const user: unknown = storedUser ? JSON.parse(storedUser) : null;
      if (
        token &&
        refreshToken &&
        isRecord(user) &&
        user.role === "faculty"
      ) {
        accessTokenRef.current = token;
        refreshTokenRef.current = refreshToken;
        window.setTimeout(() => {
          setAccessToken(token);
          setMustChangePassword(
            isRecord(user) && user.mustChangePassword === true,
          );
        }, 0);
      } else {
        window.setTimeout(clearFacultySession, 0);
      }
    } catch {
      window.setTimeout(clearFacultySession, 0);
    } finally {
      setCheckingSession(false);
    }
  }, [clearFacultySession]);

  const loadActiveSession = useCallback(async () => {
    const response = await apiRequest(
      "/attendance/faculty/sessions/active",
    );
    if (!response.ok) throw new Error(await responseMessage(response));
    const data: unknown = await response.json();
    if (data === null) {
      setSession(null);
      setCode(null);
      setCodeExpiresAt(null);
      return;
    }
    if (
      !isRecord(data) ||
      typeof data.id !== "string" ||
      typeof data.courseName !== "string" ||
      (typeof data.room !== "string" && data.room !== null) ||
      data.status !== "active" ||
      typeof data.timezone !== "string" ||
      typeof data.startsAt !== "string" ||
      typeof data.expiresAt !== "string"
    ) {
      throw new Error("The attendance service returned an invalid session.");
    }
    setSession({
      id: data.id,
      courseName: data.courseName,
      room: data.room,
      status: "active",
      timezone: data.timezone,
      startsAt: data.startsAt,
      expiresAt: data.expiresAt,
      endedAt: typeof data.endedAt === "string" ? data.endedAt : null,
    });
  }, [apiRequest]);

  const loadClaims = useCallback(
    async (sessionId: string) => {
      const response = await apiRequest(
        `/attendance/faculty/sessions/${encodeURIComponent(sessionId)}/claims`,
      );
      if (!response.ok) throw new Error(await responseMessage(response));
      const data: unknown = await response.json();
      if (
        !isRecord(data) ||
        !Array.isArray(data.items) ||
        !data.items.every(
          (item) =>
            isRecord(item) &&
            typeof item.id === "string" &&
            item.status === "pending" &&
            typeof item.submittedAt === "string" &&
            (item.student === null ||
              (isRecord(item.student) &&
                typeof item.student.id === "string" &&
                typeof item.student.fullName === "string" &&
                typeof item.student.email === "string" &&
                (typeof item.student.studentId === "string" ||
                  item.student.studentId === null))),
        )
      ) {
        throw new Error("The attendance service returned invalid check-ins.");
      }
      setClaims(data.items as PendingClaim[]);
    },
    [apiRequest],
  );

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void loadActiveSession().catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load your active attendance session.",
          );
        }
      });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [accessToken, loadActiveSession]);

  useEffect(() => {
    if (!accessToken || !session) return;
    let active = true;
    let timeout: ReturnType<typeof setTimeout>;

    const refreshCode = async () => {
      try {
        const response = await apiRequest(
          `/attendance/faculty/sessions/${encodeURIComponent(session.id)}/code`,
        );
        if (!response.ok) throw new Error(await responseMessage(response));
        const data: unknown = await response.json();
        if (
          !isRecord(data) ||
          typeof data.code !== "string" ||
          !/^\d{8}$/.test(data.code) ||
          typeof data.expiresAt !== "string"
        ) {
          throw new Error("The attendance service returned an invalid code.");
        }
        if (!active) return;
        setCode(data.code);
        setCodeExpiresAt(data.expiresAt);
        setError(null);
        const delay = Math.max(Date.parse(data.expiresAt) - Date.now() + 150, 500);
        timeout = setTimeout(() => void refreshCode(), delay);
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to refresh the teacher code.",
          );
          timeout = setTimeout(() => void refreshCode(), 5000);
        }
      }
    };

    void refreshCode();
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [accessToken, apiRequest, session]);

  useEffect(() => {
    if (!accessToken || !session) return;
    let active = true;
    const refresh = async () => {
      try {
        await loadClaims(session.id);
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to refresh student check-ins.",
          );
        }
      }
    };
    void refresh();
    const interval = setInterval(() => void refresh(), 10_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [accessToken, loadClaims, session]);

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoggingIn(true);
    setError(null);
    try {
      if (!apiBaseUrl) throw new Error("The attendance API is not configured.");
      const response = await fetch(`${apiBaseUrl}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });
      const data: unknown = await response.json();
      if (!response.ok) throw new Error(await responseMessageFromData(data));
      if (
        !isRecord(data) ||
        !isRecord(data.user) ||
        data.user.role !== "faculty" ||
        typeof data.accessToken !== "string" ||
        typeof data.refreshToken !== "string"
      ) {
        throw new Error("Access denied. An active faculty account is required.");
      }
      sessionStorage.setItem(
        "visionmark_faculty_user",
        JSON.stringify(data.user),
      );
      signingOut.current = false;
      saveTokens(data.accessToken, data.refreshToken);
      setMustChangePassword(data.user.mustChangePassword === true);
      setPassword("");
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : "Unable to sign in.",
      );
    } finally {
      setLoggingIn(false);
    }
  };

  const changeTemporaryPassword = async (
    event: FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setError("The new password and confirmation do not match.");
      return;
    }

    setChangingPassword(true);
    setError(null);
    try {
      const response = await apiRequest("/auth/change-password", {
        method: "PATCH",
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      if (!response.ok) throw new Error(await responseMessage(response));

      const data: unknown = await response.json();
      if (
        !isRecord(data) ||
        typeof data.accessToken !== "string" ||
        typeof data.refreshToken !== "string"
      ) {
        throw new Error("The server returned an invalid password-change response.");
      }
      saveTokens(data.accessToken, data.refreshToken);

      const storedUser = sessionStorage.getItem("visionmark_faculty_user");
      const user: unknown = storedUser ? JSON.parse(storedUser) : null;
      if (isRecord(user)) {
        sessionStorage.setItem(
          "visionmark_faculty_user",
          JSON.stringify({ ...user, mustChangePassword: false }),
        );
      }
      setMustChangePassword(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await loadActiveSession();
    } catch (changeError) {
      setError(
        changeError instanceof Error
          ? changeError.message
          : "Unable to update the temporary password.",
      );
    } finally {
      setChangingPassword(false);
    }
  };

  const signOut = async () => {
    signingOut.current = true;
    const pendingRefresh = refreshInProgress.current;
    if (pendingRefresh) await pendingRefresh;

    const refreshToken = refreshTokenRef.current;
    let revocationFailed = false;
    if (refreshToken) {
      try {
        if (!apiBaseUrl) throw new Error("Admin API service is not configured.");
        const response = await fetch(`${apiBaseUrl}/auth/logout`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        });
        if (!response.ok) revocationFailed = true;
      } catch {
        revocationFailed = true;
      }
    }

    clearFacultySession();
    if (revocationFailed) {
      setError(
        "Signed out on this device, but server session revocation could not be confirmed.",
      );
    }
  };

  const startSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await apiRequest("/attendance/faculty/sessions", {
        method: "POST",
        body: JSON.stringify({
          courseName: courseName.trim(),
          room: room.trim() || undefined,
        }),
      });
      if (!response.ok) throw new Error(await responseMessage(response));
      setCourseName("");
      setRoom("");
      await loadActiveSession();
    } catch (startError) {
      setError(
        startError instanceof Error
          ? startError.message
          : "Unable to start attendance.",
      );
    } finally {
      setBusy(false);
    }
  };

  const endSession = async () => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const response = await apiRequest(
        `/attendance/faculty/sessions/${encodeURIComponent(session.id)}/end`,
        { method: "POST" },
      );
      if (!response.ok) throw new Error(await responseMessage(response));
      setSession(null);
      setCode(null);
      setCodeExpiresAt(null);
      setClaims([]);
    } catch (endError) {
      setError(
        endError instanceof Error
          ? endError.message
          : "Unable to end this session.",
      );
    } finally {
      setBusy(false);
    }
  };

  const reviewClaim = async (
    claimId: string,
    decision: "approve" | "reject",
  ) => {
    if (!session) return;
    setReviewingClaimId(claimId);
    setError(null);
    try {
      const response = await apiRequest(
        `/attendance/faculty/sessions/${encodeURIComponent(session.id)}/claims/${encodeURIComponent(claimId)}/review`,
        {
          method: "POST",
          body: JSON.stringify({ decision }),
        },
      );
      if (!response.ok) throw new Error(await responseMessage(response));
      await loadClaims(session.id);
    } catch (reviewError) {
      setError(
        reviewError instanceof Error
          ? reviewError.message
          : "Unable to review this check-in.",
      );
    } finally {
      setReviewingClaimId(null);
    }
  };

  if (checkingSession) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Checking faculty session...
      </main>
    );
  }

  if (!accessToken) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"
        >
          <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">
            Faculty portal
          </p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Teacher attendance
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Sign in with your active faculty account to start and verify a class.
          </p>
          <label className="mt-6 block text-sm font-medium text-slate-700">
            Email
            <input
              required
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5"
            />
          </label>
          <label className="mt-4 block text-sm font-medium text-slate-700">
            Password
            <input
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5"
            />
          </label>
          {error && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loggingIn}
            className="mt-5 w-full rounded-lg bg-[#163765] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
          >
            {loggingIn ? "Signing in..." : "Sign in as faculty"}
          </button>
          <Link
            href="/"
            className="mt-4 block text-center text-sm text-blue-700 hover:underline"
          >
            Administrator sign in
          </Link>
        </form>
      </main>
    );
  }

  if (mustChangePassword) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
        <form
          onSubmit={changeTemporaryPassword}
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"
        >
          <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">
            Password update required
          </p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Set a private password
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Change the one-time password provided by your administrator before
            managing attendance.
          </p>
          <label className="mt-5 block text-sm font-medium text-slate-700">
            Temporary password
            <input
              required
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5"
            />
          </label>
          <label className="mt-4 block text-sm font-medium text-slate-700">
            New password
            <input
              required
              minLength={8}
              maxLength={72}
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5"
            />
          </label>
          <label className="mt-4 block text-sm font-medium text-slate-700">
            Confirm new password
            <input
              required
              minLength={8}
              maxLength={72}
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5"
            />
          </label>
          {error && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={changingPassword}
            className="mt-5 w-full rounded-lg bg-[#163765] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
          >
            {changingPassword ? "Updating..." : "Change password"}
          </button>
          <button
            type="button"
            onClick={signOut}
            className="mt-3 w-full rounded-lg border border-slate-200 px-4 py-3 text-sm text-slate-600"
          >
            Sign out
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f5f7fb]">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4 sm:px-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
            Faculty portal
          </p>
          <h1 className="text-xl font-bold text-slate-900">
            Teacher attendance verification
          </h1>
        </div>
        <button
          type="button"
          onClick={signOut}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
        >
          Sign out
        </button>
      </header>

      <section className="mx-auto grid max-w-5xl gap-6 p-5 sm:p-8">
        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        {session ? (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-emerald-700">
                    Live class session
                  </p>
                  <h2 className="mt-1 text-2xl font-bold text-slate-900">
                    {session.courseName}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {session.room ? `Room ${session.room} · ` : ""}
                    Expires {new Date(session.expiresAt).toLocaleTimeString()}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void endSession()}
                  className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                >
                  End class session
                </button>
              </div>

              <div className="mt-6 rounded-xl bg-[#10264a] px-5 py-7 text-center text-white">
                <p className="text-sm text-blue-100">
                  Current student code · changes every 30 seconds
                </p>
                <p
                  aria-live="polite"
                  className="mt-3 font-mono text-5xl font-bold tracking-[0.3em] sm:text-6xl"
                >
                  {code ?? "--------"}
                </p>
                <p className="mt-3 text-xs text-blue-100">
                  {codeExpiresAt
                    ? `Valid until ${new Date(codeExpiresAt).toLocaleTimeString()}`
                    : "Loading secure code..."}
                </p>
              </div>

              <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                Students who enter this code only create a pending request.
                Verify each student is physically present before approving.
              </p>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Check-ins awaiting your review
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Approving creates the permanent attendance record.
                  </p>
                </div>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-700">
                  {claims.length}
                </span>
              </div>

              {claims.length === 0 ? (
                <p className="mt-6 rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">
                  No student check-ins yet.
                </p>
              ) : (
                <div className="mt-5 divide-y divide-slate-100">
                  {claims.map((claim) => (
                    <article
                      key={claim.id}
                      className="flex flex-wrap items-center justify-between gap-4 py-4"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {claim.student?.fullName ?? "Student unavailable"}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {claim.student?.studentId ?? "No student ID"} ·{" "}
                          {claim.student?.email ?? "—"}
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          Submitted{" "}
                          {new Date(claim.submittedAt).toLocaleTimeString()}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={reviewingClaimId !== null}
                          onClick={() =>
                            void reviewClaim(claim.id, "reject")
                          }
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 disabled:opacity-50"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          disabled={reviewingClaimId !== null}
                          onClick={() =>
                            void reviewClaim(claim.id, "approve")
                          }
                          className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          {reviewingClaimId === claim.id
                            ? "Saving..."
                            : "Approve present"}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : (
          <form
            onSubmit={startSession}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <h2 className="text-xl font-bold text-slate-900">
              Start class attendance
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Starting opens a four-hour session for active students at your
              institution. A rotating code is shown to students; attendance is
              recorded only after you approve each in-person check-in.
            </p>
            <label className="mt-6 block text-sm font-medium text-slate-700">
              Course or class
              <input
                required
                maxLength={120}
                value={courseName}
                onChange={(event) => setCourseName(event.target.value)}
                placeholder="e.g. Database Systems"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5"
              />
            </label>
            <label className="mt-4 block text-sm font-medium text-slate-700">
              Room (optional)
              <input
                maxLength={80}
                value={room}
                onChange={(event) => setRoom(event.target.value)}
                placeholder="e.g. B-204"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5"
              />
            </label>
            <button
              type="submit"
              disabled={busy || courseName.trim().length === 0}
              className="mt-5 rounded-lg bg-[#163765] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Starting..." : "Start attendance session"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}

async function responseMessageFromData(data: unknown): Promise<string> {
  if (isRecord(data) && typeof data.message === "string") {
    return data.message;
  }
  if (
    isRecord(data) &&
    Array.isArray(data.message) &&
    data.message.every((item) => typeof item === "string")
  ) {
    return data.message.join(", ");
  }
  return "Unable to sign in.";
}
