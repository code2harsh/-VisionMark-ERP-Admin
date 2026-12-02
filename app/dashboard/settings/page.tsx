"use client";

import { FormEvent, startTransition, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type AdminProfile = {
  fullName: string;
  email: string;
  phone?: string;
  role: string;
  mustChangePassword?: boolean;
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

export default function SettingsPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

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
      const loadedProfile: AdminProfile = {
        fullName: typeof user.fullName === "string" ? user.fullName : "",
        email: typeof user.email === "string" ? user.email : "",
        phone: typeof user.phone === "string" ? user.phone : "",
        role: String(user.role),
      };
      window.setTimeout(() => {
        startTransition(() => {
          setToken(savedToken);
          setProfile(loadedProfile);
          setFullName(loadedProfile.fullName);
          setEmail(loadedProfile.email);
          setPhone(loadedProfile.phone ?? "");
          setCheckingAuth(false);
        });
      }, 0);
    } catch {
      sessionStorage.removeItem("visionmark_admin_token");
      sessionStorage.removeItem("visionmark_admin_user");
      router.replace("/");
    }
  }, [router]);

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || !profile) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
      if (!apiBaseUrl) throw new Error("Admin API service is not configured.");
      const response = await fetch(
        `${apiBaseUrl.replace(/\/$/, "")}/users/me`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            fullName: fullName.trim(),
            email: email.trim().toLowerCase(),
            phone: phone.trim() || undefined,
          }),
        },
      );
      if (response.status === 401) {
        sessionStorage.removeItem("visionmark_admin_token");
        sessionStorage.removeItem("visionmark_admin_user");
        router.replace("/");
        throw new Error("Your administrator session has expired.");
      }
      if (!response.ok) throw new Error(await responseMessage(response));

      const updated: unknown = await response.json();
      if (
        !isRecord(updated) ||
        typeof updated.fullName !== "string" ||
        typeof updated.email !== "string"
      ) {
        throw new Error("The profile service returned invalid data.");
      }
      const nextProfile = {
        ...profile,
        fullName: updated.fullName,
        email: updated.email,
        phone: typeof updated.phone === "string" ? updated.phone : "",
      };
      sessionStorage.setItem(
        "visionmark_admin_user",
        JSON.stringify({ ...JSON.parse(
          sessionStorage.getItem("visionmark_admin_user") ?? "{}",
        ), ...nextProfile }),
      );
      setProfile(nextProfile);
      setFullName(nextProfile.fullName);
      setEmail(nextProfile.email);
      setPhone(nextProfile.phone ?? "");
      setSuccess("Profile updated.");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to update the profile.",
      );
    } finally {
      setSaving(false);
    }
  };

  if (checkingAuth || !token || !profile) {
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
            Account settings
          </h1>
        </div>
        <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-medium capitalize text-blue-700">
          {profile.role.replaceAll("_", " ")}
        </span>
      </header>

      <section className="mx-auto grid max-w-4xl gap-6 p-5 sm:p-8 lg:grid-cols-2">
        <form
          onSubmit={saveProfile}
          className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <h2 className="font-semibold text-slate-900">Profile</h2>
          <p className="mt-1 text-sm text-slate-500">
            Update the contact details for your administrator account.
          </p>
          {error && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {error}
            </p>
          )}
          {success && (
            <p
              role="status"
              className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
            >
              {success}
            </p>
          )}
          <label className="mt-5 block text-sm font-medium text-slate-700">
            Full name
            <input
              required
              minLength={2}
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2.5"
            />
          </label>
          <label className="mt-4 block text-sm font-medium text-slate-700">
            Email address
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2.5"
            />
          </label>
          <label className="mt-4 block text-sm font-medium text-slate-700">
            Phone
            <input
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2.5"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="mt-5 rounded-lg bg-[#163765] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save profile"}
          </button>
        </form>

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="font-semibold text-slate-900">Password and access</h2>
          <p className="mt-1 text-sm text-slate-500">
            Change your password if you believe it may have been exposed.
          </p>
          <button
            type="button"
            onClick={() => router.push("/admin/change-password")}
            className="mt-5 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Change password
          </button>
        </section>
      </section>
    </main>
  );
}
