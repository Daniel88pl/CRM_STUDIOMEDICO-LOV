// =====================================================================
// Layer dati dell'applicazione — tutte le letture e scritture passano da qui.
// Espone hook React Query (useListCompanies, useCreateVisit, …) e i relativi
// tipi, implementati sopra Supabase. Le pagine importano solo da "@/lib/api".
//
// Convenzione: il database usa snake_case, l'app usa camelCase. La conversione
// è automatica (camelize/snakeize), quindi le pagine lavorano sempre in camelCase.
// =====================================================================
import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryResult,
  type UseMutationResult,
  type UseQueryOptions,
} from "@tanstack/react-query";
import { supabase } from "./supabase";

// Opzioni React Query stile Orval: le pagine passano { query: { enabled } } come 2° argomento.
type QueryOpt<T> = { query?: Partial<UseQueryOptions<T, Error, T>>; request?: unknown };

// Union letterali (identiche al client generato)
export type VisitType = "preventiva" | "periodica" | "straordinaria" | "rientro";
export type VisitStatus = "pianificata" | "effettuata" | "annullata" | "rimandata";
export type VisitOutcome = "idoneo" | "idoneo_con_limitazioni" | "non_idoneo" | "sospeso";
export type LocationType = "legale" | "operativa";
export type DeadlineStatus = "scaduta" | "in_scadenza_30" | "in_scadenza_60" | "in_scadenza_90" | "ok";

// ---------------------------------------------------------------------
// TIPI (identici a quelli del client generato)
// ---------------------------------------------------------------------
export interface Company {
  id: number; businessName: string;
  vatNumber?: string | null; taxCode?: string | null; address?: string | null;
  city?: string | null; province?: string | null; postalCode?: string | null;
  email?: string | null; phone?: string | null; contactName?: string | null;
  contactRole?: string | null; notes?: string | null; doctorId?: number | null;
  createdAt: string; updatedAt?: string | null;
  doctorFirstName?: string | null; doctorLastName?: string | null;
}
export interface CompanyInput {
  businessName: string; vatNumber?: string; taxCode?: string; address?: string;
  city?: string; province?: string; postalCode?: string; email?: string;
  phone?: string; contactName?: string; contactRole?: string; notes?: string;
  doctorId?: number | null;
}
export type CompanyUpdate = Partial<CompanyInput>;

export interface Doctor {
  id: number; firstName: string; lastName: string;
  email?: string | null; phone?: string | null; licenseNumber?: string | null;
  notes?: string | null; active: boolean; createdAt: string;
}
export interface DoctorInput {
  firstName: string; lastName: string; email?: string; phone?: string;
  licenseNumber?: string; notes?: string; active?: boolean;
}
export type DoctorUpdate = Partial<DoctorInput>;

export interface Protocol {
  id: number; name: string; description?: string | null;
  visitType: VisitType; intervalMonths: number; notes?: string | null;
  active: boolean; createdAt: string;
}
export interface ProtocolInput {
  name: string; description?: string; visitType: VisitType;
  intervalMonths: number; notes?: string; active?: boolean;
}
export type ProtocolUpdate = Partial<ProtocolInput>;

export interface JobTitle {
  id: number; name: string; description?: string | null;
  active: boolean; createdAt: string; updatedAt?: string | null;
}
export interface JobTitleInput { name: string; description?: string; active?: boolean; }
export type JobTitleUpdate = Partial<JobTitleInput>;

export interface Employee {
  id: number; companyId: number; protocolId?: number | null;
  firstName: string; lastName: string; taxCode?: string | null;
  birthDate?: string | null; jobTitle?: string | null; department?: string | null;
  workplace?: string | null; riskNotes?: string | null; active: boolean;
  hireDate?: string | null; createdAt: string; updatedAt?: string | null;
  companyName?: string | null; protocolName?: string | null;
}
export interface EmployeeInput {
  companyId: number; protocolId?: number; firstName: string; lastName: string;
  taxCode?: string; birthDate?: string; jobTitle?: string; department?: string;
  workplace?: string; riskNotes?: string; active?: boolean; hireDate?: string;
}
export type EmployeeUpdate = Partial<EmployeeInput>;

