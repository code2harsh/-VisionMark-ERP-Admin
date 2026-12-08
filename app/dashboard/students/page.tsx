"use client";

import { useRouter } from "next/navigation";
import {
  FormEvent,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

type StudentStatus = "pending" | "active" | "suspended" | "deactivated";
type StatusFilter = "all" | StudentStatus;

type Student = {
  _id?: string;
  id?: string;
  fullName: string;
  email: string;
  studentId?: string;
  phone?: string;
  status: StudentStatus;
  institutionId?: string | { _id?: string; name?: string };
  departmentId?: string | { _id?: string; name?: string; code?: string };
  mustChangePassword?: boolean;
  createdAt?: string;
};

type Institution = {
  _id: string;
  name: string;
  institutionCode?: string;
  status?: string;
};

type Department = {
  _id: string;
  name: string;
  code: string;
  status: string;
};

type StudentPage = {
  items: Student[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

type CreatedStudent = {
  student: Student;
  temporaryPassword: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isStudent(value: unknown): value is Student {
  return (
    isRecord(value) &&
    typeof value.fullName === "string" &&
    typeof value.email === "string" &&
    ["pending", "active", "suspended", "deactivated"].includes(
      String(value.status),
    )
  );
}

function studentId(student: Student): string {
  return student._id ?? student.id ?? "";
}

function institutionId(value: Student["institutionId"]): string | undefined {
  if (typeof value === "string") return value;
  return value?._id;
}

function institutionName(
  student: Student,
  institutions: Institution[],
): string {
  if (typeof student.institutionId === "object") {
    return student.institutionId.name ?? "Unknown institution";
  }

  const id = institutionId(student.institutionId);
  return (
    institutions.find((institution) => institution._id === id)?.name ??
    "Not assigned"
  );
}

function departmentName(student: Student): string {
  if (typeof student.departmentId === "object") {
    return student.departmentId.name ?? student.departmentId.code ?? "Unknown";
  }
  return student.departmentId ? "Assigned" : "Not assigned";
}

function formatDate(value?: string): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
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

function statusStyle(status: StudentStatus): string {
  switch (status) {
    case "pending":
      return "bg-amber-50 text-amber-800";
    case "active":
      return "bg-emerald-50 text-emerald-800";
    case "suspended":
      return "bg-orange-50 text-orange-800";
    case "deactivated":
      return "bg-slate-100 text-slate-700";
  }
}

export default function StudentsPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [departmentError, setDepartmentError] = useState<string | null>(null);
  const [loadingDepartments, setLoadingDepartments] = useState(false);
  const [institutionError, setInstitutionError] = useState<string | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [selectedInstitution, setSelectedInstitution] = useState("");
  const [filtersReady, setFiltersReady] = useState(false);
  const [loadingInstitutions, setLoadingInstitutions] = useState(false);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionStudentId, setActionStudentId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdStudent, setCreatedStudent] = useState<CreatedStudent | null>(
    null,
  );
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [detailStudent, setDetailStudent] = useState<Student | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [newStudent, setNewStudent] = useState({
    fullName: "",
    email: "",
    phone: "",
    institutionId: "",
    departmentId: "",
  });

  const activeInstitutions = useMemo(
    () => institutions.filter((institution) => institution.status === "active"),
    [institutions],
  );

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

      const requestedStatus = new URLSearchParams(window.location.search).get(
        "status",
      );
      const initialStatus =
        requestedStatus &&
        ["pending", "active", "suspended", "deactivated"].includes(
          requestedStatus,
        )
          ? (requestedStatus as StudentStatus)
          : "all";
      startTransition(() => {
        setToken(storedToken);
        setStatus(initialStatus);
        setFiltersReady(true);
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
      if (!apiBaseUrl) {
        throw new Error("Admin API service is not configured.");
      }

      const headers = new Headers(init.headers);
      headers.set("Authorization", `Bearer ${token}`);
      if (init.body && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }

      const response = await fetch(`${apiBaseUrl.replace(/\/$/, "")}${path}`, {
        ...init,
        headers,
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

  const loadInstitutions = useCallback(async () => {
    await Promise.resolve();
    setLoadingInstitutions(true);
    setInstitutionError(null);
    try {
      const response = await apiRequest("/institutions");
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
    } catch (error) {
      setInstitutionError(
        error instanceof Error ? error.message : "Unable to load institutions.",
      );
    } finally {
      setLoadingInstitutions(false);
    }
  }, [apiRequest]);

  const loadDepartments = useCallback(
    async (institutionId: string) => {
      setLoadingDepartments(true);
      setDepartmentError(null);
      setDepartments([]);
      try {
        const response = await apiRequest(
          `/departments?institutionId=${encodeURIComponent(institutionId)}`,
        );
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
      } catch (error) {
        setDepartmentError(
          error instanceof Error
            ? error.message
            : "Unable to load departments.",
        );
      } finally {
        setLoadingDepartments(false);
      }
    },
    [apiRequest],
  );

  const loadStudents = useCallback(async () => {
    await Promise.resolve();
    setLoadingStudents(true);
    setListError(null);

    const params = new URLSearchParams({
      page: String(page),
      limit: "10",
    });
    if (search) params.set("search", search);
    if (status !== "all") params.set("status", status);
    if (selectedInstitution) {
      params.set("institutionId", selectedInstitution);
    }

    try {
      const response = await apiRequest(`/users/students?${params}`);
      if (!response.ok) throw new Error(await responseError(response));

      const payload: unknown = await response.json();
      if (
        !isRecord(payload) ||
        !Array.isArray(payload.items) ||
        !payload.items.every(isStudent) ||
        typeof payload.total !== "number" ||
        typeof payload.totalPages !== "number"
      ) {
        throw new Error("The student service returned invalid data.");
      }

      const data = payload as StudentPage;
      setStudents(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (error) {
      setListError(
        error instanceof Error ? error.message : "Unable to load students.",
      );
    } finally {
      setLoadingStudents(false);
    }
  }, [apiRequest, page, search, selectedInstitution, status]);

  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => {
      void loadInstitutions();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadInstitutions, token]);

  useEffect(() => {
    const debounce = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(debounce);
  }, [searchInput]);

  useEffect(() => {
    if (!token || !filtersReady) return;
    const timer = window.setTimeout(() => {
      void loadStudents();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [filtersReady, loadStudents, token]);

  const reviewApplication = async (
    student: Student,
    decision: "approve" | "reject",
  ) => {
    const id = studentId(student);
    if (!id) {
      setActionError("This student record has no valid identifier.");
      return;
    }

    if (
      decision === "reject" &&
      !window.confirm(`Reject the application from ${student.fullName}?`)
    ) {
      return;
    }

    setActionStudentId(id);
    setActionError(null);
    try {
      const response = await apiRequest(
        `/users/students/${encodeURIComponent(id)}/${decision}`,
        { method: "POST" },
      );
      if (!response.ok) throw new Error(await responseError(response));
      setDetailStudent(null);
      await loadStudents();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Unable to review application.",
      );
    } finally {
      setActionStudentId(null);
    }
  };

  const updateStudentStatus = async (student: Student) => {
    const id = studentId(student);
    if (!id) {
      setActionError("This student record has no valid identifier.");
      return;
    }

    const nextStatus = student.status === "active" ? "suspended" : "active";
    if (
      nextStatus === "suspended" &&
      !window.confirm(`Suspend ${student.fullName}'s account?`)
    ) {
      return;
    }

    setActionStudentId(id);
    setActionError(null);
    try {
      const response = await apiRequest(
        `/users/${encodeURIComponent(id)}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus }),
        },
      );
      if (!response.ok) throw new Error(await responseError(response));
      setDetailStudent((current) =>
        current && studentId(current) === id
          ? { ...current, status: nextStatus }
          : current,
      );
      await loadStudents();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Unable to update student status.",
      );
    } finally {
      setActionStudentId(null);
    }
  };

  const openStudentDetails = async (student: Student) => {
    const id = studentId(student);
    if (!id) {
      setDetailError("This student record has no valid identifier.");
      return;
    }

    setDetailStudent(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const response = await apiRequest(`/users/${encodeURIComponent(id)}`);
      if (!response.ok) throw new Error(await responseError(response));

      const payload: unknown = await response.json();
      if (!isStudent(payload)) {
        throw new Error("The student details service returned invalid data.");
      }
      setDetailStudent(payload);
    } catch (error) {
      setDetailError(
        error instanceof Error
          ? error.message
          : "Unable to load student details.",
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const createStudent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateLoading(true);
    setCreateError(null);

    try {
      const response = await apiRequest("/users/students", {
        method: "POST",
        body: JSON.stringify({
          fullName: newStudent.fullName.trim(),
          email: newStudent.email.trim().toLowerCase(),
          phone: newStudent.phone.trim() || undefined,
          institutionId: newStudent.institutionId,
          departmentId: newStudent.departmentId || undefined,
        }),
      });
      if (!response.ok) throw new Error(await responseError(response));

      const payload: unknown = await response.json();
      if (
        !isRecord(payload) ||
        !isStudent(payload.student) ||
        typeof payload.temporaryPassword !== "string"
      ) {
        throw new Error("The student creation service returned invalid data.");
      }

      setCreatedStudent({
        student: payload.student,
        temporaryPassword: payload.temporaryPassword,
      });
      setNewStudent({
        fullName: "",
        email: "",
        phone: "",
        institutionId: "",
        departmentId: "",
      });
      await loadStudents();
    } catch (error) {
      setCreateError(
        error instanceof Error ? error.message : "Unable to create student.",
      );
    } finally {
      setCreateLoading(false);
    }
  };

  const closeCreateForm = () => {
    setShowCreateForm(false);
    setCreatedStudent(null);
    setCreateError(null);
    setCopyMessage(null);
  };

  const copyCredentials = async () => {
    if (!createdStudent) return;
    try {
      await navigator.clipboard.writeText(
        `Student ID: ${createdStudent.student.studentId ?? "Not assigned"}\nTemporary password: ${createdStudent.temporaryPassword}`,
      );
      setCopyMessage("Credentials copied.");
    } catch {
      setCopyMessage("Copy failed. Select and copy the credentials manually.");
    }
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

  const currentPage = Math.max(totalPages, 1);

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
            Student Management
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
              Review applications and manage institution student accounts.
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {total} student{total === 1 ? "" : "s"} found
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadStudents()}
              disabled={loadingStudents}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {loadingStudents ? "Refreshing..." : "Refresh"}
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatedStudent(null);
                setCreateError(null);
                setDepartments([]);
                setShowCreateForm(true);
                if (newStudent.institutionId) {
                  void loadDepartments(newStudent.institutionId);
                }
              }}
              className="rounded-lg bg-[#163765] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#204a83]"
            >
              Create student
            </button>
          </div>
        </div>

        {actionError && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {actionError}
          </div>
        )}

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-5 grid gap-3 md:grid-cols-[minmax(240px,1fr)_190px_240px]">
            <label className="block">
              <span className="sr-only">Search students</span>
              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search name, email or Student ID"
                className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>

            <label className="block">
              <span className="sr-only">Filter by status</span>
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as StatusFilter);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500"
              >
                <option value="all">All statuses</option>
                <option value="pending">Pending</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="deactivated">Deactivated</option>
              </select>
            </label>

            <label className="block">
              <span className="sr-only">Filter by institution</span>
              <select
                value={selectedInstitution}
                onChange={(event) => {
                  setSelectedInstitution(event.target.value);
                  setPage(1);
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
          </div>

          {institutionError && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
            >
              <span>{institutionError}</span>
              <button
                type="button"
                onClick={() => void loadInstitutions()}
                className="font-semibold underline"
              >
                Retry institutions
              </button>
            </div>
          )}

          {listError && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <span>{listError}</span>
              <button
                type="button"
                onClick={() => void loadStudents()}
                className="font-semibold underline"
              >
                Retry
              </button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-3 font-semibold">Student</th>
                  <th className="px-3 py-3 font-semibold">Student ID</th>
                  <th className="px-3 py-3 font-semibold">Institution</th>
                  <th className="px-3 py-3 font-semibold">Department</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold">Created</th>
                  <th className="px-3 py-3 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {loadingStudents ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-12 text-center text-slate-500"
                    >
                      Loading students...
                    </td>
                  </tr>
                ) : students.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-14 text-center text-slate-500"
                    >
                      <p className="font-medium text-slate-700">
                        No students match these filters.
                      </p>
                      <p className="mt-1 text-xs">
                        Try another search or clear a filter.
                      </p>
                    </td>
                  </tr>
                ) : (
                  students.map((student) => {
                    const id = studentId(student);
                    return (
                      <tr
                        key={id}
                        className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"
                      >
                        <td className="px-3 py-4">
                          <p className="font-semibold text-slate-800">
                            {student.fullName}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {student.email}
                          </p>
                          {student.phone && (
                            <p className="mt-1 text-xs text-slate-400">
                              {student.phone}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-4 text-slate-600">
                          {student.studentId ?? "Not assigned"}
                        </td>
                        <td className="px-3 py-4 text-slate-600">
                          {institutionName(student, institutions)}
                        </td>
                        <td className="px-3 py-4 text-slate-600">
                          {departmentName(student)}
                        </td>
                        <td className="px-3 py-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusStyle(student.status)}`}
                          >
                            {student.status}
                          </span>
                        </td>
                        <td className="px-3 py-4 text-slate-500">
                          {formatDate(student.createdAt)}
                        </td>
                        <td className="px-3 py-4">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => void openStudentDetails(student)}
                              className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white"
                            >
                              Details
                            </button>
                            {student.status === "pending" && (
                              <>
                                <button
                                  type="button"
                                  disabled={actionStudentId === id}
                                  onClick={() =>
                                    void reviewApplication(student, "approve")
                                  }
                                  className="rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={actionStudentId === id}
                                  onClick={() =>
                                    void reviewApplication(student, "reject")
                                  }
                                  className="rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            {student.status !== "pending" && (
                              <button
                                type="button"
                                disabled={actionStudentId === id}
                                onClick={() =>
                                  void updateStudentStatus(student)
                                }
                                className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white disabled:opacity-60"
                              >
                                {actionStudentId === id
                                  ? "Saving..."
                                  : student.status === "active"
                                    ? "Suspend"
                                    : "Reactivate"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="text-xs text-slate-500">
              Page {Math.min(page, currentPage)} of {currentPage}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPage((current) => Math.max(current - 1, 1))}
                disabled={page <= 1 || loadingStudents}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() =>
                  setPage((current) => Math.min(current + 1, currentPage))
                }
                disabled={page >= currentPage || loadingStudents}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </section>
      </section>

      {showCreateForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-student-title"
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2
                  id="create-student-title"
                  className="text-lg font-bold text-slate-900"
                >
                  {createdStudent
                    ? "Student account created"
                    : "Create student"}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {createdStudent
                    ? "Share these credentials securely. The temporary password is shown only once."
                    : "The backend generates a Student ID and temporary password."}
                </p>
              </div>
              <button
                type="button"
                onClick={closeCreateForm}
                aria-label="Close"
                className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            {createdStudent ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm">
                  <p className="font-semibold text-emerald-900">
                    {createdStudent.student.fullName}
                  </p>
                  <p className="mt-1 text-emerald-800">
                    {createdStudent.student.email}
                  </p>
                  <p className="mt-3 text-xs font-medium uppercase text-emerald-700">
                    Student ID
                  </p>
                  <p className="font-mono text-emerald-950">
                    {createdStudent.student.studentId ?? "Not assigned"}
                  </p>
                  <p className="mt-3 text-xs font-medium uppercase text-emerald-700">
                    Temporary password
                  </p>
                  <p className="break-all font-mono text-emerald-950">
                    {createdStudent.temporaryPassword}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyCredentials()}
                  className="w-full rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Copy credentials
                </button>
                {copyMessage && (
                  <p
                    aria-live="polite"
                    className="text-center text-xs text-slate-600"
                  >
                    {copyMessage}
                  </p>
                )}
                <button
                  type="button"
                  onClick={closeCreateForm}
                  className="w-full rounded-lg bg-[#163765] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#204a83]"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={createStudent} className="space-y-4">
                <label className="block text-sm font-medium text-slate-700">
                  Full name
                  <input
                    required
                    minLength={2}
                    maxLength={100}
                    value={newStudent.fullName}
                    onChange={(event) =>
                      setNewStudent((current) => ({
                        ...current,
                        fullName: event.target.value,
                      }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 font-normal outline-none focus:border-blue-500"
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Email
                  <input
                    required
                    type="email"
                    maxLength={150}
                    value={newStudent.email}
                    onChange={(event) =>
                      setNewStudent((current) => ({
                        ...current,
                        email: event.target.value,
                      }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 font-normal outline-none focus:border-blue-500"
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Phone (optional)
                  <input
                    maxLength={20}
                    value={newStudent.phone}
                    onChange={(event) =>
                      setNewStudent((current) => ({
                        ...current,
                        phone: event.target.value,
                      }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 font-normal outline-none focus:border-blue-500"
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Institution
                  <select
                    required
                    value={newStudent.institutionId}
                    onChange={(event) => {
                      const nextInstitutionId = event.target.value;
                      setNewStudent((current) => ({
                        ...current,
                        institutionId: nextInstitutionId,
                        departmentId: "",
                      }));
                      if (nextInstitutionId) {
                        void loadDepartments(nextInstitutionId);
                      } else {
                        setDepartments([]);
                      }
                    }}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500"
                  >
                    <option value="">Select an active institution</option>
                    {activeInstitutions.map((institution) => (
                      <option key={institution._id} value={institution._id}>
                        {institution.name}
                      </option>
                    ))}
                  </select>
                  {loadingInstitutions && (
                    <span className="mt-1 block text-xs text-slate-500">
                      Loading institutions...
                    </span>
                  )}
                  {!loadingInstitutions &&
                    !institutionError &&
                    activeInstitutions.length === 0 && (
                      <span className="mt-1 block text-xs text-amber-700">
                        No active institutions are available.
                      </span>
                    )}
                </label>
                {newStudent.institutionId && (
                  <label className="block text-sm font-medium text-slate-700">
                    Department (optional)
                    <select
                      value={newStudent.departmentId}
                      disabled={loadingDepartments || Boolean(departmentError)}
                      onChange={(event) =>
                        setNewStudent((current) => ({
                          ...current,
                          departmentId: event.target.value,
                        }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 disabled:bg-slate-50"
                    >
                      <option value="">
                        {loadingDepartments
                          ? "Loading departments..."
                          : "No department"}
                      </option>
                      {departments.map((department) => (
                        <option key={department._id} value={department._id}>
                          {department.name} ({department.code})
                        </option>
                      ))}
                    </select>
                    {departmentError && (
                      <span
                        role="alert"
                        className="mt-1 block text-xs text-amber-700"
                      >
                        {departmentError} Student creation can continue without
                        a department.
                      </span>
                    )}
                  </label>
                )}
                {createError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                  >
                    {createError}
                  </p>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeCreateForm}
                    className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      createLoading ||
                      loadingInstitutions ||
                      activeInstitutions.length === 0
                    }
                    className="rounded-lg bg-[#163765] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#204a83] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {createLoading ? "Creating..." : "Create account"}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {(detailLoading || detailError || detailStudent) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="student-details-title"
            className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="mb-5 flex items-start justify-between">
              <h2
                id="student-details-title"
                className="text-lg font-bold text-slate-900"
              >
                Student details
              </h2>
              <button
                type="button"
                onClick={() => {
                  setDetailStudent(null);
                  setDetailError(null);
                }}
                aria-label="Close student details"
                className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
              >
                ×
              </button>
            </div>
            {detailLoading ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Loading student details...
              </p>
            ) : detailError ? (
              <p role="alert" className="text-sm text-red-700">
                {detailError}
              </p>
            ) : detailStudent ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  {[
                    ["Name", detailStudent.fullName],
                    ["Email", detailStudent.email],
                    ["Student ID", detailStudent.studentId ?? "Not assigned"],
                    ["Phone", detailStudent.phone ?? "Not provided"],
                    [
                      "Institution",
                      institutionName(detailStudent, institutions),
                    ],
                    ["Department", departmentName(detailStudent)],
                    ["Status", detailStudent.status],
                    ["Applied", formatDate(detailStudent.createdAt)],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <p className="text-xs font-medium uppercase text-slate-400">
                        {label}
                      </p>
                      <p className="mt-1 break-words text-sm text-slate-800">
                        {value}
                      </p>
                    </div>
                  ))}
                </div>
                {detailStudent.status === "pending" && (
                  <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      disabled={actionStudentId === studentId(detailStudent)}
                      onClick={() =>
                        void reviewApplication(detailStudent, "reject")
                      }
                      className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={actionStudentId === studentId(detailStudent)}
                      onClick={() =>
                        void reviewApplication(detailStudent, "approve")
                      }
                      className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      Approve
                    </button>
                  </div>
                )}
                {detailStudent.status !== "pending" && (
                  <div className="mt-6 flex justify-end border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      disabled={actionStudentId === studentId(detailStudent)}
                      onClick={() => void updateStudentStatus(detailStudent)}
                      className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      {actionStudentId === studentId(detailStudent)
                        ? "Saving..."
                        : detailStudent.status === "active"
                          ? "Suspend account"
                          : "Reactivate account"}
                    </button>
                  </div>
                )}
              </>
            ) : null}
          </section>
        </div>
      )}
    </main>
  );
}
