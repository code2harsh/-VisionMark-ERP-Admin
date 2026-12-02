"use client";

import {
  FormEvent,
  startTransition,
  useCallback,
  useEffect,
  useState,
} from "react";
import { useRouter } from "next/navigation";

type Institution = {
  _id: string;
  institutionCode: string;
  name: string;
  type: "school" | "college" | "university" | "other";
  contactEmail: string;
  city?: string;
  status: "pending" | "active" | "suspended" | "inactive";
  subscriptionPlan: string;
  subscriptionStatus: string;
};

type CreatedAdmin = {
  fullName: string;
  email: string;
  temporaryPassword: string;
  institutionName: string;
};

type InstitutionAdmin = {
  _id: string;
  fullName: string;
  email: string;
  status: string;
  institutionId?: string | { _id?: string; name?: string };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isInstitution(value: unknown): value is Institution {
  return (
    isRecord(value) &&
    typeof value._id === "string" &&
    typeof value.institutionCode === "string" &&
    typeof value.name === "string" &&
    typeof value.type === "string" &&
    typeof value.contactEmail === "string" &&
    typeof value.status === "string" &&
    typeof value.subscriptionPlan === "string" &&
    typeof value.subscriptionStatus === "string"
  );
}

function isInstitutionAdmin(value: unknown): value is InstitutionAdmin {
  return (
    isRecord(value) &&
    typeof value._id === "string" &&
    typeof value.fullName === "string" &&
    typeof value.email === "string" &&
    typeof value.status === "string"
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

export default function InstitutionsPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [institutionAdmins, setInstitutionAdmins] = useState<InstitutionAdmin[]>([]);
  const [adminPage, setAdminPage] = useState(1);
  const [adminTotal, setAdminTotal] = useState(0);
  const [adminTotalPages, setAdminTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyInstitution, setBusyInstitution] = useState<string | null>(null);
  const [busyAdmin, setBusyAdmin] = useState<string | null>(null);
  const [institutionCode, setInstitutionCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<Institution["type"]>("college");
  const [contactEmail, setContactEmail] = useState("");
  const [city, setCity] = useState("");
  const [createdAdmin, setCreatedAdmin] = useState<CreatedAdmin | null>(null);
  const [adminInstitutionId, setAdminInstitutionId] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPhone, setAdminPhone] = useState("");
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(
    null,
  );

  useEffect(() => {
    const savedToken = sessionStorage.getItem("visionmark_admin_token");
    const savedUser = sessionStorage.getItem("visionmark_admin_user");
    try {
      const user: unknown = savedUser ? JSON.parse(savedUser) : null;
      if (
        !savedToken ||
        !isRecord(user) ||
        !["admin", "super_admin"].includes(String(user.role))
      ) {
        router.replace("/dashboard");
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

  const loadInstitutions = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
      if (!apiBaseUrl) throw new Error("Admin API service is not configured.");
      const response = await fetch(
        `${apiBaseUrl.replace(/\/$/, "")}/institutions`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (response.status === 401) {
        sessionStorage.removeItem("visionmark_admin_token");
        sessionStorage.removeItem("visionmark_admin_user");
        router.replace("/");
        throw new Error("Your administrator session has expired.");
      }
      if (!response.ok) throw new Error(await responseMessage(response));
      const data: unknown = await response.json();
      if (!Array.isArray(data) || !data.every(isInstitution)) {
        throw new Error("The institution service returned invalid data.");
      }
      setInstitutions(data);

      const adminsResponse = await fetch(
        `${apiBaseUrl.replace(/\/$/, "")}/users/institution-admins?page=${adminPage}&limit=10`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (adminsResponse.status === 401) {
        sessionStorage.removeItem("visionmark_admin_token");
        sessionStorage.removeItem("visionmark_admin_user");
        router.replace("/");
        throw new Error("Your administrator session has expired.");
      }
      if (!adminsResponse.ok) {
        throw new Error(await responseMessage(adminsResponse));
      }
      const adminsData: unknown = await adminsResponse.json();
      if (
        !isRecord(adminsData) ||
        !Array.isArray(adminsData.items) ||
        !adminsData.items.every(isInstitutionAdmin) ||
        typeof adminsData.total !== "number" ||
        typeof adminsData.totalPages !== "number"
      ) {
        throw new Error("The administrator service returned invalid data.");
      }
      setInstitutionAdmins(adminsData.items);
      setAdminTotal(adminsData.total);
      setAdminTotalPages(Math.max(1, adminsData.totalPages));
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load institutions.",
      );
    } finally {
      setLoading(false);
    }
  }, [adminPage, router, token]);

  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => {
      void loadInstitutions();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadInstitutions, token]);

  const createInstitution = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token) return;
    setCreating(true);
    setError(null);
    try {
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
      if (!apiBaseUrl) throw new Error("Admin API service is not configured.");
      const response = await fetch(
        `${apiBaseUrl.replace(/\/$/, "")}/institutions`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            institutionCode: institutionCode.trim(),
            name: name.trim(),
            type,
            contactEmail: contactEmail.trim().toLowerCase(),
            city: city.trim() || undefined,
          }),
        },
      );
      if (!response.ok) throw new Error(await responseMessage(response));
      setInstitutionCode("");
      setName("");
      setContactEmail("");
      setCity("");
      await loadInstitutions();
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Unable to create the institution.",
      );
    } finally {
      setCreating(false);
    }
  };

  const updateStatus = async (institution: Institution) => {
    if (!token) return;
    const status = institution.status === "active" ? "suspended" : "active";
    setBusyInstitution(institution._id);
    setError(null);
    try {
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
      if (!apiBaseUrl) throw new Error("Admin API service is not configured.");
      const response = await fetch(
        `${apiBaseUrl.replace(/\/$/, "")}/institutions/${institution._id}/status`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status }),
        },
      );
      if (!response.ok) throw new Error(await responseMessage(response));
      await loadInstitutions();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Unable to update institution status.",
      );
    } finally {
      setBusyInstitution(null);
    }
  };

  const updateAdminStatus = async (admin: InstitutionAdmin) => {
    if (!token) return;
    const status = admin.status === "active" ? "suspended" : "active";
    setBusyAdmin(admin._id);
    setError(null);
    try {
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
      if (!apiBaseUrl) throw new Error("Admin API service is not configured.");
      const response = await fetch(
        `${apiBaseUrl.replace(/\/$/, "")}/users/${encodeURIComponent(admin._id)}/status`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status }),
        },
      );
      if (response.status === 401) {
        sessionStorage.removeItem("visionmark_admin_token");
        sessionStorage.removeItem("visionmark_admin_user");
        router.replace("/");
        throw new Error("Your administrator session has expired.");
      }
      if (!response.ok) throw new Error(await responseMessage(response));
      await loadInstitutions();
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Unable to update administrator status.",
      );
    } finally {
      setBusyAdmin(null);
    }
  };

  const createInstitutionAdmin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || !adminInstitutionId) return;
    setCreatingAdmin(true);
    setError(null);
    setTemporaryPassword(null);
    try {
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
      if (!apiBaseUrl) throw new Error("Admin API service is not configured.");
      const response = await fetch(
        `${apiBaseUrl.replace(/\/$/, "")}/users/institution-admins`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            fullName: adminName.trim(),
            email: adminEmail.trim().toLowerCase(),
            phone: adminPhone.trim() || undefined,
            institutionId: adminInstitutionId,
          }),
        },
      );
      if (!response.ok) throw new Error(await responseMessage(response));
      const data: unknown = await response.json();
      if (
        !isRecord(data) ||
        !isRecord(data.admin) ||
        typeof data.admin.fullName !== "string" ||
        typeof data.admin.email !== "string" ||
        typeof data.temporaryPassword !== "string"
      ) {
        throw new Error("The administrator service returned invalid credentials.");
      }
      const institution = institutions.find(
        (item) => item._id === adminInstitutionId,
      );
      setCreatedAdmin({
        fullName: data.admin.fullName,
        email: data.admin.email,
        temporaryPassword: data.temporaryPassword,
        institutionName: institution?.name ?? "Selected institution",
      });
      setAdminName("");
      setAdminEmail("");
      setAdminPhone("");
      await loadInstitutions();
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Unable to create the institution administrator.",
      );
    } finally {
      setCreatingAdmin(false);
    }
  };

  const copyPassword = async () => {
    if (!createdAdmin) return;
    try {
      await navigator.clipboard.writeText(createdAdmin.temporaryPassword);
      setTemporaryPassword("Temporary password copied.");
    } catch {
      setTemporaryPassword("Copy failed; select and copy it manually.");
    }
  };

  if (checkingAuth || !token) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Verifying platform administrator access...
      </main>
    );
  }

  const activeInstitutions = institutions.filter(
    (institution) => institution.status === "active",
  );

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
            Institution management
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadInstitutions()}
          disabled={loading}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 disabled:opacity-50"
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </header>

      <section className="mx-auto grid max-w-7xl gap-6 p-5 sm:p-8 xl:grid-cols-[1.2fr_0.8fr]">
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 xl:col-span-2"
          >
            {error}
          </p>
        )}

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-900">Institutions</h2>
              <p className="mt-1 text-sm text-slate-500">
                {institutions.length} registered
              </p>
            </div>
          </div>
          {loading && institutions.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              Loading institutions...
            </p>
          ) : institutions.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              No institutions found. Create the first institution to get started.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="px-3 py-3">Institution</th>
                    <th className="px-3 py-3">Type</th>
                    <th className="px-3 py-3">Plan</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {institutions.map((institution) => (
                    <tr
                      key={institution._id}
                      className="border-b border-slate-100 last:border-0"
                    >
                      <td className="px-3 py-4">
                        <p className="font-medium text-slate-800">
                          {institution.name}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {institution.institutionCode} · {institution.contactEmail}
                        </p>
                      </td>
                      <td className="px-3 py-4 capitalize text-slate-600">
                        {institution.type}
                        {institution.city ? ` · ${institution.city}` : ""}
                      </td>
                      <td className="px-3 py-4 capitalize text-slate-600">
                        {institution.subscriptionPlan}
                        <p className="text-xs text-slate-400">
                          {institution.subscriptionStatus}
                        </p>
                      </td>
                      <td className="px-3 py-4 capitalize text-slate-600">
                        {institution.status}
                      </td>
                      <td className="px-3 py-4">
                        <button
                          type="button"
                          disabled={
                            busyInstitution === institution._id ||
                            institution.status === "pending"
                          }
                          onClick={() => void updateStatus(institution)}
                          className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-40"
                        >
                          {busyInstitution === institution._id
                            ? "Saving..."
                            : institution.status === "active"
                              ? "Suspend"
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

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-2">
          <div className="mb-5">
            <h2 className="font-semibold text-slate-900">
              Institution administrators
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Showing {institutionAdmins.length} of {adminTotal} provisioned
              administrator{adminTotal === 1 ? "" : "s"}
            </p>
          </div>
          {institutionAdmins.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No institution administrators found.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="px-3 py-3">Administrator</th>
                    <th className="px-3 py-3">Institution</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {institutionAdmins.map((admin) => {
                    const institution =
                      typeof admin.institutionId === "object"
                        ? admin.institutionId.name
                        : institutions.find(
                            (item) => item._id === admin.institutionId,
                          )?.name;
                    return (
                      <tr
                        key={admin._id}
                        className="border-b border-slate-100 last:border-0"
                      >
                        <td className="px-3 py-4">
                          <p className="font-medium text-slate-800">
                            {admin.fullName}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {admin.email}
                          </p>
                        </td>
                        <td className="px-3 py-4 text-slate-600">
                          {institution ?? "Institution unavailable"}
                        </td>
                        <td className="px-3 py-4 capitalize text-slate-600">
                          {admin.status}
                        </td>
                        <td className="px-3 py-4">
                          <button
                            type="button"
                            disabled={busyAdmin === admin._id}
                            onClick={() => void updateAdminStatus(admin)}
                            className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50"
                          >
                            {busyAdmin === admin._id
                              ? "Saving..."
                              : admin.status === "active"
                                ? "Suspend"
                                : "Reactivate"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {adminTotalPages > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-500">
                Page {adminPage} of {adminTotalPages}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={adminPage <= 1 || loading}
                  onClick={() => setAdminPage((page) => page - 1)}
                  className="rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-700 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={adminPage >= adminTotalPages || loading}
                  onClick={() => setAdminPage((page) => page + 1)}
                  className="rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-700 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>

        <div className="space-y-6">
          <form
            onSubmit={createInstitution}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="font-semibold text-slate-900">Add an institution</h2>
            <div className="mt-4 grid gap-3">
              <input
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Institution name"
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  required
                  value={institutionCode}
                  onChange={(event) => setInstitutionCode(event.target.value)}
                  placeholder="Institution code"
                  className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
                />
                <select
                  value={type}
                  onChange={(event) =>
                    setType(event.target.value as Institution["type"])
                  }
                  className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
                >
                  <option value="school">School</option>
                  <option value="college">College</option>
                  <option value="university">University</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <input
                type="email"
                required
                value={contactEmail}
                onChange={(event) => setContactEmail(event.target.value)}
                placeholder="Contact email"
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
              />
              <input
                value={city}
                onChange={(event) => setCity(event.target.value)}
                placeholder="City (optional)"
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={creating}
              className="mt-4 rounded-lg bg-[#163765] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {creating ? "Creating..." : "Create institution"}
            </button>
          </form>

          <form
            onSubmit={createInstitutionAdmin}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="font-semibold text-slate-900">
              Create an institution administrator
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              A temporary password is shown once and must be changed at first sign-in.
            </p>
            <div className="mt-4 grid gap-3">
              <select
                required
                value={adminInstitutionId}
                onChange={(event) => setAdminInstitutionId(event.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
              >
                <option value="">Select an active institution</option>
                {activeInstitutions.map((institution) => (
                  <option key={institution._id} value={institution._id}>
                    {institution.name}
                  </option>
                ))}
              </select>
              <input
                required
                value={adminName}
                onChange={(event) => setAdminName(event.target.value)}
                placeholder="Administrator full name"
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
              />
              <input
                type="email"
                required
                value={adminEmail}
                onChange={(event) => setAdminEmail(event.target.value)}
                placeholder="Administrator email"
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
              />
              <input
                value={adminPhone}
                onChange={(event) => setAdminPhone(event.target.value)}
                placeholder="Phone (optional)"
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={creatingAdmin || activeInstitutions.length === 0}
              className="mt-4 rounded-lg bg-[#163765] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {creatingAdmin ? "Creating..." : "Create administrator"}
            </button>
          </form>
        </div>

        {createdAdmin && (
          <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 xl:col-span-2">
            <h2 className="font-semibold text-emerald-900">
              Administrator created for {createdAdmin.institutionName}
            </h2>
            <p className="mt-2 text-sm text-emerald-800">
              {createdAdmin.fullName} · {createdAdmin.email}
            </p>
            <p className="mt-3 text-sm text-emerald-900">
              Temporary password:{" "}
              <code className="rounded bg-white px-2 py-1 font-mono">
                {createdAdmin.temporaryPassword}
              </code>
            </p>
            <button
              type="button"
              onClick={() => void copyPassword()}
              className="mt-3 rounded-md border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900"
            >
              Copy temporary password
            </button>
            {temporaryPassword && (
              <p role="status" className="mt-2 text-xs text-emerald-800">
                {temporaryPassword}
              </p>
            )}
          </section>
        )}
      </section>
    </main>
  );
}