export interface Visit {
  id: number; employeeId: number; doctorId?: number | null; protocolId?: number | null;
  scheduledAt: string; durationMinutes?: number | null; visitType: VisitType;
  status: VisitStatus; outcome?: VisitOutcome | null; outcomeNotes?: string | null;
  nextVisitDate?: string | null; notes?: string | null;
  createdAt: string; updatedAt?: string | null;
  employeeFirstName?: string | null; employeeLastName?: string | null;
  companyName?: string | null; doctorFirstName?: string | null;
  doctorLastName?: string | null; protocolName?: string | null;
}
export interface VisitInput {
  employeeId: number; doctorId?: number; protocolId?: number; scheduledAt: string;
  durationMinutes?: number; visitType: VisitType; status?: VisitStatus; outcome?: VisitOutcome;
  outcomeNotes?: string; nextVisitDate?: string; notes?: string;
}
export type VisitUpdate = Partial<Omit<VisitInput, "employeeId">>;

export interface CompanyLocation {
  id: number; companyId: number; locationType: LocationType;
  name?: string | null; address?: string | null; city?: string | null;
  province?: string | null; postalCode?: string | null; phone?: string | null;
  email?: string | null; notes?: string | null;
  createdAt: string; updatedAt?: string | null;
}
export interface CompanyLocationInput {
  companyId: number; locationType: LocationType; name?: string; address?: string;
  city?: string; province?: string; postalCode?: string; phone?: string;
  email?: string; notes?: string;
}
export type CompanyLocationUpdate = Partial<Omit<CompanyLocationInput, "companyId">>;

export interface DashboardSummary {
  scadute: number; inScadenza30: number; inScadenza60: number; inScadenza90: number;
  totalEmployees: number; totalCompanies: number; todayVisitsCount: number;
}
export interface EmployeeDeadline {
  employeeId: number; firstName: string; lastName: string;
  taxCode?: string | null; jobTitle?: string | null; companyId: number;
  companyName: string; protocolId?: number | null; protocolName?: string | null;
  intervalMonths?: number | null; lastVisitDate?: string | null;
  nextDueDate?: string | null; deadlineStatus?: DeadlineStatus | null;
}

export type ListCompaniesParams = { search?: string };
export type ListEmployeesParams = { company_id?: number; search?: string; active?: boolean };
export type ListVisitsParams = {
  employee_id?: number; doctor_id?: number; company_id?: number;
  date_from?: string; date_to?: string; status?: string;
};
export type ListDeadlinesParams = { company_id?: number; days?: number; status?: string };
export type ListTodayVisitsParams = { doctor_id?: number };

// ---------------------------------------------------------------------
// MAPPER camelCase <-> snake_case
// ---------------------------------------------------------------------
const toCamel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const toSnake = (k: string) => k.replace(/[A-Z]/g, (m) => "_" + m.toLowerCase());

/** Converte una riga DB (snake) in oggetto camelCase, ignorando le chiavi indicate (embed annidati). */
function camelize<T>(row: Record<string, unknown>, skip: string[] = []): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (skip.includes(k)) continue;
    out[toCamel(k)] = v;
  }
  return out as T;
}

/** Converte un input camelCase in oggetto snake_case per insert/update. Rimuove undefined. */
function snakeize(obj: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    out[toSnake(k)] = v;
  }
  return out;
}

// Helper che lanciano l'errore Supabase così React Query attiva gli onError delle pagine.
type SbResult = { data: unknown; error: unknown };
async function rowsOf(p: PromiseLike<SbResult>): Promise<Record<string, unknown>[]> {
  const { data, error } = await p;
  if (error) throw error;
  return (data ?? []) as Record<string, unknown>[];
}
async function oneOf(p: PromiseLike<SbResult>): Promise<Record<string, unknown>> {
  const { data, error } = await p;
  if (error) throw error;
  return data as Record<string, unknown>;
}

