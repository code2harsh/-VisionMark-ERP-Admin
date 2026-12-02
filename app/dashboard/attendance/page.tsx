"use client";

import { useRouter } from "next/navigation";
import {
  FormEvent,
  startTransition,
  useCallback,
  useEffect,
  useState,
} from "react";

type AttendanceRecord = {
  id: string;
  sessionId: string;
  sessionType: "daily" | "class";
  classTitle?: string | null;
  attendanceDate: string;
  timezone: string;
  timestamp: string;
  student: {
    id: string;
    fullName: string;
    email: string;
    studentId: string | null;
  } | null;
  institution: { id: string; name: string } | null;
};

type AttendancePage = {
  items: AttendanceRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAttendanceRecord(value: unknown): value is AttendanceRecord {
  if (!isRecord(value)) return false;
  const student = value.student;
  const institution = value.institution;
  return (
    typeof value.id === "string" &&
    typeof value.sessionId === "string" &&
    (value.sessionType === "daily" || value.sessionType === "class") &&
    (value.classTitle === undefined ||
      value.classTitle === null ||
      typeof value.classTitle === "string") &&
    typeof value.attendanceDate === "string" &&
    typeof value.timezone === "string" &&
    typeof value.timestamp === "string" &&
    !Number.isNaN(Date.parse(value.timestamp)) &&
    (student === null ||
      (isRecord(student) &&
        typeof student.id === "string" &&
        typeof student.fullName === "string" &&
        typeof student.email === "string" &&
        (typeof student.studentId === "string" || student.studentId === null))) &&
    (institution === null ||
      (isRecord(institution) &&
        typeof institution.id === "string" &&
        typeof institution.name === "string"))
  );
}

function formatTimestamp(value: string): string {
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime())
    ? "—"
    : `${timestamp.toISOString().replace("T", " ").replace("Z", "")} UTC`;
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

export default function AttendanceManagementPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [page, setPage] = useState(1);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [appliedFromDate, setAppliedFromDate] = useState("");
  const [appliedToDate, setAppliedToDate] = useState("");
  const [filterError, setFilterError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const loadAttendance = useCallback(async () => {
    if (!token) return;

    setLoading(true);
    setError(null);
    try {
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
      if (!apiBaseUrl) {
        throw new Error("Admin API service is not configured.");
      }

      const params = new URLSearchParams({
        page: String(page),
        limit: "20",
      });
      if (appliedFromDate) params.set("fromDate", appliedFromDate);
      if (appliedToDate) params.set("toDate", appliedToDate);

      const response = await fetch(
        `${apiBaseUrl.replace(/\/$/, "")}/admin/attendance?${params}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );

      if (response.status === 401) {
        sessionStorage.removeItem("visionmark_admin_token");
        sessionStorage.removeItem("visionmark_admin_user");
        router.replace("/");
        throw new Error("Your administrator session has expired.");
      }
      if (!response.ok) throw new Error(await responseError(response));

      const payload: unknown = await response.json();
      if (
        !isRecord(payload) ||
        !Array.isArray(payload.items) ||
        !payload.items.every(isAttendanceRecord) ||
        typeof payload.total !== "number" ||
        typeof payload.totalPages !== "number"
      ) {
        throw new Error("The attendance service returned invalid data.");
      }

      const data = payload as AttendancePage;
      setRecords(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load attendance records.",
      );
    } finally {
      setLoading(false);
    }
  }, [appliedFromDate, appliedToDate, page, router, token]);

  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => {
      void loadAttendance();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadAttendance, token]);

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (fromDate && toDate && fromDate > toDate) {
      setFilterError("The start date must be on or before the end date.");
      return;
    }

    setFilterError(null);
    setAppliedFromDate(fromDate);
    setAppliedToDate(toDate);
    setPage(1);
  };

  const clearFilters = () => {
    setFromDate("");
    setToDate("");
    setAppliedFromDate("");
    setAppliedToDate("");
    setFilterError(null);
    setPage(1);
  };

  const handleLogout = () => {
    sessionStorage.removeItem("visionmark_admin_token");
    sessionStorage.removeItem("visionmark_admin_user");
    router.replace("/");
  };

  if (checkingAuth || !token) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm text-slate-500">
          Verifying administrator access...
        </p>
      </main>
    );
  }

  const pageCount = Math.max(totalPages, 1);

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
            Attendance Records
          </h1>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
        >
          Sign out
        </button>
      </header>

      <section className="mx-auto max-w-7xl p-5 sm:p-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-slate-500">
              Review server-recorded student attendance by institution-local
              date.
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {total} record{total === 1 ? "" : "s"} found
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAttendance()}
            disabled={loading}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <form
            onSubmit={applyFilters}
            className="mb-5 flex flex-wrap items-end gap-3"
          >
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">
                From date
              </span>
              <input
                type="date"
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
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
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
              />
            </label>
            <button
              type="submit"
              className="rounded-lg bg-[#163765] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#204a83]"
            >
              Apply dates
            </button>
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Clear
            </button>
          </form>

          {filterError && (
            <p
              role="alert"
              className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
            >
              {filterError}
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadAttendance()}
                className="font-semibold underline"
              >
                Retry
              </button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3 font-semibold">Student</th>
                  <th className="px-3 py-3 font-semibold">Student ID</th>
                  <th className="px-3 py-3 font-semibold">Institution</th>
                  <th className="px-3 py-3 font-semibold">Attendance date</th>
                  <th className="px-3 py-3 font-semibold">Recorded at</th>
                  <th className="px-3 py-3 font-semibold">Class / session</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3 py-12 text-center text-slate-500"
                    >
                      Loading attendance records...
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3 py-12 text-center text-slate-500"
                    >
                      Attendance records are unavailable.
                    </td>
                  </tr>
                ) : records.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3 py-14 text-center text-slate-500"
                    >
                      <p className="font-medium text-slate-700">
                        No attendance records found.
                      </p>
                      <p className="mt-1 text-xs">
                        Adjust the date range or check again later.
                      </p>
                    </td>
                  </tr>
                ) : (
                  records.map((record) => (
                    <tr
                      key={record.id}
                      className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"
                    >
                      <td className="px-3 py-4">
                        <p className="font-semibold text-slate-800">
                          {record.student?.fullName ?? "Student unavailable"}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {record.student?.email ?? "—"}
                        </p>
                      </td>
                      <td className="px-3 py-4 text-slate-600">
                        {record.student?.studentId ?? "—"}
                      </td>
                      <td className="px-3 py-4 text-slate-600">
                        {record.institution?.name ?? "Institution unavailable"}
                      </td>
                      <td className="px-3 py-4 text-slate-600">
                        <p>{record.attendanceDate}</p>
                        <p className="mt-1 text-xs text-slate-400">
                          {record.timezone}
                        </p>
                      </td>
                      <td className="px-3 py-4 text-slate-600">
                        {formatTimestamp(record.timestamp)}
                      </td>
                      <td className="px-3 py-4 capitalize text-slate-600">
                        <p>{record.classTitle ?? "—"}</p>
                        <p className="mt-1 text-xs text-slate-400">
                          {record.sessionType}
                        </p>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="text-xs text-slate-500">
              Page {Math.min(page, pageCount)} of {pageCount}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPage((current) => Math.max(current - 1, 1))}
                disabled={page <= 1 || loading}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() =>
                  setPage((current) => Math.min(current + 1, pageCount))
                }
                disabled={page >= pageCount || loading}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </section>
      </section>
    </main>
  );
}
