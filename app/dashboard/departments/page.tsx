"use client";

import { FormEvent, startTransition, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Institution = {
  _id: string;
  name: string;
  institutionCode: string;
};

type Department = {
  _id: string;
  name: string;
  code: string;
  status: "active" | "inactive";
  institutionId: Institution | string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isDepartment(value: unknown): value is Department {
  return (
    isRecord(value) &&
    typeof value._id === "string" &&
    typeof value.name === "string" &&
    typeof value.code === "string" &&
    (value.status === "active" || value.status === "inactive") &&
    (typeof value.institutionId === "string" ||
      (isRecord(value.institutionId) &&
        typeof value.institutionId._id === "string" &&
        typeof value.institutionId.name === "string" &&
        typeof value.institutionId.institutionCode === "string"))
  );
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

export default function DepartmentsPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [institutionId, setInstitutionId] = useState("");
  const [departments, setDepartments] = useState<Department[]>([]);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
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

  const apiRequest = useCallback(
    async (path: string, init?: RequestInit) => {
      if (!token) throw new Error("Administrator session is unavailable.");
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
      if (!apiBaseUrl) throw new Error("Admin API service is not configured.");
      const headers = new Headers(init?.headers);
      headers.set("Authorization", `Bearer ${token}`);
      if (init?.body) headers.set("Content-Type", "application/json");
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

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [institutionResponse, departmentResponse] = await Promise.all([
        apiRequest("/institutions"),
        apiRequest(
          `/departments${institutionId ? `?institutionId=${encodeURIComponent(institutionId)}` : ""}`,
        ),
      ]);
      if (!institutionResponse.ok) {
        throw new Error(await responseMessage(institutionResponse));
      }
      if (!departmentResponse.ok) {
        throw new Error(await responseMessage(departmentResponse));
      }
      const [institutionData, departmentData]: unknown[] = await Promise.all([
        institutionResponse.json(),
        departmentResponse.json(),
      ]);
      if (
        !Array.isArray(institutionData) ||
        !institutionData.every(
          (item) =>
            isRecord(item) &&
            typeof item._id === "string" &&
            typeof item.name === "string" &&
            typeof item.institutionCode === "string",
        )
      ) {
        throw new Error("The institution service returned invalid data.");
      }
      if (!Array.isArray(departmentData) || !departmentData.every(isDepartment)) {
        throw new Error("The department service returned invalid data.");
      }
      const availableInstitutions = institutionData as Institution[];
      setInstitutions(availableInstitutions);
      if (
        !institutionId &&
        availableInstitutions.length === 1
      ) {
        setInstitutionId(availableInstitutions[0]._id);
      }
      setDepartments(departmentData);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load academic departments.",
      );
    } finally {
      setLoading(false);
    }
  }, [apiRequest, institutionId, token]);

  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(timer);
  }, [loadData, token]);

  const createDepartment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!institutionId && institutions.length !== 1) {
      setError("Select an institution before creating a department.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await apiRequest("/departments", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          code: code.trim().toUpperCase(),
          institutionId: institutionId || institutions[0]?._id,
        }),
      });
      if (!response.ok) throw new Error(await responseMessage(response));
      setName("");
      setCode("");
      await loadData();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to create the department.",
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (department: Department) => {
    setBusyId(department._id);
    setError(null);
    try {
      const response = await apiRequest(`/departments/${department._id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: department.status === "active" ? "inactive" : "active",
        }),
      });
      if (!response.ok) throw new Error(await responseMessage(response));
      await loadData();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Unable to update department status.",
      );
    } finally {
      setBusyId(null);
    }
  };

  if (checkingAuth || !token) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Verifying administrator access...
      </main>
    );
  }

  const institutionName = (department: Department) =>
    typeof department.institutionId === "string"
      ? "Institution"
      : department.institutionId.name;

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
            Departments and academic structure
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 disabled:opacity-50"
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </header>

      <section className="mx-auto max-w-6xl space-y-6 p-5 sm:p-8">
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}
        {institutions.length > 1 && (
          <label className="block max-w-sm text-sm font-medium text-slate-700">
            Institution
            <select
              value={institutionId}
              onChange={(event) => setInstitutionId(event.target.value)}
              className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5"
            >
              <option value="">All institutions</option>
              {institutions.map((institution) => (
                <option key={institution._id} value={institution._id}>
                  {institution.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <form
          onSubmit={createDepartment}
          className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-[1fr_0.6fr_auto]"
        >
          <input
            required
            minLength={2}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Department name"
            className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
          />
          <input
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="Department code"
            className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm uppercase"
          />
          <button
            type="submit"
            disabled={saving || institutions.length === 0}
            className="rounded-lg bg-[#163765] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saving ? "Saving..." : "Add department"}
          </button>
        </form>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="font-semibold text-slate-900">Departments</h2>
            <p className="mt-1 text-sm text-slate-500">
              Department codes are unique within each institution.
            </p>
          </div>
          {loading && departments.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              Loading departments...
            </p>
          ) : departments.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              No departments found for this selection.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="px-5 py-3">Department</th>
                    <th className="px-5 py-3">Institution</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {departments.map((department) => (
                    <tr key={department._id} className="border-b border-slate-100 last:border-0">
                      <td className="px-5 py-4">
                        <p className="font-medium text-slate-800">{department.name}</p>
                        <p className="mt-1 text-xs text-slate-500">{department.code}</p>
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {institutionName(department)}
                      </td>
                      <td className="px-5 py-4 capitalize text-slate-600">
                        {department.status}
                      </td>
                      <td className="px-5 py-4">
                        <button
                          type="button"
                          disabled={busyId === department._id}
                          onClick={() => void toggleStatus(department)}
                          className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50"
                        >
                          {busyId === department._id
                            ? "Saving..."
                            : department.status === "active"
                              ? "Deactivate"
                              : "Activate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