// ---------------------------------------------------------------------
// QUERY KEYS (usate dalle pagine per invalidare la cache)
// ---------------------------------------------------------------------
export const getListCompaniesQueryKey = (_params?: unknown) => ["listCompanies"] as const;
export const getListDoctorsQueryKey = (_params?: unknown) => ["listDoctors"] as const;
export const getListProtocolsQueryKey = (_params?: unknown) => ["listProtocols"] as const;
export const getListJobTitlesQueryKey = (_params?: unknown) => ["listJobTitles"] as const;
export const getListEmployeesQueryKey = (_params?: unknown) => ["listEmployees"] as const;
export const getListVisitsQueryKey = (_params?: unknown) => ["listVisits"] as const;

// =====================================================================
// COMPANIES (con join sul medico competente assegnato)
// =====================================================================
const COMPANY_SELECT = "*, doctors(first_name, last_name)";
function mapCompany(r: Record<string, unknown>): Company {
  const c = camelize<Company>(r, ["doctors"]);
  const doc = r.doctors as { first_name?: string; last_name?: string } | null;
  c.doctorFirstName = doc?.first_name ?? null;
  c.doctorLastName = doc?.last_name ?? null;
  return c;
}
export async function listCompanies(params?: ListCompaniesParams): Promise<Company[]> {
  let q = supabase.from("companies").select(COMPANY_SELECT).order("business_name");
  if (params?.search) q = q.ilike("business_name", `%${params.search}%`);
  const rows = await rowsOf(q);
  return rows.map(mapCompany);
}
export const useListCompanies = (params?: ListCompaniesParams, options?: QueryOpt<Company[]>): UseQueryResult<Company[]> =>
  useQuery({ queryKey: ["listCompanies", params ?? {}], queryFn: () => listCompanies(params), ...(options?.query ?? {}) });

export async function createCompany(data: CompanyInput): Promise<Company> {
  const row = await oneOf(supabase.from("companies").insert(snakeize(data)).select(COMPANY_SELECT).single());
  return mapCompany(row);
}
export async function updateCompany(id: number, data: CompanyUpdate): Promise<Company> {
  const row = await oneOf(supabase.from("companies").update(snakeize(data)).eq("id", id).select(COMPANY_SELECT).single());
  return mapCompany(row);
}
export async function deleteCompany(id: number): Promise<void> {
  const { error } = await supabase.from("companies").delete().eq("id", id);
  if (error) throw error;
}
export const useCreateCompany = (): UseMutationResult<Company, unknown, { data: CompanyInput }> =>
  useMutation({ mutationFn: ({ data }) => createCompany(data) });
export const useUpdateCompany = (): UseMutationResult<Company, unknown, { id: number; data: CompanyUpdate }> =>
  useMutation({ mutationFn: ({ id, data }) => updateCompany(id, data) });
export const useDeleteCompany = (): UseMutationResult<void, unknown, { id: number }> =>
  useMutation({ mutationFn: ({ id }) => deleteCompany(id) });

// =====================================================================
// DOCTORS
// =====================================================================
export async function listDoctors(): Promise<Doctor[]> {
  const rows = await rowsOf(supabase.from("doctors").select("*").order("last_name"));
  return rows.map((r) => camelize<Doctor>(r));
}
export const useListDoctors = (options?: QueryOpt<Doctor[]>): UseQueryResult<Doctor[]> =>
  useQuery({ queryKey: ["listDoctors"], queryFn: listDoctors, ...(options?.query ?? {}) });

