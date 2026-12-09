
"use client";

import { useRouter } from "next/navigation";
import { startTransition, useCallback, useEffect, useRef, useState } from "react";

type AdminUser = {
  fullName: string;
  email: string;
  role: "admin" | "super_admin" | "institution_admin";
  institutionId?: string | null;
  mustChangePassword?: boolean;
};

type DashboardStats = {
  totalStudents: number;
  totalFaculty: number;
  pendingApprovals: number;
  totalInstitutions: number;
  totalAdmins: number;
};

const statCards: {
  title: string;
  key: keyof Pick<
    DashboardStats,
    "totalStudents" | "totalFaculty" | "pendingApprovals" | "totalInstitutions"
  >;
  description: string;
  icon: string;
  color: string;
}[] = [
  {
    title: "Total Students",
    key: "totalStudents",
    description: "Registered students",
    icon: "S",
    color: "bg-blue-50 text-blue-700",
  },
  {
    title: "Total Faculty",
    key: "totalFaculty",
    description: "Registered faculty",
    icon: "F",
    color: "bg-purple-50 text-purple-700",
  },
  {
    title: "Pending Approvals",
    key: "pendingApprovals",
    description: "Awaiting review",
    icon: "P",
    color: "bg-amber-50 text-amber-700",
  },
  {
    title: "Institutions",
    key: "totalInstitutions",
    description: "Managed institutions",
    icon: "I",
    color: "bg-emerald-50 text-emerald-700",
  },
];

const platformNavigation: {
  name: string;
  icon: string;
  href: string;
}[] = [
  { name: "Overview", icon: "D", href: "/dashboard" },
  { name: "Institutions", icon: "I", href: "/dashboard/institutions" },
  { name: "User management", icon: "U", href: "/dashboard/users" },
  { name: "Students", icon: "S", href: "/dashboard/students" },
  { name: "Faculty", icon: "F", href: "/dashboard/faculty" },
  { name: "Attendance", icon: "A", href: "/dashboard/attendance" },
  { name: "Departments", icon: "M", href: "/dashboard/departments" },
  { name: "Programs", icon: "P", href: "/dashboard/programs" },
  { name: "Academic Years", icon: "Y", href: "/dashboard/academic-years" },
  { name: "Batches", icon: "B", href: "/dashboard/batches" },
  { name: "Reports", icon: "R", href: "/dashboard/reports" },
  { name: "Settings", icon: "T", href: "/dashboard/settings" },
];

const institutionNavigation: {
  name: string;
  icon: string;
  href: string;
}[] = [
  { name: "Overview", icon: "D", href: "/dashboard" },
  { name: "User management", icon: "U", href: "/dashboard/users" },
  { name: "Students", icon: "S", href: "/dashboard/students" },
  {
    name: "Approvals",
    icon: "A",
    href: "/dashboard/students?status=pending",
  },
  { name: "Faculty", icon: "F", href: "/dashboard/faculty" },
  { name: "Attendance", icon: "A", href: "/dashboard/attendance" },
  { name: "Departments", icon: "M", href: "/dashboard/departments" },
  { name: "Programs", icon: "P", href: "/dashboard/programs" },
  { name: "Academic Years", icon: "Y", href: "/dashboard/academic-years" },
  { name: "Batches", icon: "B", href: "/dashboard/batches" },
  { name: "Reports", icon: "R", href: "/dashboard/reports" },
  { name: "Settings", icon: "T", href: "/dashboard/settings" },
];

