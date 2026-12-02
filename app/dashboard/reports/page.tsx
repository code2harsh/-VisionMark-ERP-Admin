"use client";

import { FormEvent, startTransition, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type AdminStats = {
  totalStudents: number;
  totalFaculty: number;
  pendingApprovals: number;
  totalInstitutions: number;
  totalAdmins: number;
};

type AttendanceRecord = {
  id: string;
  sessionType: string;
  classTitle: string | null;
  attendanceDate: string;
  timestamp: string;
  student: { fullName: string; email: string; studentId: string | null } | null;
  institution: { name: string } | null;
};

type Institution = {
  _id: string;
  name: string;
};

const pageSize = 100;
const exportLimit = 10000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAttendanceRecord(value: unknown): value is AttendanceRecord {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.sessionType === "string" &&
    (typeof value.classTitle === "string" || value.classTitle === null) &&
    typeof value.attendanceDate === "string" &&
    typeof value.timestamp === "string" &&
    (value.student === null ||
      (isRecord(value.student) &&
        typeof value.student.fullName === "string" &&
        typeof value.student.email === "string" &&
        (typeof value.student.studentId === "string" ||
          value.student.studentId === null))) &&
    (value.institution === null ||
      (isRecord(value.institution) &&
        typeof value.institution.name === "string"))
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

function csvCell(value: string | null | undefined): string {
  let safeValue = value ?? "";
  if (/^[=+\-@\t\r]/.test(safeValue)) safeValue = `'${safeValue}`;
  return `"${safeValue.replace(/"/g, '""')}"`;
}

export default function ReportsPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [institutionId, setInstitutionId] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [recordCount, setRecordCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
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
    async (path: string) => {
      if (!token) throw new Error("Administrator session is unavailable.");
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
      if (!apiBaseUrl) throw new Error("Admin API service is not configured.");
      const response = await fetch(`${apiBaseUrl.replace(/\/$/, "")}${path}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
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

  const reportQuery = useCallback(
    (page: number, limit: number) => {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });
      if (fromDate) params.set("fromDate", fromDate);
      if (toDate) params.set("toDate", toDate);
      if (institutionId) params.set("institutionId", institutionId);
      return params.toString();
    },
    [fromDate, institutionId, toDate],
  );

  const loadSummary = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [statsResponse, institutionsResponse, reportResponse] =
        await Promise.all([
          apiRequest("/admin/dashboard/stats"),
          apiRequest("/institutions"),
          apiRequest(`/admin/attendance?${reportQuery(1, 1)}`),
        ]);
      if (!statsResponse.ok) throw new Error(await responseMessage(statsResponse));
      if (!institutionsResponse.ok) {
        throw new Error(await responseMessage(institutionsResponse));
      }
      if (!reportResponse.ok) throw new Error(await responseMessage(reportResponse));

      const [statsData, institutionsData, reportData]: unknown[] =
        await Promise.all([
          statsResponse.json(),
          institutionsResponse.json(),
          reportResponse.json(),
        ]);
      if (
        !isRecord(statsData) ||
        typeof statsData.totalStudents !== "number" ||
        typeof statsData.totalFaculty !== "number" ||
        typeof statsData.pendingApprovals !== "number" ||
        typeof statsData.totalInstitutions !== "number" ||
        typeof statsData.totalAdmins !== "number"
      ) {
        throw new Error("The dashboard service returned invalid statistics.");
      }
      if (
        !Array.isArray(institutionsData) ||
        !institutionsData.every(
          (item) =>
            isRecord(item) &&
            typeof item._id === "string" &&
            typeof item.name === "string",
        )
      ) {
        throw new Error("The institution service returned invalid data.");
      }
      if (
        !isRecord(reportData) ||
        typeof reportData.total !== "number"
      ) {
        throw new Error("The attendance report returned invalid data.");
      }
      setStats(statsData as AdminStats);
      setInstitutions(institutionsData as Institution[]);
      setRecordCount(reportData.total);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load report data.",
      );
    } finally {
      setLoading(false);
    }
  }, [apiRequest, reportQuery, token]);

  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => void loadSummary(), 0);
    return () => window.clearTimeout(timer);
  }, [loadSummary, token]);

  const applyFilters = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (fromDate && toDate && fromDate > toDate) {
      setError("The start date must be on or before the end date.");
      return;
    }
    await loadSummary();
  };

  const downloadAttendance = async () => {
    if (!token) return;
    setExporting(true);
    setError(null);
    try {
      const firstResponse = await apiRequest(
        `/admin/attendance?${reportQuery(1, pageSize)}`,
      );
      if (!firstResponse.ok) {
        throw new Error(await responseMessage(firstResponse));
      }
      const firstPage: unknown = await firstResponse.json();
      if (
        !isRecord(firstPage) ||
        typeof firstPage.total !== "number" ||
        typeof firstPage.totalPages !== "number" ||
        !Array.isArray(firstPage.items) ||
        !firstPage.items.every(isAttendanceRecord)
      ) {
        throw new Error("The attendance report returned invalid data.");
      }
      if (firstPage.total > exportLimit) {
        throw new Error(
          `This export contains more than ${exportLimit} records. Narrow the date range and try again.`,
        );
      }

      const records = [...firstPage.items];
      for (let page = 2; page <= firstPage.totalPages; page += 1) {
        const response = await apiRequest(
          `/admin/attendance?${reportQuery(page, pageSize)}`,
        );
        if (!response.ok) throw new Error(await responseMessage(response));
        const data: unknown = await response.json();
        if (
          !isRecord(data) ||
          !Array.isArray(data.items) ||
          !data.items.every(isAttendanceRecord)
        ) {
          throw new Error("The attendance report returned invalid data.");
        }
        records.push(...data.items);
      }

      if (records.length !== firstPage.total) {
        throw new Error(
          "Attendance changed while the report was being prepared. Refresh and retry the export.",
        );
      }
      const rows = [
        [
          "Institution",
          "Student",
          "Email",
          "Student ID",
          "Attendance date",
          "Recorded at (UTC)",
          "Class",
          "Session type",
        ],
        ...records.map((record) => [
          record.institution?.name ?? "",
          record.student?.fullName ?? "",
          record.student?.email ?? "",
          record.student?.studentId ?? "",
          record.attendanceDate,
          record.timestamp,
          record.classTitle ?? "",
          record.sessionType,
        ]),
      ];
      const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
      const url = URL.createObjectURL(
        new Blob([csv], { type: "text/csv;charset=utf-8" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `visionmark-attendance-${fromDate || "all"}-${toDate || "all"}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (exportError) {
      setError(
        exportError instanceof Error
          ? exportError.message
          : "Unable to export attendance records.",
      );
    } finally {
      setExporting(false);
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
            Reports and exports
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadSummary()}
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

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Students", stats?.totalStudents],
            ["Faculty", stats?.totalFaculty],
            ["Pending approvals", stats?.pendingApprovals],
            ["Institutions", stats?.totalInstitutions],
          ].map(([label, count]) => (
            <article
              key={label}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-3 text-3xl font-bold text-slate-900">
                {typeof count === "number" ? count : loading ? "..." : "—"}
              </p>
            </article>
          ))}
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-slate-900">Attendance report</h2>
          <p className="mt-1 text-sm text-slate-500">
            Export server-recorded attendance, scoped to your account permissions.
          </p>
          <form
            onSubmit={applyFilters}
            className="mt-5 flex flex-wrap items-end gap-3"
          >
            {institutions.length > 1 && (
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">
                  Institution
                </span>
                <select
                  value={institutionId}
                  onChange={(event) => setInstitutionId(event.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"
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
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">
                From date
              </span>
              <input
                type="date"
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">
                To date
              </span>
              <input
                type="date"
                value={toDate}
                onChange={(event) => setToDate(event.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
              />
            </label>
            <button
              type="submit"
              className="rounded-lg bg-[#163765] px-4 py-2.5 text-sm font-semibold text-white"
            >
              Apply filters
            </button>
            <button
              type="button"
              onClick={() => void downloadAttendance()}
              disabled={exporting || recordCount === 0}
              className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50"
            >
              {exporting ? "Preparing CSV..." : "Download CSV"}
            </button>
          </form>
          <p className="mt-4 text-sm text-slate-600">
            {recordCount === null
              ? "Attendance count unavailable"
              : `${recordCount} matching record${recordCount === 1 ? "" : "s"}`}
          </p>
        </section>
      </section>
    </main>
  );
}