export async function createDoctor(data: DoctorInput): Promise<Doctor> {
  const row = await oneOf(supabase.from("doctors").insert(snakeize(data)).select().single());
  return camelize<Doctor>(row);
}
export async function updateDoctor(id: number, data: DoctorUpdate): Promise<Doctor> {
  const row = await oneOf(supabase.from("doctors").update(snakeize(data)).eq("id", id).select().single());
  return camelize<Doctor>(row);
}
export async function deleteDoctor(id: number): Promise<void> {
  const { error } = await supabase.from("doctors").delete().eq("id", id);
  if (error) throw error;
}
export const useCreateDoctor = (): UseMutationResult<Doctor, unknown, { data: DoctorInput }> =>
  useMutation({ mutationFn: ({ data }) => createDoctor(data) });
export const useUpdateDoctor = (): UseMutationResult<Doctor, unknown, { id: number; data: DoctorUpdate }> =>
  useMutation({ mutationFn: ({ id, data }) => updateDoctor(id, data) });
export const useDeleteDoctor = (): UseMutationResult<void, unknown, { id: number }> =>
  useMutation({ mutationFn: ({ id }) => deleteDoctor(id) });

// =====================================================================
// PROTOCOLS
// =====================================================================
export async function listProtocols(): Promise<Protocol[]> {
  const rows = await rowsOf(supabase.from("protocols").select("*").order("name"));
  return rows.map((r) => camelize<Protocol>(r));
}
export const useListProtocols = (options?: QueryOpt<Protocol[]>): UseQueryResult<Protocol[]> =>
  useQuery({ queryKey: ["listProtocols"], queryFn: listProtocols, ...(options?.query ?? {}) });

export async function createProtocol(data: ProtocolInput): Promise<Protocol> {
  const row = await oneOf(supabase.from("protocols").insert(snakeize(data)).select().single());
  return camelize<Protocol>(row);
}
export async function updateProtocol(id: number, data: ProtocolUpdate): Promise<Protocol> {
  const row = await oneOf(supabase.from("protocols").update(snakeize(data)).eq("id", id).select().single());
  return camelize<Protocol>(row);
}
export async function deleteProtocol(id: number): Promise<void> {
  const { error } = await supabase.from("protocols").delete().eq("id", id);
  if (error) throw error;
}
export const useCreateProtocol = (): UseMutationResult<Protocol, unknown, { data: ProtocolInput }> =>
  useMutation({ mutationFn: ({ data }) => createProtocol(data) });
export const useUpdateProtocol = (): UseMutationResult<Protocol, unknown, { id: number; data: ProtocolUpdate }> =>
  useMutation({ mutationFn: ({ id, data }) => updateProtocol(id, data) });
export const useDeleteProtocol = (): UseMutationResult<void, unknown, { id: number }> =>
  useMutation({ mutationFn: ({ id }) => deleteProtocol(id) });

// =====================================================================
// JOB TITLES (mansioni)
// =====================================================================
export async function listJobTitles(): Promise<JobTitle[]> {
  const rows = await rowsOf(supabase.from("job_titles").select("*").order("name"));
  return rows.map((r) => camelize<JobTitle>(r));
}
export const useListJobTitles = (options?: QueryOpt<JobTitle[]>): UseQueryResult<JobTitle[]> =>
  useQuery({ queryKey: ["listJobTitles"], queryFn: listJobTitles, ...(options?.query ?? {}) });

export async function createJobTitle(data: JobTitleInput): Promise<JobTitle> {
  const row = await oneOf(supabase.from("job_titles").insert(snakeize(data)).select().single());
  return camelize<JobTitle>(row);
}
export async function updateJobTitle(id: number, data: JobTitleUpdate): Promise<JobTitle> {
  const row = await oneOf(supabase.from("job_titles").update(snakeize(data)).eq("id", id).select().single());
  return camelize<JobTitle>(row);
}
export async function deleteJobTitle(id: number): Promise<void> {
  const { error } = await supabase.from("job_titles").delete().eq("id", id);
  if (error) throw error;
}
export const useCreateJobTitle = (): UseMutationResult<JobTitle, unknown, { data: JobTitleInput }> =>
  useMutation({ mutationFn: ({ data }) => createJobTitle(data) });
