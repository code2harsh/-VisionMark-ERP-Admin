"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type Kind = "programs" | "academic-years" | "batches";
type Item = { _id: string; name: string; code: string; status: "active" | "inactive"; institutionId?: unknown; departmentId?: unknown; programId?: unknown; intakeAcademicYearId?: unknown; startsAt?: string; endsAt?: string };
type Institution = { _id: string; name: string; institutionCode: string };
type Option = { _id: string; name: string; code: string; status?: string };
type AdminUser = { role: string; institutionId?: string | { _id?: string } | null; mustChangePassword?: boolean };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isOption = (v: unknown): v is Option => isRecord(v) && typeof v._id === "string" && typeof v.name === "string" && typeof v.code === "string";
const relationLabel = (v: unknown) => isRecord(v) ? `${String(v.code ?? "")} â€” ${String(v.name ?? "")}` : "â€”";
const relationId = (v: unknown) => typeof v === "string" ? v : isRecord(v) && typeof v._id === "string" ? v._id : "";

async function responseMessage(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.message === "string") return body.message;
    if (isRecord(body) && Array.isArray(body.message)) return body.message.join(", ");
  } catch { /* use fallback */ }
  return `Request failed (${response.status}).`;
}

export default function AcademicManagementPage({ kind }: { kind: Kind }) {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [institutionId, setInstitutionId] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [departments, setDepartments] = useState<Option[]>([]);
  const [programs, setPrograms] = useState<Option[]>([]);
  const [years, setYears] = useState<Option[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", code: "", departmentId: "", programId: "", intakeAcademicYearId: "", startsAt: "", endsAt: "" });

  const config = {
    programs: { title: "Programs", singular: "Program", endpoint: "/academic/programs", description: "Manage institution programs and their departments." },
    "academic-years": { title: "Academic Years", singular: "Academic Year", endpoint: "/academic/years", description: "Define academic calendars and date ranges for each institution." },
    batches: { title: "Batches", singular: "Batch", endpoint: "/academic/batches", description: "Organize student intake batches by program and academic year." },
  }[kind];

  useEffect(() => {
    const savedToken = sessionStorage.getItem("visionmark_admin_token");
    const savedUser = sessionStorage.getItem("visionmark_admin_user");
    try {
      const user: unknown = savedUser ? JSON.parse(savedUser) : null;
      if (!savedToken || !isRecord(user) || !["admin", "super_admin", "institution_admin"].includes(String(user.role))) { router.replace("/"); return; }
      if (user.mustChangePassword === true) { router.replace("/admin/change-password"); return; }
      const parsed = user as AdminUser;
      const authTimer = window.setTimeout(() => {
        setAdmin(parsed);
        if (parsed.role === "institution_admin") {
          const assigned = typeof parsed.institutionId === "string" ? parsed.institutionId : parsed.institutionId?._id;
          if (!assigned) setError("Your administrator account has no assigned institution.");
          else setInstitutionId(assigned);
        }
        setToken(savedToken);
        setCheckingAuth(false);
      }, 0);
      return () => window.clearTimeout(authTimer);
    } catch {
      sessionStorage.removeItem("visionmark_admin_token");
      sessionStorage.removeItem("visionmark_admin_user");
      router.replace("/");
    }
  }, [router]);

  const apiRequest = useCallback(async (path: string, init?: RequestInit) => {
    if (!token) throw new Error("Administrator session is unavailable.");
    const base = process.env.NEXT_PUBLIC_API_BASE_URL;
    if (!base) throw new Error("Admin API service is not configured.");
    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${token}`);
    if (init?.body) headers.set("Content-Type", "application/json");
    const response = await fetch(`${base.replace(/\/$/, "")}${path}`, { ...init, headers });
    if (response.status === 401) {
      sessionStorage.removeItem("visionmark_admin_token");
      sessionStorage.removeItem("visionmark_admin_user");
      router.replace("/");
      throw new Error("Your administrator session has expired.");
    }
    return response;
  }, [router, token]);

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const query = institutionId ? `?institutionId=${encodeURIComponent(institutionId)}` : "";
      const requests: Promise<Response>[] = [apiRequest(config.endpoint + query)];
      if (admin?.role !== "institution_admin") requests.push(apiRequest("/institutions"));
      if (kind === "programs") requests.push(apiRequest(`/departments${query}`));
      if (kind === "batches") {
        requests.push(apiRequest(`/academic/programs${query}`));
        requests.push(apiRequest(`/academic/years${query}`));
      }
      const responses = await Promise.all(requests);
      for (const response of responses) if (!response.ok) throw new Error(await responseMessage(response));
      const mainData: unknown = await responses[0].json();
      if (!Array.isArray(mainData)) throw new Error("The service returned an invalid list.");
      setItems(mainData as Item[]);
      let index = 1;
      if (admin?.role !== "institution_admin") {
        const institutionData: unknown = await responses[index++].json();
        if (!Array.isArray(institutionData) || !institutionData.every(v => isRecord(v) && typeof v._id === "string" && typeof v.name === "string" && typeof v.institutionCode === "string")) throw new Error("The institution service returned invalid data.");
        setInstitutions(institutionData as Institution[]);
        if (!institutionId && institutionData.length === 1) setInstitutionId((institutionData[0] as Institution)._id);
      }
      if (kind === "programs") {
        const data: unknown = await responses[index].json();
        if (!Array.isArray(data) || !data.every(isOption)) throw new Error("The department service returned invalid data.");
        setDepartments(data as Option[]);
      }
      if (kind === "batches") {
        const [programData, yearData]: unknown[] = await Promise.all([responses[index].json(), responses[index + 1].json()]);
        if (!Array.isArray(programData) || !programData.every(isOption) || !Array.isArray(yearData) || !yearData.every(isOption)) throw new Error("Academic dependencies returned invalid data.");
        setPrograms(programData as Option[]);
        setYears(yearData as Option[]);
      }
    } catch (e) { setError(e instanceof Error ? e.message : `Unable to load ${config.title.toLowerCase()}.`); }
    finally { setLoading(false); }
  }, [admin, apiRequest, config.endpoint, config.title, institutionId, kind, token]);

  useEffect(() => { if (!token) return; const timer = window.setTimeout(() => void loadData(), 0); return () => window.clearTimeout(timer); }, [token, loadData]);

  const visibleItems = useMemo(() => items.filter(item => `${item.name} ${item.code}`.toLowerCase().includes(search.toLowerCase())), [items, search]);
  const updateForm = (key: keyof typeof form, value: string) => setForm(current => ({ ...current, [key]: value }));
  const resetForm = () => { setEditing(null); setForm({ name: "", code: "", departmentId: "", programId: "", intakeAcademicYearId: "", startsAt: "", endsAt: "" }); };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!institutionId) { setError("Select an institution before saving."); return; }
    if (kind === "programs" && !form.departmentId) { setError("Select a department."); return; }
    if (kind === "batches" && (!form.programId || !form.intakeAcademicYearId)) { setError("Select a program and intake academic year."); return; }
    if (kind === "academic-years" && new Date(form.endsAt) <= new Date(form.startsAt)) { setError("The end date must be after the start date."); return; }
    setSaving(true); setError(null);
    const body: Record<string, string> = { name: form.name.trim(), code: form.code.trim().toUpperCase() };
    if (!editing) body.institutionId = institutionId;
    if (kind === "programs") body.departmentId = form.departmentId;
    if (kind === "batches" && !editing) { body.programId = form.programId; body.intakeAcademicYearId = form.intakeAcademicYearId; }
    if (kind === "academic-years") { body.startsAt = new Date(`${form.startsAt}T00:00:00`).toISOString(); body.endsAt = new Date(`${form.endsAt}T23:59:59`).toISOString(); }
    try {
      const response = await apiRequest(editing ? `${config.endpoint}/${editing}` : config.endpoint, { method: editing ? "PATCH" : "POST", body: JSON.stringify(body) });
      if (!response.ok) throw new Error(await responseMessage(response));
      resetForm(); await loadData();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save this record."); }
    finally { setSaving(false); }
  };

  const editItem = (item: Item) => {
    setEditing(item._id);
    setForm({ name: item.name, code: item.code, departmentId: relationId(item.departmentId), programId: relationId(item.programId), intakeAcademicYearId: relationId(item.intakeAcademicYearId), startsAt: item.startsAt ? new Date(item.startsAt).toISOString().slice(0, 10) : "", endsAt: item.endsAt ? new Date(item.endsAt).toISOString().slice(0, 10) : "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleStatus = async (item: Item) => {
    setBusyId(item._id); setError(null);
    try {
      const response = await apiRequest(`${config.endpoint}/${item._id}`, { method: "PATCH", body: JSON.stringify({ status: item.status === "active" ? "inactive" : "active" }) });
      if (!response.ok) throw new Error(await responseMessage(response));
      await loadData();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update status."); }
    finally { setBusyId(null); }
  };

  if (checkingAuth || !token) return <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">Verifying administrator access...</main>;

  return (
    <main className="min-h-screen bg-[#f5f7fb] px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <div><button onClick={() => router.push("/dashboard")} className="mb-2 text-xs font-semibold text-blue-700 hover:text-blue-900">â† Back to dashboard</button><h1 className="text-2xl font-bold tracking-tight text-slate-900">{config.title}</h1><p className="mt-1 text-sm text-slate-500">{config.description}</p></div>
          <div className="rounded-xl bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800">{items.length} records</div>
        </header>

        {admin?.role !== "institution_admin" && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><label className="mb-2 block text-sm font-semibold text-slate-700">Institution</label><select value={institutionId} onChange={e => { resetForm(); setInstitutionId(e.target.value); }} className="w-full max-w-xl rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500"><option value="">All institutions</option>{institutions.map(i => <option key={i._id} value={i._id}>{i.name} ({i.institutionCode})</option>)}</select><p className="mt-2 text-xs text-slate-500">Choose an institution to create or edit its academic records.</p></section>}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold text-slate-900">{editing ? `Edit ${config.singular}` : `Create ${config.singular}`}</h2>{editing && <button onClick={resetForm} className="text-sm font-semibold text-slate-500 hover:text-slate-800">Cancel edit</button>}</div>
          <form onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div><label className="mb-1.5 block text-sm font-medium text-slate-700">Name</label><input required maxLength={100} value={form.name} onChange={e => updateForm("name", e.target.value)} placeholder={`${config.singular} name`} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500" /></div>
            <div><label className="mb-1.5 block text-sm font-medium text-slate-700">Code</label><input required maxLength={kind === "batches" ? 30 : 20} value={form.code} onChange={e => updateForm("code", e.target.value.toUpperCase())} placeholder="e.g. CSE-2026" className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm uppercase outline-none focus:border-blue-500" /></div>
            {kind === "programs" && <div><label className="mb-1.5 block text-sm font-medium text-slate-700">Department</label><select required value={form.departmentId} onChange={e => updateForm("departmentId", e.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"><option value="">Select department</option>{departments.filter(d => !d.status || d.status === "active").map(d => <option key={d._id} value={d._id}>{d.code} â€” {d.name}</option>)}</select></div>}
            {kind === "batches" && <><div><label className="mb-1.5 block text-sm font-medium text-slate-700">Program</label><select required value={form.programId} onChange={e => updateForm("programId", e.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"><option value="">Select program</option>{programs.filter(p => !p.status || p.status === "active").map(p => <option key={p._id} value={p._id}>{p.code} â€” {p.name}</option>)}</select></div><div><label className="mb-1.5 block text-sm font-medium text-slate-700">Intake Academic Year</label><select required value={form.intakeAcademicYearId} onChange={e => updateForm("intakeAcademicYearId", e.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"><option value="">Select intake year</option>{years.filter(y => !y.status || y.status === "active").map(y => <option key={y._id} value={y._id}>{y.code} â€” {y.name}</option>)}</select></div></>}
            {kind === "academic-years" && <><div><label className="mb-1.5 block text-sm font-medium text-slate-700">Starts On</label><input required type="date" value={form.startsAt} onChange={e => updateForm("startsAt", e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" /></div><div><label className="mb-1.5 block text-sm font-medium text-slate-700">Ends On</label><input required type="date" value={form.endsAt} onChange={e => updateForm("endsAt", e.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" /></div></>}
            <div className="flex items-end"><button disabled={saving || (!institutionId && admin?.role !== "institution_admin")} className="w-full rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Saving..." : editing ? "Save changes" : `Create ${config.singular}`}</button></div>
          </form>
        </section>

        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5"><div><h2 className="text-lg font-bold text-slate-900">All {config.title}</h2><p className="mt-1 text-xs text-slate-500">Search and manage existing records.</p></div><input value={search} onChange={e => setSearch(e.target.value)} placeholder={`Search ${config.title.toLowerCase()}...`} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm sm:max-w-xs" /></div>
          {loading ? <div className="p-10 text-center text-sm text-slate-500">Loading {config.title.toLowerCase()}...</div> : visibleItems.length === 0 ? <div className="p-10 text-center"><p className="font-semibold text-slate-700">No {config.title.toLowerCase()} found</p><p className="mt-1 text-sm text-slate-500">Create the first record using the form above.</p></div> : <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Name / Code</th>{kind === "programs" && <th className="px-5 py-3">Department</th>}{kind === "batches" && <><th className="px-5 py-3">Program</th><th className="px-5 py-3">Intake year</th></>}{kind === "academic-years" && <th className="px-5 py-3">Date range</th>}<th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{visibleItems.map(item => <tr key={item._id} className="hover:bg-slate-50/70"><td className="px-5 py-4"><div className="font-semibold text-slate-900">{item.name}</div><div className="mt-0.5 text-xs font-medium text-slate-500">{item.code}</div></td>{kind === "programs" && <td className="px-5 py-4 text-slate-600">{relationLabel(item.departmentId)}</td>}{kind === "batches" && <><td className="px-5 py-4 text-slate-600">{relationLabel(item.programId)}</td><td className="px-5 py-4 text-slate-600">{relationLabel(item.intakeAcademicYearId)}</td></>}{kind === "academic-years" && <td className="px-5 py-4 text-slate-600">{item.startsAt ? new Date(item.startsAt).toLocaleDateString() : "â€”"} â€“ {item.endsAt ? new Date(item.endsAt).toLocaleDateString() : "â€”"}</td>}<td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{item.status}</span></td><td className="px-5 py-4"><div className="flex justify-end gap-3"><button onClick={() => editItem(item)} className="font-semibold text-blue-700 hover:text-blue-900">Edit</button><button disabled={busyId === item._id} onClick={() => void toggleStatus(item)} className="font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-50">{busyId === item._id ? "Updating..." : item.status === "active" ? "Deactivate" : "Activate"}</button></div></td></tr>)}</tbody></table></div>}
        </section>
      </div>
    </main>
  );
}
