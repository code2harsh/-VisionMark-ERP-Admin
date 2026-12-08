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
    departmentName?: string | null;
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

type Institution = {
  _id: string;
  name: string;
};

type Department = {
  _id: string;
  name: string;
  code: string;
  status: string;
};

type AttendanceSummary = {
  date: string;
  activeStudents: number;
  present: number;
  absent: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAttendanceSummary(value: unknown): value is AttendanceSummary {
  return (
    isRecord(value) &&
    typeof value.date === "string" &&
    typeof value.activeStudents === "number" &&
    typeof value.present === "number" &&
    typeof value.absent === "number"
  );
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
        (typeof student.studentId === "string" || student.studentId === null) &&
        (student.departmentName === undefined ||
          student.departmentName === null ||
          typeof student.departmentName === "string"))) &&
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
  const [summaryDate, setSummaryDate] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [selectedInstitution, setSelectedInstitution] = useState("");
  const [selectedDepartment, setSelectedDepartment] = useState("");
  const [appliedInstitution, setAppliedInstitution] = useState("");
  const [appliedDepartment, setAppliedDepartment] = useState("");
  const [filterDataError, setFilterDataError] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<AttendanceSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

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
        const now = new Date();
        setSummaryDate(
          `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`,
        );
        setToken(storedToken);
        setCheckingAuth(false);
      });
    } catch {
      sessionStorage.removeItem("visionmark_admin_token");
      sessionStorage.removeItem("visionmark_admin_user");
      router.replace("/");
    }
  }, [router]);

  useEffect(() => {
    if (!token) return;

    const loadInstitutions = async () => {
      try {
        const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
        if (!apiBaseUrl) {
          throw new Error("Admin API service is not configured.");
        }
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
        if (!response.ok) throw new Error(await responseError(response));

        const payload: unknown = await response.json();
        if (
          !Array.isArray(payload) ||
          !payload.every(
            (item) =>
              isRecord(item) &&
              typeof item._id === "string" &&
              typeof item.name === "string",
          )
        ) {
          throw new Error("The institution service returned invalid data.");
        }
        setInstitutions(payload as Institution[]);
        setFilterDataError(null);
      } catch (loadError) {
        setFilterDataError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load institutions.",
        );
      }
    };

    void loadInstitutions();
  }, [router, token]);

  useEffect(() => {
    if (!token || !selectedInstitution) return;

    const loadDepartments = async () => {
      try {
        const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
        if (!apiBaseUrl) {
          throw new Error("Admin API service is not configured.");
        }
        const response = await fetch(
          `${apiBaseUrl.replace(/\/$/, "")}/departments?institutionId=${encodeURIComponent(selectedInstitution)}`,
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
          !Array.isArray(payload) ||
          !payload.every(
            (item) =>
              isRecord(item) &&
              typeof item._id === "string" &&
              typeof item.name === "string" &&
              typeof item.code === "string" &&
              typeof item.status === "string",
          )
        ) {
          throw new Error("The department service returned invalid data.");
        }
        setDepartments(
          (payload as Department[]).filter(
            (department) => department.status === "active",
          ),
        );
        setFilterDataError(null);
      } catch (loadError) {
        setDepartments([]);
        setFilterDataError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load departments.",
        );
      }
    };

    void loadDepartments();
  }, [router, selectedInstitution, token]);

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
      if (appliedInstitution) params.set("institutionId", appliedInstitution);
      if (appliedDepartment) params.set("departmentId", appliedDepartment);
      if (appliedSearch) params.set("search", appliedSearch);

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

      if (!summaryDate) return;
      setSummaryLoading(true);
      setSummaryError(null);
      try {
        const summaryParams = new URLSearchParams({ date: summaryDate });
        if (appliedInstitution) {
          summaryParams.set("institutionId", appliedInstitution);
        }
        if (appliedDepartment) {
          summaryParams.set("departmentId", appliedDepartment);
        }
        if (appliedSearch) summaryParams.set("search", appliedSearch);
        const summaryResponse = await fetch(
          `${apiBaseUrl.replace(/\/$/, "")}/admin/attendance/summary?${summaryParams}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (summaryResponse.status === 401) {
          sessionStorage.removeItem("visionmark_admin_token");
          sessionStorage.removeItem("visionmark_admin_user");
          router.replace("/");
          throw new Error("Your administrator session has expired.");
        }
        if (!summaryResponse.ok) {
          throw new Error(await responseError(summaryResponse));
        }
        const summaryPayload: unknown = await summaryResponse.json();
        if (!isAttendanceSummary(summaryPayload)) {
          throw new Error(
            "The attendance summary service returned invalid data.",
          );
        }
        setSummary(summaryPayload);
      } catch (summaryLoadError) {
        setSummary(null);
        setSummaryError(
          summaryLoadError instanceof Error
            ? summaryLoadError.message
            : "Unable to load the attendance summary.",
        );
      } finally {
        setSummaryLoading(false);
      }
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load attendance records.",
      );
    } finally {
      setLoading(false);
    }
  }, [
    appliedDepartment,
    appliedFromDate,
    appliedInstitution,
    appliedSearch,
    appliedToDate,
    page,
    router,
    summaryDate,
    token,
  ]);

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
    setAppliedSearch(searchInput.trim());
    setAppliedInstitution(selectedInstitution);
    setAppliedDepartment(selectedDepartment);
    setPage(1);
  };

  const clearFilters = () => {
    setFromDate("");
    setToDate("");
    setAppliedFromDate("");
    setAppliedToDate("");
    setSearchInput("");
    setAppliedSearch("");
    setSelectedInstitution("");
    setSelectedDepartment("");
    setAppliedInstitution("");
    setAppliedDepartment("");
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

        <section
          aria-label="Attendance summary"
          className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <label className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <span className="text-xs font-medium text-slate-500">
              Summary date
            </span>
            <input
              type="date"
              value={summaryDate}
              onChange={(event) => setSummaryDate(event.target.value)}
              className="mt-2 block w-full border-0 p-0 text-lg font-bold text-slate-900 outline-none"
            />
          </label>
          {[
            ["Active students", summary?.activeStudents],
            ["Present", summary?.present],
            ["Absent", summary?.absent],
          ].map(([label, count]) => (
            <div
              key={label}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <p className="text-xs font-medium text-slate-500">{label}</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {summaryLoading ? "…" : (count ?? "—")}
              </p>
            </div>
          ))}
          {summaryError && (
            <p
              role="alert"
              className="text-sm text-red-700 sm:col-span-2 lg:col-span-4"
            >
              Summary unavailable: {summaryError}
            </p>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <form
            onSubmit={applyFilters}
            className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          >
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">
                Search student
              </span>
              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Name, email or Student ID"
                className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">
                Institution
              </span>
              <select
                value={selectedInstitution}
                onChange={(event) => {
                  setSelectedInstitution(event.target.value);
                  setSelectedDepartment("");
                  setDepartments([]);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500"
              >
                <option value="">All institutions</option>
                {institutions.map((institution) => (
                  <option key={institution._id} value={institution._id}>
                    {institution.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">
                Department
              </span>
              <select
                value={selectedDepartment}
                disabled={!selectedInstitution || Boolean(filterDataError)}
                onChange={(event) => setSelectedDepartment(event.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 disabled:bg-slate-50"
              >
                <option value="">All departments</option>
                {departments.map((department) => (
                  <option key={department._id} value={department._id}>
                    {department.name} ({department.code})
                  </option>
                ))}
              </select>
            </label>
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
            <div className="flex items-end gap-2">
              <button
                type="submit"
                className="rounded-lg bg-[#163765] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#204a83]"
              >
                Apply filters
              </button>
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Clear
              </button>
            </div>
          </form>

          {filterDataError && (
            <p role="alert" className="mb-4 text-sm text-amber-800">
              Filter options unavailable: {filterDataError}
            </p>
          )}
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
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3 font-semibold">Student</th>
                  <th className="px-3 py-3 font-semibold">Student ID</th>
                  <th className="px-3 py-3 font-semibold">Institution</th>
                  <th className="px-3 py-3 font-semibold">Department</th>
                  <th className="px-3 py-3 font-semibold">Attendance date</th>
                  <th className="px-3 py-3 font-semibold">Recorded at</th>
                  <th className="px-3 py-3 font-semibold">Class / session</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-12 text-center text-slate-500"
                    >
                      Loading attendance records...
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-12 text-center text-slate-500"
                    >
                      Attendance records are unavailable.
                    </td>
                  </tr>
                ) : records.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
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
                        {record.student?.departmentName ?? "Not assigned"}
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