export const useUpdateJobTitle = (): UseMutationResult<JobTitle, unknown, { id: number; data: JobTitleUpdate }> =>
  useMutation({ mutationFn: ({ id, data }) => updateJobTitle(id, data) });
export const useDeleteJobTitle = (): UseMutationResult<void, unknown, { id: number }> =>
  useMutation({ mutationFn: ({ id }) => deleteJobTitle(id) });

// =====================================================================
// EMPLOYEES (con join azienda + protocollo)
// =====================================================================
// NB: si specifica la FK esatta (employees_protocol_id_fkey) perché tra employees
// e protocols esistono DUE relazioni (protocol_id diretto + tabella ponte
// employee_protocols): senza il "!fkey" Supabase non saprebbe quale usare.
const EMP_SELECT = "*, companies(business_name), protocols!employees_protocol_id_fkey(name)";
function mapEmployee(r: Record<string, unknown>): Employee {
  const e = camelize<Employee>(r, ["companies", "protocols"]);
  const co = r.companies as { business_name?: string } | null;
  const pr = r.protocols as { name?: string } | null;
  e.companyName = co?.business_name ?? null;
  e.protocolName = pr?.name ?? null;
  return e;
}
export async function listEmployees(params?: ListEmployeesParams): Promise<Employee[]> {
  let q = supabase.from("employees").select(EMP_SELECT).order("last_name");
  if (params?.company_id != null) q = q.eq("company_id", params.company_id);
  if (params?.active != null) q = q.eq("active", params.active);
  if (params?.search) {
    const s = `%${params.search}%`;
    q = q.or(`first_name.ilike.${s},last_name.ilike.${s},tax_code.ilike.${s}`);
  }
  const rows = await rowsOf(q);
  return rows.map(mapEmployee);
}
export const useListEmployees = (params?: ListEmployeesParams, options?: QueryOpt<Employee[]>): UseQueryResult<Employee[]> =>
  useQuery({ queryKey: ["listEmployees", params ?? {}], queryFn: () => listEmployees(params), ...(options?.query ?? {}) });

export async function createEmployee(data: EmployeeInput): Promise<Employee> {
  const row = await oneOf(supabase.from("employees").insert(snakeize(data)).select(EMP_SELECT).single());
  return mapEmployee(row);
}
export async function updateEmployee(id: number, data: EmployeeUpdate): Promise<Employee> {
  const row = await oneOf(supabase.from("employees").update(snakeize(data)).eq("id", id).select(EMP_SELECT).single());
  return mapEmployee(row);
}
export async function deleteEmployee(id: number): Promise<void> {
  const { error } = await supabase.from("employees").delete().eq("id", id);
  if (error) throw error;
}
export const useCreateEmployee = (): UseMutationResult<Employee, unknown, { data: EmployeeInput }> =>
  useMutation({ mutationFn: ({ data }) => createEmployee(data) });
export const useUpdateEmployee = (): UseMutationResult<Employee, unknown, { id: number; data: EmployeeUpdate }> =>
  useMutation({ mutationFn: ({ id, data }) => updateEmployee(id, data) });
export const useDeleteEmployee = (): UseMutationResult<void, unknown, { id: number }> =>
  useMutation({ mutationFn: ({ id }) => deleteEmployee(id) });

// =====================================================================
// VISITS (con join dipendente -> azienda, medico, protocollo)
// =====================================================================
const VISIT_SELECT =
  "*, employees!inner(first_name, last_name, companies(business_name)), doctors(first_name, last_name), protocols(name)";
