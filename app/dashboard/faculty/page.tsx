"use client";

import { FormEvent, startTransition, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Institution = {
  _id: string;
  name: string;
  status: string;
};

type CreatedFaculty = {
  fullName: string;
  email: string;
  temporaryPassword: string;
};

type FacultyRecord = {
  _id: string;
  fullName: string;
  email: string;
  phone?: string;
  status: string;
  institutionId: { name: string } | string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function responseError(response: Response): Promise<string> {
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

export default function FacultyManagementPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [loadingInstitutions, setLoadingInstitutions] = useState(false);
  const [institutionsError, setInstitutionsError] = useState<string | null>(
    null,
  );
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [institutionId, setInstitutionId] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdFaculty, setCreatedFaculty] = useState<CreatedFaculty | null>(
    null,
  );
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [faculty, setFaculty] = useState<FacultyRecord[]>([]);
  const [facultyPage, setFacultyPage] = useState(1);
  const [facultyTotal, setFacultyTotal] = useState(0);
  const [loadingFaculty, setLoadingFaculty] = useState(false);
  const [busyFacultyId, setBusyFacultyId] = useState<string | null>(null);

  useEffect(() => {
    const storedToken = sessionStorage.getItem("visionmark_admin_token");
    const storedUser = sessionStorage.getItem("visionmark_admin_user");
    if (!storedToken || !storedUser) {
      router.replace("/");
      return;
    }

    try {
      const user: unknown = JSON.parse(storedUser);
      if (
        !isRecord(user) ||
        !["admin", "super_admin", "institution_admin"].includes(
          String(user.role),
        )
      ) {
        sessionStorage.removeItem("visionmark_admin_token");
        sessionStorage.removeItem("visionmark_admin_user");
        router.replace("/");
        return;
      }
      if (user.mustChangePassword === true) {
        router.replace("/admin/change-password");
        return;
      }

      startTransition(() => {
        setToken(storedToken);
        setCheckingAuth(false);
      });
    } catch {
      sessionStorage.removeItem("visionmark_admin_token");
      sessionStorage.removeItem("visionmark_admin_user");
      router.replace("/");
    }
  }, [router]);

  const apiRequest = useCallback(
    async (path: string, init: RequestInit = {}) => {
      if (!token) throw new Error("Administrator session is unavailable.");
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
      if (!apiBaseUrl) throw new Error("Admin API service is not configured.");

      const headers = new Headers(init.headers);
      headers.set("Authorization", `Bearer ${token}`);
      if (init.body) headers.set("Content-Type", "application/json");
      const response = await fetch(
        `${apiBaseUrl.replace(/\/$/, "")}${path}`,
        { ...init, headers },
      );

      if (response.status === 401) {
        sessionStorage.removeItem("visionmark_admin_token");
        sessionStorage.removeItem("visionmark_admin_user");
        router.replace("/");
        throw new Error("Your administrator session has expired.");
      }
      return response;
    },
    [router, token],
  );

  const loadInstitutions = useCallback(async () => {
    setLoadingInstitutions(true);
    setInstitutionsError(null);
    try {
      const response = await apiRequest("/institutions");
      if (!response.ok) throw new Error(await responseError(response));
      const data: unknown = await response.json();
      if (
        !Array.isArray(data) ||
        !data.every(
          (item) =>
            isRecord(item) &&
            typeof item._id === "string" &&
            typeof item.name === "string" &&
            typeof item.status === "string",
        )
      ) {
        throw new Error("The institution service returned invalid data.");
      }
      const activeInstitutions = data.filter(
        (institution) => institution.status === "active",
      ) as Institution[];
      setInstitutions(activeInstitutions);
      if (activeInstitutions.length > 0) {
        setInstitutionId((current) =>
          activeInstitutions.some((institution) => institution._id === current)
            ? current
            : activeInstitutions[0]._id,
        );
      }
    } catch (loadError) {
      setInstitutionsError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load institutions.",
      );
    } finally {
      setLoadingInstitutions(false);
    }
  }, [apiRequest]);

  const loadFaculty = useCallback(async () => {
    if (!token) return;
    setLoadingFaculty(true);
    try {
      const params = new URLSearchParams({
        page: String(facultyPage),
        limit: "10",
      });
      if (institutionId) params.set("institutionId", institutionId);
      const response = await apiRequest(`/users/faculty?${params}`);
      if (!response.ok) throw new Error(await responseError(response));
      const data: unknown = await response.json();
      if (
        !isRecord(data) ||
        !Array.isArray(data.items) ||
        typeof data.total !== "number" ||
        !data.items.every(
          (item) =>
            isRecord(item) &&
            typeof item._id === "string" &&
            typeof item.fullName === "string" &&
            typeof item.email === "string" &&
            typeof item.status === "string" &&
            (typeof item.institutionId === "string" ||
              (isRecord(item.institutionId) &&
                typeof item.institutionId.name === "string")),
        )
      ) {
        throw new Error("The faculty service returned invalid data.");
      }
      setFaculty(data.items as FacultyRecord[]);
      setFacultyTotal(data.total);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load faculty accounts.",
      );
    } finally {
      setLoadingFaculty(false);
    }
  }, [apiRequest, facultyPage, institutionId, token]);

  useEffect(() => {
    if (token) {
      const timer = window.setTimeout(() => void loadInstitutions(), 0);
      return () => window.clearTimeout(timer);
    }
  }, [loadInstitutions, token]);

  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => void loadFaculty(), 0);
    return () => window.clearTimeout(timer);
  }, [loadFaculty, token]);

  const createFaculty = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreating(true);
    setError(null);
    setCreatedFaculty(null);
    setCopyMessage(null);
    try {
      const response = await apiRequest("/users/faculty", {
        method: "POST",
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim() || undefined,
          institutionId,
        }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      const data: unknown = await response.json();
      if (
        !isRecord(data) ||
        !isRecord(data.faculty) ||
        typeof data.faculty.fullName !== "string" ||
        typeof data.faculty.email !== "string" ||
        typeof data.temporaryPassword !== "string"
      ) {
        throw new Error("The faculty service returned invalid credentials.");
      }

      setCreatedFaculty({
        fullName: data.faculty.fullName,
        email: data.faculty.email,
        temporaryPassword: data.temporaryPassword,
      });
      setFullName("");
      setEmail("");
      setPhone("");
      await loadFaculty();
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Unable to create the faculty account.",
      );
    } finally {
      setCreating(false);
    }
  };

  const copyTemporaryPassword = async () => {
    if (!createdFaculty) return;
    try {
      await navigator.clipboard.writeText(createdFaculty.temporaryPassword);
      setCopyMessage("Temporary password copied.");
    } catch {
      setCopyMessage("Copy failed. Select and copy the password manually.");
    }
  };

  const updateFacultyStatus = async (member: FacultyRecord) => {
    setBusyFacultyId(member._id);
    setError(null);
    try {
      const response = await apiRequest(`/users/${member._id}/status`, {
        method: "PATCH",
        body: JSON.stringify({
          status: member.status === "active" ? "suspended" : "active",
        }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      await loadFaculty();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Unable to update faculty status.",
      );
    } finally {
      setBusyFacultyId(null);
    }
  };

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
            Faculty accounts
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            sessionStorage.removeItem("visionmark_admin_token");
            sessionStorage.removeItem("visionmark_admin_user");
            router.replace("/");
          }}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
        >
          Sign out
        </button>
      </header>

      <section className="mx-auto max-w-3xl p-5 sm:p-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-lg font-bold text-slate-900">
            Create a faculty login
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Faculty receive access only to attendance sessions they start.
            Their one-time password must be changed before using the faculty
            portal.
          </p>

          {institutionsError && (
            <div
              role="alert"
              className="mt-5 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              <span>{institutionsError}</span>
              <button
                type="button"
                onClick={() => void loadInstitutions()}
                className="font-semibold underline"
              >
                Retry
              </button>
            </div>
          )}

          <form onSubmit={createFaculty} className="mt-6 grid gap-4">
            <label className="text-sm font-medium text-slate-700">
              Full name
              <input
                required
                minLength={2}
                maxLength={100}
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5"
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Email
              <input
                required
                type="email"
                maxLength={150}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5"
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Phone (optional)
              <input
                maxLength={20}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5"
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Institution
              <select
                required
                value={institutionId}
                onChange={(event) => setInstitutionId(event.target.value)}
                disabled={loadingInstitutions || institutions.length === 0}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
              >
                {institutions.length === 0 ? (
                  <option value="">
                    {loadingInstitutions
                      ? "Loading institutions..."
                      : "No active institutions"}
                  </option>
                ) : (
                  institutions.map((institution) => (
                    <option key={institution._id} value={institution._id}>
                      {institution.name}
                    </option>
                  ))
                )}
              </select>
            </label>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={
                creating || loadingInstitutions || institutions.length === 0
              }
              className="rounded-lg bg-[#163765] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
            >
              {creating ? "Creating account..." : "Create faculty account"}
            </button>
          </form>

          {createdFaculty && (
            <section className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <h3 className="font-semibold text-emerald-900">
                Faculty account created
              </h3>
              <p className="mt-2 text-sm text-emerald-900">
                {createdFaculty.fullName} · {createdFaculty.email}
              </p>
              <p className="mt-3 text-xs text-emerald-800">
                Show this one-time password to the faculty member through a
                private channel. It will not be shown again.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <code className="rounded-lg border border-emerald-200 bg-white px-3 py-2 font-mono text-sm">
                  {createdFaculty.temporaryPassword}
                </code>
                <button
                  type="button"
                  onClick={() => void copyTemporaryPassword()}
                  className="rounded-lg border border-emerald-300 px-3 py-2 text-sm font-medium text-emerald-900"
                >
                  Copy
                </button>
              </div>
              {copyMessage && (
                <p className="mt-2 text-xs text-emerald-800">{copyMessage}</p>
              )}
            </section>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-8 sm:px-8">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-semibold text-slate-900">Faculty directory</h2>
              <p className="mt-1 text-sm text-slate-500">
                {facultyTotal} account{facultyTotal === 1 ? "" : "s"} in this selection
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadFaculty()}
              disabled={loadingFaculty}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 disabled:opacity-50"
            >
              {loadingFaculty ? "Refreshing..." : "Refresh"}
            </button>
          </div>
          {loadingFaculty && faculty.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              Loading faculty...
            </p>
          ) : faculty.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              No faculty accounts found.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[650px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="px-5 py-3">Faculty member</th>
                    <th className="px-5 py-3">Institution</th>
                    <th className="px-5 py-3">Phone</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {faculty.map((member) => (
                    <tr key={member._id} className="border-b border-slate-100 last:border-0">
                      <td className="px-5 py-4">
                        <p className="font-medium text-slate-800">{member.fullName}</p>
                        <p className="mt-1 text-xs text-slate-500">{member.email}</p>
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {typeof member.institutionId === "string"
                          ? "Institution"
                          : member.institutionId.name}
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {member.phone || "—"}
                      </td>
                      <td className="px-5 py-4 capitalize text-slate-600">
                        {member.status}
                      </td>
                      <td className="px-5 py-4">
                        <button
                          type="button"
                          disabled={busyFacultyId === member._id}
                          onClick={() => void updateFacultyStatus(member)}
                          className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50"
                        >
                          {busyFacultyId === member._id
                            ? "Saving..."
                            : member.status === "active"
                              ? "Suspend"
                              : "Reactivate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {facultyTotal > 10 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4">
              <p className="text-xs text-slate-500">
                Page {facultyPage} of {Math.ceil(facultyTotal / 10)}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setFacultyPage((page) => Math.max(1, page - 1))}
                  disabled={facultyPage === 1 || loadingFaculty}
                  className="rounded-md border border-slate-200 px-3 py-1.5 text-xs disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => setFacultyPage((page) => page + 1)}
                  disabled={
                    facultyPage >= Math.ceil(facultyTotal / 10) ||
                    loadingFaculty
                  }
                  className="rounded-md border border-slate-200 px-3 py-1.5 text-xs disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