export default function DashboardPage() {
  const router = useRouter();
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [dashboardStats, setDashboardStats] = useState<DashboardStats | null>(
    null,
  );
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const statsRequest = useRef<Promise<void> | null>(null);
  const isPlatformAdmin =
    admin?.role === "admin" || admin?.role === "super_admin";
  const navigation = isPlatformAdmin
    ? platformNavigation
    : institutionNavigation;
  const quickActions = isPlatformAdmin
    ? [
        { label: "Manage institutions", href: "/dashboard/institutions" },
        { label: "Review registrations", href: "/dashboard/students?status=pending" },
        { label: "Attendance records", href: "/dashboard/attendance" },
        { label: "Manage faculty", href: "/dashboard/faculty" },
      ]
    : [
        { label: "Review registrations", href: "/dashboard/students?status=pending" },
        { label: "Manage students", href: "/dashboard/students" },
        { label: "Attendance records", href: "/dashboard/attendance" },
        { label: "Manage faculty", href: "/dashboard/faculty" },
      ];

  const loadStats = useCallback(async () => {
    if (statsRequest.current) {
      return statsRequest.current;
    }

    const request = (async () => {
      setLoadingStats(true);
      setStatsError(null);

      try {
        const token = sessionStorage.getItem("visionmark_admin_token");
        const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

        if (!token) {
          window.location.replace("/");
          return;
        }

        if (!apiBaseUrl) {
          throw new Error("Dashboard statistics service is not configured.");
        }

        const response = await fetch(
          `${apiBaseUrl.replace(/\/$/, "")}/admin/dashboard/stats`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        );

        if (response.status === 401) {
          sessionStorage.removeItem("visionmark_admin_token");
          sessionStorage.removeItem("visionmark_admin_user");
          window.location.replace("/");
          return;
        }

        if (response.status === 403) {
          setStatsError(
            "Access denied. You do not have permission to view dashboard statistics.",
          );
          return;
        }

        if (!response.ok) {
          throw new Error("Unable to load dashboard statistics.");
        }

        const data: DashboardStats = await response.json();
        setDashboardStats(data);
      } catch {
        setStatsError(
          "Unable to load dashboard statistics. Check your connection and try again.",
        );
      } finally {
        setLoadingStats(false);
      }
    })();

    statsRequest.current = request;
    try {
      await request;
    } finally {
      statsRequest.current = null;
    }
  }, []);

  useEffect(() => {
    const token = sessionStorage.getItem("visionmark_admin_token");
    const storedUser = sessionStorage.getItem("visionmark_admin_user");

    if (!token || !storedUser) {
      window.location.replace("/");
      return;
    }

    try {
      const user = JSON.parse(storedUser) as AdminUser;

      if (
        !["admin", "super_admin", "institution_admin"].includes(user.role)
      ) {
        sessionStorage.clear();
        window.location.replace("/");
        return;
      }

      if (user.mustChangePassword) {
        window.location.replace("/admin/change-password");
        return;
      }

      startTransition(() => {
        setAdmin(user);
        setCheckingAuth(false);
      });
    } catch {
      sessionStorage.clear();
      window.location.replace("/");
    }
  }, []);

  useEffect(() => {
    if (admin) {
      void loadStats();
    }
  }, [admin, loadStats]);

  const handleLogout = () => {
    sessionStorage.removeItem("visionmark_admin_token");
    sessionStorage.removeItem("visionmark_admin_user");
    router.replace("/");
  };

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-blue-700" />
          <p className="mt-4 text-sm text-slate-500">
            Verifying administrator access...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#f5f7fb]">
      {/* Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:flex lg:flex-col">
        <div className="flex h-[76px] items-center gap-3 border-b border-slate-100 px-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#163765] text-lg font-bold text-white">
            V
          </div>
          <div>
            <h1 className="font-bold text-slate-900">VisionMark</h1>
            <p className="text-[10px] tracking-[0.2em] text-slate-500">
              ERP SYSTEM
            </p>
          </div>
        </div>

        <div className="px-4 pt-6">
          <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Main Menu
          </p>

          <nav className="space-y-1">
            {navigation.map((item) => (
              <button
                key={item.name}
                type="button"
                onClick={() => router.push(item.href)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${
                  item.name === "Overview"
                    ? "bg-blue-50 font-semibold text-blue-700"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-md text-xs font-semibold ${
                    item.name === "Overview"
                      ? "bg-blue-100 text-blue-700"
                      : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {item.icon}
                </span>
                {item.name}
              </button>
            ))}
          </nav>
        </div>

        <div className="mt-auto border-t border-slate-100 p-4">
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-600 transition hover:bg-red-50 hover:text-red-600"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 text-xs">
              â†—
            </span>
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="min-w-0 flex-1">
        {/* Top Header */}
        <header className="flex h-[76px] items-center justify-between border-b border-slate-200 bg-white px-5 sm:px-8">
          <div>
            <p className="text-xs text-slate-500">Administration</p>
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-semibold text-slate-900">
                Dashboard Overview
              </h2>
              <button
                type="button"
                onClick={() => void loadStats()}
                disabled={loadingStats}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loadingStats ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-slate-800">
                {admin?.fullName}
              </p>
              <p className="text-xs capitalize text-slate-500">
                {admin?.role}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#163765] text-sm font-semibold text-white">
              {admin?.fullName?.charAt(0).toUpperCase() ?? "A"}
            </div>

            <button
              onClick={handleLogout}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              Logout
            </button>
          </div>
        </header>

        {/* Dashboard Body */}
        <div className="p-5 sm:p-8">
          {/* Welcome */}
          <div className="mb-8">
            <h1 className="text-2xl font-bold text-slate-900">
              Welcome back, {admin?.fullName?.split(" ")[0]} ðŸ‘‹
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {isPlatformAdmin
                ? "Platform-wide institutions and service overview."
                : "Your institution's people and operations overview."}
            </p>
          </div>

          {/* Statistics */}
          {statsError && (
            <p
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {statsError}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {statCards.map((stat) => (
              <div
                key={stat.title}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-500">
                      {stat.title}
                    </p>
                    <p className="mt-3 text-3xl font-bold text-slate-900">
                      {loadingStats
                        ? "..."
                        : (dashboardStats?.[stat.key] ?? "â€”")}
                    </p>
                  </div>

                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl text-sm font-bold ${stat.color}`}
                  >
                    {stat.icon}
                  </div>
                </div>

                <p className="mt-3 text-xs text-slate-400">
                  {stat.description}
                </p>
              </div>
            ))}
          </div>

          {/* Content Sections */}
          <div className="mt-8 grid gap-6">
            {/* Quick Actions */}
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-base font-semibold text-slate-900">
                Quick Actions
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Frequently used administration tasks.
              </p>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {quickActions.map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    onClick={() => router.push(action.href)}
                    className="flex items-center justify-between rounded-lg border border-slate-200 p-4 text-left text-sm font-medium text-slate-700 transition hover:border-blue-200 hover:bg-blue-50"
                  >
                    {action.label}
                    <span className="text-slate-400">â†’</span>
                  </button>
                ))}
              </div>
            </div>

          </div>

          {/* System Status */}
          <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  System Status
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  VisionMark ERP administrative environment
                </p>
              </div>

              <div
                className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium ${
                  statsError
                    ? "bg-red-50 text-red-700"
                    : dashboardStats
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-slate-100 text-slate-600"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    statsError
                      ? "bg-red-500"
                      : dashboardStats
                        ? "bg-emerald-500"
                        : "bg-slate-400"
                  }`}
                />
                {statsError
                  ? "Admin API unavailable"
                  : dashboardStats
                    ? "Connected to admin API"
                    : "Checking admin API"}
              </div>
            </div>
          </div>

          <footer className="mt-8 text-center text-xs text-slate-400">
            VisionMark ERP Administration Portal Â· 2026
          </footer>
        </div>
      </main>
    </div>
  );
}