function mapVisit(r: Record<string, unknown>): Visit {
  const v = camelize<Visit>(r, ["employees", "doctors", "protocols"]);
  const emp = r.employees as { first_name?: string; last_name?: string; companies?: { business_name?: string } } | null;
  const doc = r.doctors as { first_name?: string; last_name?: string } | null;
  const pr = r.protocols as { name?: string } | null;
  v.employeeFirstName = emp?.first_name ?? null;
  v.employeeLastName = emp?.last_name ?? null;
  v.companyName = emp?.companies?.business_name ?? null;
  v.doctorFirstName = doc?.first_name ?? null;
  v.doctorLastName = doc?.last_name ?? null;
  v.protocolName = pr?.name ?? null;
  return v;
}
export async function listVisits(params?: ListVisitsParams): Promise<Visit[]> {
  let q = supabase.from("visits").select(VISIT_SELECT).order("scheduled_at");
  if (params?.employee_id != null) q = q.eq("employee_id", params.employee_id);
  if (params?.doctor_id != null) q = q.eq("doctor_id", params.doctor_id);
  if (params?.company_id != null) q = q.eq("employees.company_id", params.company_id);
  if (params?.status) q = q.eq("status", params.status);
  if (params?.date_from) q = q.gte("scheduled_at", params.date_from);
  if (params?.date_to) q = q.lte("scheduled_at", params.date_to);
  const rows = await rowsOf(q);
  return rows.map(mapVisit);
}
export const useListVisits = (params?: ListVisitsParams, options?: QueryOpt<Visit[]>): UseQueryResult<Visit[]> =>
  useQuery({ queryKey: ["listVisits", params ?? {}], queryFn: () => listVisits(params), ...(options?.query ?? {}) });

// I campi datetime-local danno un'ora LOCALE senza fuso (es. "2026-07-27T21:00").
// Va convertita in ISO/UTC prima di salvarla su una colonna timestamptz, altrimenti
// Postgres la interpreta come UTC e l'orario "slitta" dell'offset del fuso a ogni salvataggio.
// new Date(stringa-locale).toISOString() è idempotente sulle stringhe già in ISO (es. dal drag&drop).
function withUtcScheduledAt<T extends { scheduledAt?: string }>(data: T): T {
  if (typeof data.scheduledAt === "string" && data.scheduledAt) {
    return { ...data, scheduledAt: new Date(data.scheduledAt).toISOString() };
  }
  return data;
}
export async function createVisit(data: VisitInput): Promise<Visit> {
  const row = await oneOf(supabase.from("visits").insert(snakeize(withUtcScheduledAt(data))).select(VISIT_SELECT).single());
  return mapVisit(row);
}
export async function updateVisit(id: number, data: VisitUpdate): Promise<Visit> {
  const row = await oneOf(supabase.from("visits").update(snakeize(withUtcScheduledAt(data))).eq("id", id).select(VISIT_SELECT).single());
  return mapVisit(row);
}
export async function deleteVisit(id: number): Promise<void> {
  const { error } = await supabase.from("visits").delete().eq("id", id);
  if (error) throw error;
}
// Ogni modifica a una visita può cambiare le scadenze calcolate e i KPI:
// invalidiamo centralmente così previsioni/dashboard si aggiornano da qualsiasi pagina.
function invalidateVisitRelated(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["listVisits"] });
  qc.invalidateQueries({ queryKey: ["listTodayVisits"] });
  qc.invalidateQueries({ queryKey: ["listDeadlines"] });
  qc.invalidateQueries({ queryKey: ["dashboardSummary"] });
}
export const useCreateVisit = (): UseMutationResult<Visit, unknown, { data: VisitInput }> => {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ data }) => createVisit(data), onSuccess: () => invalidateVisitRelated(qc) });
};
export const useUpdateVisit = (): UseMutationResult<Visit, unknown, { id: number; data: VisitUpdate }> => {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, data }) => updateVisit(id, data), onSuccess: () => invalidateVisitRelated(qc) });
};
export const useDeleteVisit = (): UseMutationResult<void, unknown, { id: number }> => {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id }) => deleteVisit(id), onSuccess: () => invalidateVisitRelated(qc) });
};

