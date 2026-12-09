"use client";

import { useRouter } from "next/navigation";
import {
  FormEvent,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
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
  departmentId?: string;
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

type Program = {
  _id: string;
  name: string;
  code: string;
  departmentId: string | { _id?: string };
  status: string;
};

type AcademicYear = {
  _id: string;
  name: string;
  code: string;
  startsAt: string;
  endsAt: string;
  status: string;
};

type Batch = {
  _id: string;
  name: string;
  code: string;
  programId: string | { _id?: string };
  intakeAcademicYearId: string | { _id?: string };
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

function refId(value: string | { _id?: string } | undefined): string | undefined {
  return typeof value === "string" ? value : value?._id;
}

function isRef(value: unknown): boolean {
  return (
    typeof value === "string" ||
    (isRecord(value) && typeof value._id === "string")
  );
}

function isDepartment(value: unknown): value is Department {
  return (
    isRecord(value) &&
    typeof value._id === "string" &&
    typeof value.name === "string" &&
    typeof value.code === "string" &&
    typeof value.status === "string"
  );
}

function isProgram(value: unknown): value is Program {
  return (
    isRecord(value) &&
    typeof value._id === "string" &&
    typeof value.name === "string" &&
    typeof value.code === "string" &&
    typeof value.status === "string" &&
    isRef(value.departmentId)
  );
}

function isAcademicYear(value: unknown): value is AcademicYear {
  return (
    isRecord(value) &&
    typeof value._id === "string" &&
    typeof value.name === "string" &&
    typeof value.code === "string" &&
    typeof value.status === "string"
  );
}

function isBatch(value: unknown): value is Batch {
  return (
    isRecord(value) &&
    typeof value._id === "string" &&
    typeof value.name === "string" &&
    typeof value.code === "string" &&
    typeof value.status === "string" &&
    isRef(value.programId)
  );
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
  return institutions.find((institution) => institution._id === id)?.name ??
    "Not assigned";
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
  const [institutionError, setInstitutionError] = useState<string | null>(null);

  const [departments, setDepartments] = useState<Department[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);

  const [approvalStudent, setApprovalStudent] = useState<Student | null>(null);
  const [approvalDepartmentId, setApprovalDepartmentId] = useState("");
  const [approvalProgramId, setApprovalProgramId] = useState("");
  const [approvalAcademicYearId, setApprovalAcademicYearId] = useState("");
  const [approvalBatchId, setApprovalBatchId] = useState("");
  const [approvalLoading, setApprovalLoading] = useState(false);
  const [approvalSubmitting, setApprovalSubmitting] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [batchesLoading, setBatchesLoading] = useState(false);
  const approvalRequest = useRef(0);
  const batchRequest = useRef(0);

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
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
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
  });

  const activeInstitutions = useMemo(
    () => institutions.filter((institution) => institution.status === "active"),
    [institutions],
  );

  const filteredPrograms = useMemo(
    () =>
      approvalDepartmentId
        ? programs.filter(
            (program) => refId(program.departmentId) === approvalDepartmentId,
          )
        : [],
    [programs, approvalDepartmentId],
  );

  // Every selection must still exist in the currently loaded, filtered lists,
  // so a stale ID can never be submitted. Batch.intakeAcademicYearId is a
  // different field from academicYearId and is deliberately not compared.
  const approvalValid =
    approvalStudent !== null &&
    departments.some((item) => item._id === approvalDepartmentId) &&
    filteredPrograms.some((item) => item._id === approvalProgramId) &&
    academicYears.some((item) => item._id === approvalAcademicYearId) &&
    batches.some((item) => item._id === approvalBatchId);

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

  const fetchActive = useCallback(
    async <T extends { status: string }>(
      path: string,
      isValid: (value: unknown) => value is T,
      label: string,
    ): Promise<T[]> => {
      const response = await apiRequest(path);
      if (!response.ok) throw new Error(await responseError(response));

      const payload: unknown = await response.json();
      if (!Array.isArray(payload) || !payload.every(isValid)) {
        throw new Error(`The ${label} service returned invalid data.`);
      }

      return payload.filter((item) => item.status === "active");
    },
    [apiRequest],
  );

  const loadDepartments = useCallback(
    (instId: string) =>
      fetchActive(
        `/departments?institutionId=${encodeURIComponent(instId)}`,
        isDepartment,
        "department",
      ),
    [fetchActive],
  );

  const loadPrograms = useCallback(
    (instId: string) =>
      fetchActive(
        `/academic/programs?institutionId=${encodeURIComponent(instId)}`,
        isProgram,
        "program",
      ),
    [fetchActive],
  );

  const loadAcademicYears = useCallback(
    (instId: string) =>
      fetchActive(
        `/academic/years?institutionId=${encodeURIComponent(instId)}`,
        isAcademicYear,
        "academic year",
      ),
    [fetchActive],
  );

  const loadBatches = useCallback(
    (instId: string, programId: string) =>
      fetchActive(
        `/academic/batches?institutionId=${encodeURIComponent(instId)}&programId=${encodeURIComponent(programId)}&status=active`,
        isBatch,
        "batch",
      ),
    [fetchActive],
  );

  const openApproval = useCallback(
    async (student: Student) => {
      const studentInstitutionId = institutionId(student.institutionId);

      if (!studentInstitutionId) {
        setActionError("The student's institution could not be identified.");
        return;
      }

      const requestId = ++approvalRequest.current;
      batchRequest.current += 1;

      setApprovalStudent(student);
      setApprovalDepartmentId("");
      setApprovalProgramId("");
      setApprovalAcademicYearId("");
      setApprovalBatchId("");
      setDepartments([]);
      setPrograms([]);
      setAcademicYears([]);
      setBatches([]);
      setBatchesLoading(false);
      setApprovalError(null);
      setApprovalLoading(true);

      try {
        const [loadedDepartments, loadedPrograms, loadedYears] =
          await Promise.all([
            loadDepartments(studentInstitutionId),
            loadPrograms(studentInstitutionId),
            loadAcademicYears(studentInstitutionId),
          ]);

        if (approvalRequest.current !== requestId) return;
        setDepartments(loadedDepartments);
        setPrograms(loadedPrograms);
        setAcademicYears(loadedYears);
      } catch (error) {
        if (approvalRequest.current !== requestId) return;
        setApprovalError(
          error instanceof Error
            ? error.message
            : "Unable to load approval details.",
        );
      } finally {
        if (approvalRequest.current === requestId) setApprovalLoading(false);
      }
    },
    [loadDepartments, loadPrograms, loadAcademicYears],
  );

  const resetApproval = () => {
    approvalRequest.current += 1;
    batchRequest.current += 1;
    setApprovalStudent(null);
    setApprovalDepartmentId("");
    setApprovalProgramId("");
    setApprovalAcademicYearId("");
    setApprovalBatchId("");
    setDepartments([]);
    setPrograms([]);
    setAcademicYears([]);
    setBatches([]);
    setApprovalError(null);
    setApprovalLoading(false);
    setBatchesLoading(false);
  };

  const closeApproval = () => {
    if (approvalSubmitting) return;
    resetApproval();
  };

  const handleDepartmentChange = (departmentId: string) => {
    batchRequest.current += 1;
    setApprovalDepartmentId(departmentId);
    setApprovalProgramId("");
    setApprovalBatchId("");
    setBatches([]);
    setBatchesLoading(false);
    setApprovalError(null);
  };

  const handleProgramChange = (programId: string) => {
    const requestId = ++batchRequest.current;
    const studentInstitutionId = institutionId(approvalStudent?.institutionId);

    setApprovalProgramId(programId);
    setApprovalBatchId("");
    setBatches([]);
    setApprovalError(null);

    if (!programId || !studentInstitutionId) {
      setBatchesLoading(false);
      return;
    }

    setBatchesLoading(true);
    void (async () => {
      try {
        const loaded = await loadBatches(studentInstitutionId, programId);
        if (batchRequest.current !== requestId) return;
        // Batches carry no institution field, so the institution is enforced
        // by the request; the program is re-checked here.
        setBatches(
          loaded.filter((batch) => refId(batch.programId) === programId),
        );
      } catch (error) {
        if (batchRequest.current !== requestId) return;
        setApprovalError(
          error instanceof Error ? error.message : "Unable to load batches.",
        );
      } finally {
        if (batchRequest.current === requestId) setBatchesLoading(false);
      }
    })();
  };

  const handleAcademicYearChange = (academicYearId: string) => {
    setApprovalAcademicYearId(academicYearId);
    setApprovalError(null);
  };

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
    decision: "reject",
  ) => {
    const id = studentId(student);
    if (!id) {
      setActionError("This student record has no valid identifier.");
      return;
    }

    if (!window.confirm(`Reject the application from ${student.fullName}?`)) {
      return;
    }

    setActionStudentId(id);
    setActionError(null);
    setActionSuccess(null);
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
        error instanceof Error ? error.message : "Unable to review application.",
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
    setActionSuccess(null);
    try {
      const response = await apiRequest(`/users/${encodeURIComponent(id)}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      setDetailStudent((current) =>
        current && studentId(current) === id
          ? { ...current, status: nextStatus }
          : current,
      );
      await loadStudents();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Unable to update student status.",
      );
    } finally {
      setActionStudentId(null);
    }
  };

  const submitApproval = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (approvalSubmitting || !approvalStudent || !approvalValid) return;

    const id = studentId(approvalStudent);
    if (!id) {
      setApprovalError("This student record has no valid identifier.");
      return;
    }

    setApprovalSubmitting(true);
    setApprovalError(null);
    try {
      const response = await apiRequest(
        `/users/students/${encodeURIComponent(id)}/approve`,
        {
          method: "POST",
          body: JSON.stringify({
            departmentId: approvalDepartmentId,
            programId: approvalProgramId,
            academicYearId: approvalAcademicYearId,
            batchId: approvalBatchId,
          }),
        },
      );
      if (!response.ok) throw new Error(await responseError(response));

      const approvedName = approvalStudent.fullName;
      resetApproval();
      setDetailStudent(null);
      setDetailError(null);
      setActionError(null);
      setActionSuccess(`${approvedName}'s application was approved.`);
      await loadStudents();
    } catch (error) {
      setApprovalError(
        error instanceof Error ? error.message : "Unable to approve application.",
      );
    } finally {
      setApprovalSubmitting(false);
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
        error instanceof Error ? error.message : "Unable to load student details.",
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
        <p className="text-sm text-slate-500">Verifying administrator access...</p>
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
                setShowCreateForm(true);
              }}
              className="rounded-lg bg-[#163765] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#204a83]"
            >
              Create student
            </button>
          </div>
        </div>

        {actionSuccess && (
          <div
            role="status"
            className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          >
            <span>{actionSuccess}</span>
            <button
              type="button"
              onClick={() => setActionSuccess(null)}
              aria-label="Dismiss message"
              className="rounded-md px-2 py-0.5 text-emerald-700 hover:bg-emerald-100"
            >
              ×
            </button>
          </div>
        )}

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
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold">Created</th>
                  <th className="px-3 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loadingStudents ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3 py-12 text-center text-slate-500"
                    >
                      Loading students...
                    </td>
                  </tr>
                ) : students.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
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
                                  onClick={() => void openApproval(student)}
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
                                onClick={() => void updateStudentStatus(student)}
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
                  {createdStudent ? "Student account created" : "Create student"}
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
                  <p aria-live="polite" className="text-center text-xs text-slate-600">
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
                    onChange={(event) =>
                      setNewStudent((current) => ({
                        ...current,
                        institutionId: event.target.value,
                      }))
                    }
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
                    ["Department ID", detailStudent.departmentId ?? "Not assigned"],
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
                      onClick={() => void openApproval(detailStudent)}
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
                      onClick={() =>
                        void updateStudentStatus(detailStudent)
                      }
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

      {approvalStudent && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="approve-student-title"
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2
                  id="approve-student-title"
                  className="text-lg font-bold text-slate-900"
                >
                  Approve application
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Choose the academic placement for {approvalStudent.fullName}.
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {approvalStudent.email} ·{" "}
                  {institutionName(approvalStudent, institutions)}
                </p>
              </div>
              <button
                type="button"
                onClick={closeApproval}
                disabled={approvalSubmitting}
                aria-label="Close approval"
                className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
              >
                ×
              </button>
            </div>

            <form onSubmit={submitApproval} className="space-y-4">
              {approvalLoading && (
                <p aria-live="polite" className="text-sm text-slate-500">
                  Loading academic options...
                </p>
              )}

              <label className="block text-sm font-medium text-slate-700">
                Department
                <select
                  required
                  value={approvalDepartmentId}
                  onChange={(event) => handleDepartmentChange(event.target.value)}
                  disabled={approvalLoading || approvalSubmitting}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 disabled:opacity-60"
                >
                  <option value="">Select a department</option>
                  {departments.map((department) => (
                    <option key={department._id} value={department._id}>
                      {department.name} ({department.code})
                    </option>
                  ))}
                </select>
                {!approvalLoading &&
                  !approvalError &&
                  departments.length === 0 && (
                    <span className="mt-1 block text-xs text-amber-700">
                      No active departments are available.
                    </span>
                  )}
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Program
                <select
                  required
                  value={approvalProgramId}
                  onChange={(event) => handleProgramChange(event.target.value)}
                  disabled={
                    approvalLoading ||
                    approvalSubmitting ||
                    !approvalDepartmentId
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 disabled:opacity-60"
                >
                  <option value="">
                    {approvalDepartmentId
                      ? "Select a program"
                      : "Select a department first"}
                  </option>
                  {filteredPrograms.map((program) => (
                    <option key={program._id} value={program._id}>
                      {program.name} ({program.code})
                    </option>
                  ))}
                </select>
                {approvalDepartmentId &&
                  !approvalLoading &&
                  filteredPrograms.length === 0 && (
                    <span className="mt-1 block text-xs text-amber-700">
                      No active programs for this department.
                    </span>
                  )}
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Academic year
                <select
                  required
                  value={approvalAcademicYearId}
                  onChange={(event) =>
                    handleAcademicYearChange(event.target.value)
                  }
                  disabled={approvalLoading || approvalSubmitting}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 disabled:opacity-60"
                >
                  <option value="">Select an academic year</option>
                  {academicYears.map((year) => (
                    <option key={year._id} value={year._id}>
                      {year.name} ({year.code})
                    </option>
                  ))}
                </select>
                {!approvalLoading &&
                  !approvalError &&
                  academicYears.length === 0 && (
                    <span className="mt-1 block text-xs text-amber-700">
                      No active academic years are available.
                    </span>
                  )}
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Batch
                <select
                  required
                  value={approvalBatchId}
                  onChange={(event) => setApprovalBatchId(event.target.value)}
                  disabled={
                    approvalSubmitting || !approvalProgramId || batchesLoading
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-500 disabled:opacity-60"
                >
                  <option value="">
                    {approvalProgramId
                      ? "Select a batch"
                      : "Select a program first"}
                  </option>
                  {batches.map((batch) => (
                    <option key={batch._id} value={batch._id}>
                      {batch.name} ({batch.code})
                    </option>
                  ))}
                </select>
                {batchesLoading && (
                  <span className="mt-1 block text-xs text-slate-500">
                    Loading batches...
                  </span>
                )}
                {approvalProgramId &&
                  !batchesLoading &&
                  batches.length === 0 && (
                    <span className="mt-1 block text-xs text-amber-700">
                      No active batches for this program.
                    </span>
                  )}
              </label>

              {approvalError && (
                <p
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                >
                  {approvalError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeApproval}
                  disabled={approvalSubmitting}
                  className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    !approvalValid || approvalLoading || approvalSubmitting
                  }
                  className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {approvalSubmitting ? "Approving..." : "Approve student"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}