// =====================================================================
// COMPANY LOCATIONS
// =====================================================================
export async function listCompanyLocations(companyId: number): Promise<CompanyLocation[]> {
  const rows = await rowsOf(supabase.from("company_locations").select("*").eq("company_id", companyId).order("id"),
  );
  return rows.map((r) => camelize<CompanyLocation>(r));
}
export const useListCompanyLocations = (companyId: number, options?: QueryOpt<CompanyLocation[]>): UseQueryResult<CompanyLocation[]> =>
  useQuery({ queryKey: ["listCompanyLocations", companyId], queryFn: () => listCompanyLocations(companyId), ...(options?.query ?? {}) });

export async function createCompanyLocation(data: CompanyLocationInput): Promise<CompanyLocation> {
  const row = await oneOf(supabase.from("company_locations").insert(snakeize(data)).select().single());
  return camelize<CompanyLocation>(row);
}
export async function updateCompanyLocation(id: number, data: CompanyLocationUpdate): Promise<CompanyLocation> {
  const row = await oneOf(supabase.from("company_locations").update(snakeize(data)).eq("id", id).select().single());
  return camelize<CompanyLocation>(row);
}
export async function deleteCompanyLocation(id: number): Promise<void> {
  const { error } = await supabase.from("company_locations").delete().eq("id", id);
  if (error) throw error;
}
export const useCreateCompanyLocation = (): UseMutationResult<CompanyLocation, unknown, { data: CompanyLocationInput }> =>
  useMutation({ mutationFn: ({ data }) => createCompanyLocation(data) });
export const useUpdateCompanyLocation = (): UseMutationResult<CompanyLocation, unknown, { id: number; data: CompanyLocationUpdate }> =>
  useMutation({ mutationFn: ({ id, data }) => updateCompanyLocation(id, data) });
export const useDeleteCompanyLocation = (): UseMutationResult<void, unknown, { id: number }> =>
  useMutation({ mutationFn: ({ id }) => deleteCompanyLocation(id) });

// =====================================================================
// DASHBOARD (vista scadenze + RPC riepilogo)
// =====================================================================
export async function listDeadlines(params?: ListDeadlinesParams): Promise<EmployeeDeadline[]> {
  let q = supabase.from("employee_deadlines").select("*");
  if (params?.company_id != null) q = q.eq("company_id", params.company_id);
  if (params?.status) q = q.eq("deadline_status", params.status);
  if (params?.days != null) {
    const limit = new Date();
    limit.setDate(limit.getDate() + params.days);
    const iso = limit.toISOString().slice(0, 10);
    q = q.or(`next_due_date.is.null,next_due_date.lt.${iso}`);
  }
  const rows = await rowsOf(q);
  const list = rows.map((r) => camelize<EmployeeDeadline>(r));
  // Ordine come nel backend: per scadenza crescente, i null (mai visitati) in cima.
  return list.sort((a, b) => {
    if (!a.nextDueDate && !b.nextDueDate) return 0;
    if (!a.nextDueDate) return -1;
    if (!b.nextDueDate) return 1;
    return a.nextDueDate < b.nextDueDate ? -1 : a.nextDueDate > b.nextDueDate ? 1 : 0;
  });
}
export const useListDeadlines = (params?: ListDeadlinesParams, options?: QueryOpt<EmployeeDeadline[]>): UseQueryResult<EmployeeDeadline[]> =>
  useQuery({ queryKey: ["listDeadlines", params ?? {}], queryFn: () => listDeadlines(params), ...(options?.query ?? {}) });

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const { data, error } = await supabase.rpc("dashboard_summary");
  if (error) throw error;
  return data as DashboardSummary;
}
export const useGetDashboardSummary = (options?: QueryOpt<DashboardSummary>): UseQueryResult<DashboardSummary> =>
  useQuery({ queryKey: ["dashboardSummary"], queryFn: getDashboardSummary, ...(options?.query ?? {}) });

export async function listTodayVisits(params?: ListTodayVisitsParams): Promise<Visit[]> {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 1);
  let q = supabase
    .from("visits")
    .select(VISIT_SELECT)
    .gte("scheduled_at", start.toISOString())
    .lt("scheduled_at", end.toISOString())
    .order("scheduled_at");
  if (params?.doctor_id != null) q = q.eq("doctor_id", params.doctor_id);
  const rows = await rowsOf(q);
  return rows.map(mapVisit);
}
export const useListTodayVisits = (params?: ListTodayVisitsParams, options?: QueryOpt<Visit[]>): UseQueryResult<Visit[]> =>
  useQuery({ queryKey: ["listTodayVisits", params ?? {}], queryFn: () => listTodayVisits(params), ...(options?.query ?? {}) });

// =====================================================================
// RELAZIONI molti-a-molti (mansioni <-> protocolli, dipendente <-> ...)
// =====================================================================
export async function getJobTitleProtocols(id: number): Promise<Protocol[]> {
  const rows = await rowsOf(supabase.from("job_title_protocols").select("protocols(*)").eq("job_title_id", id),
  );
  return rows.map((r) => camelize<Protocol>(r.protocols as Record<string, unknown>));
}
export async function setJobTitleProtocols(id: number, body: { protocolIds: number[] }): Promise<void> {
  const del = await supabase.from("job_title_protocols").delete().eq("job_title_id", id);
  if (del.error) throw del.error;
  if (body.protocolIds.length === 0) return;
  const ins = await supabase.from("job_title_protocols").insert(
    body.protocolIds.map((pid) => ({ job_title_id: id, protocol_id: pid })),
  );
  if (ins.error) throw ins.error;
}
export const useGetJobTitleProtocols = (id: number, options?: QueryOpt<Protocol[]>): UseQueryResult<Protocol[]> =>
  useQuery({ queryKey: ["jobTitleProtocols", id], queryFn: () => getJobTitleProtocols(id), ...(options?.query ?? {}) });

export async function getEmployeeJobTitles(id: number): Promise<JobTitle[]> {
  const rows = await rowsOf(supabase.from("employee_job_titles").select("job_titles(*)").eq("employee_id", id),
  );
  return rows.map((r) => camelize<JobTitle>(r.job_titles as Record<string, unknown>));
}
export async function setEmployeeJobTitles(id: number, body: { jobTitleIds: number[] }): Promise<void> {
  const del = await supabase.from("employee_job_titles").delete().eq("employee_id", id);
  if (del.error) throw del.error;
  if (body.jobTitleIds.length === 0) return;
  const ins = await supabase.from("employee_job_titles").insert(
    body.jobTitleIds.map((jid) => ({ employee_id: id, job_title_id: jid })),
  );
  if (ins.error) throw ins.error;
}
export const useGetEmployeeJobTitles = (id: number, options?: QueryOpt<JobTitle[]>): UseQueryResult<JobTitle[]> =>
  useQuery({ queryKey: ["employeeJobTitles", id], queryFn: () => getEmployeeJobTitles(id), ...(options?.query ?? {}) });

export async function getEmployeeProtocols(id: number): Promise<Protocol[]> {
  const rows = await rowsOf(supabase.from("employee_protocols").select("protocols(*)").eq("employee_id", id),
  );
  return rows.map((r) => camelize<Protocol>(r.protocols as Record<string, unknown>));
}
export async function setEmployeeProtocols(id: number, body: { protocolIds: number[] }): Promise<void> {
  const del = await supabase.from("employee_protocols").delete().eq("employee_id", id);
  if (del.error) throw del.error;
  if (body.protocolIds.length === 0) return;
  const ins = await supabase.from("employee_protocols").insert(
    body.protocolIds.map((pid) => ({ employee_id: id, protocol_id: pid })),
  );
  if (ins.error) throw ins.error;
}
export const useGetEmployeeProtocols = (id: number, options?: QueryOpt<Protocol[]>): UseQueryResult<Protocol[]> =>
  useQuery({ queryKey: ["employeeProtocols", id], queryFn: () => getEmployeeProtocols(id), ...(options?.query ?? {}) });
