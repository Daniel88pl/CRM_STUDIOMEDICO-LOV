// =====================================================================
// Import dei certificati di idoneità in PDF.
//
// Tutto avviene nel browser: il PDF viene letto qui e i dati vanno solo al
// tuo Supabase. Nessun servizio esterno, nessun dato sanitario di terzi.
//
// Due passaggi distinti:
//   1. estrazione del testo (unpdf)  → un unico blocco di testo senza a-capo
//   2. interpretazione del testo     → template per formato (vedi TEMPLATES)
// Un medico con un gestionale diverso richiede un template nuovo.
// =====================================================================
import { extractText, getDocumentProxy } from "unpdf";
import { supabase } from "./supabase";
import {
  createCompany, createDoctor, createProtocol, createJobTitle,
  createEmployee, updateEmployee, createVisit,
  setEmployeeProtocols, setEmployeeJobTitles,
  type VisitType, type VisitOutcome,
} from "./api";

// ---------------------------------------------------------------------
// Tipi
// ---------------------------------------------------------------------
export interface ParsedWorker {
  lastName: string | null;
  firstName: string | null;
  raw: string | null;
  cf: string | null;
  birthDate: string | null;
  birthPlace: string | null;
}
export interface CfCheck {
  valid: boolean;
  okLast?: boolean;
  okFirst?: boolean;
  okBirth?: boolean | null;
  reason?: string;
}
export interface ParsedCertificate {
  template: string;
  azienda: string | null;
  lavoratore: ParsedWorker;
  cfCheck: CfCheck;
  mansione: string | null;
  fattoriRischio: string[];
  accertamenti: string | null;
  giudizio: { raw: string | null; outcome: string | null };
  tipologia: { raw: string | null; visitType: string | null };
  periodicita: { raw: string | null; intervalMonths: number | null };
  dataVisita: string | null;
  dataGiudizio: string | null;
  prossimaVisitaPdf: string | null; // solo informativa: vince il calcolo del CRM
  medico: string | null;
}

export type MatchStatus = "TROVATO" | "SIMILE" | "NUOVO";
export interface NamedRow { id: number; name: string }
export interface MatchResult {
  status: MatchStatus;
  match: NamedRow | null;
  score: number;
  candidates: { row: NamedRow; score: number }[];
}

// ---------------------------------------------------------------------
// Mappature dominio
// ---------------------------------------------------------------------
const PERIODICITA_MESI: Record<string, number> = {
  semestrale: 6, annuale: 12, biennale: 24, triennale: 36, quadriennale: 48, quinquennale: 60,
};
const TIPOLOGIA_MAP: Record<string, string> = {
  "visita preventiva": "preventiva",
  "visita periodica": "periodica",
  "visita straordinaria": "straordinaria",
  "visita di rientro": "rientro",
  "visita su richiesta": "straordinaria",
  "visita di cambio mansione": "preventiva",
};
const GIUDIZIO_MAP: [RegExp, string][] = [
  [/non\s+idoneo/i, "non_idoneo"],
  [/idoneo\s+con\s+(prescrizioni|limitazioni)/i, "idoneo_con_limitazioni"],
  [/sospeso|sospensione/i, "sospeso"],
  [/idoneo/i, "idoneo"], // per ultimo: caso più generico
];

// ---------------------------------------------------------------------
// Utility di testo
// ---------------------------------------------------------------------
const STOPWORDS = new Set(["di","dei","del","della","delle","dello","da","e","a","al","alla","il","lo","la","i","gli","le","per","con","su","in"]);

export function normalize(s: string | null): string {
  return (s || "")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
function tokens(s: string | null): string[] {
  return normalize(s).split(" ").filter((w) => w.length > 1 && !STOPWORDS.has(w));
}
export function similarity(a: string | null, b: string | null): number {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (A.size === 0 || B.size === 0) return 0;
  const inter = [...A].filter((x) => B.has(x)).length;
  return inter / new Set([...A, ...B]).size;
}
/** "Titolo VI, capo I, X" -> "X" ; "Art.15, comma 1: X" -> "X" */
export function stripLegalRef(s: string): string {
  return (s || "")
    .replace(/^Titolo\s+[IVXLC]+\s*,\s*capo\s+[IVXLC]+\s*,\s*/i, "")
    .replace(/^Art\.?\s*\d+\s*,\s*comma\s*\d+\s*:\s*/i, "")
    .trim();
}

/**
 * Soglie tarate su dati reali:
 *  - 1.00           = identico a meno di parole vuote  -> collega da solo
 *  - >= SIMILE_MIN  = potrebbe essere lo stesso        -> chiedi conferma
 *  - <  SIMILE_MIN  = nuovo, ma mostra comunque i candidati per sicurezza
 * Sbagliare chiedendo costa un clic; sbagliare creando un doppione costa ore.
 */
export const SIMILE_MIN = 0.15;

export function match(needle: string | null, rows: NamedRow[]): MatchResult {
  const n = normalize(needle);
  const scored = rows
    .map((row) => ({ row, score: +similarity(needle, row.name).toFixed(2) }))
    .sort((a, b) => b.score - a.score);
  const candidates = scored.filter((s) => s.score > 0).slice(0, 3);

  const exact = rows.find((r) => normalize(r.name) === n);
  if (exact) return { status: "TROVATO", match: exact, score: 1, candidates };

  const best = scored[0];
  if (best && best.score >= 1) return { status: "TROVATO", match: best.row, score: best.score, candidates };
  if (best && best.score >= SIMILE_MIN) return { status: "SIMILE", match: best.row, score: best.score, candidates };
  return { status: "NUOVO", match: null, score: best?.score ?? 0, candidates };
}

// ---------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------
/** Testo compreso fra un'etichetta e la successiva (il PDF non ha a-capo). */
function between(text: string, startLabel: string, endLabels: string[]): string | null {
  const start = new RegExp(startLabel, "i").exec(text);
  if (!start) return null;
  const from = start.index + start[0].length;
  let end = text.length;
  for (const lbl of endLabels) {
    const m = new RegExp(lbl, "i").exec(text.slice(from));
    if (m && from + m.index < end) end = from + m.index;
  }
  return text.slice(from, end).trim().replace(/\s+/g, " ") || null;
}

/** "29/12/2025" -> "2025-12-29" (ISO, richiesto da Postgres). */
export function toIsoDate(it: string | null): string | null {
  if (!it) return null;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(it.trim());
  if (!m) return null;
  const [, d, mo, y] = m;
  const check = new Date(`${y}-${mo}-${d}T00:00:00Z`);
  if (isNaN(check.getTime()) || check.getUTCDate() !== +d || check.getUTCMonth() + 1 !== +mo) return null;
  return `${y}-${mo}-${d}`;
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** "ROSSI MARIO (45 anni)" -> Cognome Rossi, Nome Mario (convenzione dei certificati). */
function parseLavoratore(raw: string | null): ParsedWorker {
  if (!raw) return { lastName: null, firstName: null, raw: null, cf: null, birthDate: null, birthPlace: null };
  const clean = raw.replace(/\(\s*\d+\s*anni\s*\)/i, "").trim().replace(/\s+/g, " ");
  const parts = clean.split(" ").filter(Boolean);
  return {
    lastName: parts[0] ? titleCase(parts[0]) : null,
    firstName: parts.slice(1).map(titleCase).join(" ") || null,
    raw: clean, cf: null, birthDate: null, birthPlace: null,
  };
}

/** Verifica incrociata: il CF deve combaciare con cognome, nome e data di nascita letti. */
export function validateCf(cf: string | null, lastName: string | null, firstName: string | null, birthIso: string | null): CfCheck {
  if (!cf || cf.length !== 16) return { valid: false, reason: "Codice fiscale assente o non di 16 caratteri" };
  const consonants = (s: string | null) => (s || "").toUpperCase().replace(/[^A-Z]/g, "").replace(/[AEIOU]/g, "");
  const vowels = (s: string | null) => (s || "").toUpperCase().replace(/[^AEIOU]/g, "");
  const code = (s: string | null) => (consonants(s) + vowels(s) + "XXX").slice(0, 3);
  const okLast = code(lastName) === cf.slice(0, 3);
  const cons = consonants(firstName);
  const okFirst = code(firstName) === cf.slice(3, 6) || (cons.length >= 4 && cons[0] + cons[2] + cons[3] === cf.slice(3, 6));
  const MESI: Record<string, number> = { A:1,B:2,C:3,D:4,E:5,H:6,L:7,M:8,P:9,R:10,S:11,T:12 };
  let okBirth: boolean | null = null;
  if (birthIso) {
    const [y, m, d] = birthIso.split("-").map(Number);
    okBirth = cf.slice(6, 8) === String(y).slice(2) && MESI[cf[8]] === m && (+cf.slice(9, 11) % 40) === d;
  }
  return { valid: okLast && okFirst && okBirth !== false, okLast, okFirst, okBirth };
}

/** Template "bellucci" — Dr. Maurizio Bellucci / Medicina Legale Arezzo. */
function parseBellucci(text: string): ParsedCertificate {
  const t = text.replace(/\s+/g, " ").trim();
  const L = {
    azienda: "Azienda:", lavoratore: "Lavoratore:", cf: "CF:", nato: "Nato il:",
    luogo: " a: ", mansione: "Mansione:", fattori: "Fattori di rischio valutati",
    accertamenti: "Accertamenti integrativi eseguiti",
    giudizio: "Giudizio di idoneità alla mansione specifica:",
    dataVisita: "Data visita:", tipologia: "Tipologia:", periodicita: "Periodicità visita:",
    dataGiudizio: "Data giudizio:", entro: "nuova visita medica entro il",
  };

  const lav = parseLavoratore(between(t, L.lavoratore, [L.cf]));
  lav.cf = (between(t, L.cf, [L.nato]) || "").toUpperCase().replace(/[^A-Z0-9]/g, "") || null;
  lav.birthDate = toIsoDate(between(t, L.nato, [L.luogo, L.mansione]));
  lav.birthPlace = between(t, L.luogo, [L.mansione]);

  const fattoriRaw = between(t, `${L.fattori}[^-]*?e s\\.m\\.i\\.`, [L.accertamenti]);
  const fattoriRischio = (fattoriRaw || "")
    .split(";")
    .map((s) => s.trim().replace(/^-\s*/, "").replace(/^Altri rischi valutati:\s*/i, "").trim())
    .filter((s) => s.length > 1);

  const giudizioRaw = between(t, L.giudizio, [L.dataVisita]);
  const tipologiaRaw = between(t, L.tipologia, [L.periodicita]);
  const periodicitaRaw = between(t, L.periodicita, [L.dataGiudizio]);

  return {
    template: "bellucci",
    azienda: between(t, L.azienda, [L.lavoratore]),
    lavoratore: lav,
    cfCheck: validateCf(lav.cf, lav.lastName, lav.firstName, lav.birthDate),
    mansione: between(t, L.mansione, [L.fattori]),
    fattoriRischio,
    accertamenti: between(t, L.accertamenti, [L.giudizio]),
    giudizio: { raw: giudizioRaw, outcome: (GIUDIZIO_MAP.find(([re]) => re.test(giudizioRaw || "")) || [])[1] ?? null },
    tipologia: { raw: tipologiaRaw, visitType: TIPOLOGIA_MAP[(tipologiaRaw || "").toLowerCase().trim()] ?? null },
    periodicita: { raw: periodicitaRaw, intervalMonths: PERIODICITA_MESI[(periodicitaRaw || "").toLowerCase().trim()] ?? null },
    dataVisita: toIsoDate(between(t, L.dataVisita, [L.tipologia])),
    dataGiudizio: toIsoDate(between(t, L.dataGiudizio, ["Da sottoporre"])),
    prossimaVisitaPdf: toIsoDate(between(t, L.entro, ["previa"])),
    medico: between(t, "Il medico competente \\(", ["\\)"]),
  };
}

/** Template disponibili: riconosciuti da un'impronta nel testo. */
const TEMPLATES: { id: string; label: string; detect: RegExp; parse: (t: string) => ParsedCertificate }[] = [
  {
    id: "bellucci",
    label: "Dr. Maurizio Bellucci",
    detect: /Comunicazione del GIUDIZIO di IDONEITA'\s*alla MANSIONE SPECIFICA/i,
    parse: parseBellucci,
  },
];

export class UnknownTemplateError extends Error {
  constructor() { super("Formato del PDF non riconosciuto: non esiste ancora un template per questo medico/gestionale."); }
}

/** Estrae il testo del PDF (nel browser). */
export async function extractPdfText(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const pdf = await getDocumentProxy(buf);
  const { text } = await extractText(pdf, { mergePages: true });
  return text;
}

/** Legge il PDF e lo interpreta col template riconosciuto. */
export async function parsePdf(file: File): Promise<{ parsed: ParsedCertificate; rawText: string }> {
  const rawText = await extractPdfText(file);
  if (!rawText || rawText.trim().length < 50) {
    throw new Error("Nessun testo estratto: il PDF potrebbe essere una scansione (immagine). Servirebbe un OCR.");
  }
  const tpl = TEMPLATES.find((t) => t.detect.test(rawText.replace(/\s+/g, " ")));
  if (!tpl) throw new UnknownTemplateError();
  return { parsed: tpl.parse(rawText), rawText };
}

// ---------------------------------------------------------------------
// Confronto con l'anagrafica esistente
// ---------------------------------------------------------------------
export interface ExistingData {
  companies: NamedRow[];
  doctors: NamedRow[];
  jobTitles: NamedRow[];
  protocols: (NamedRow & { intervalMonths: number })[];
  employee: { id: number; firstName: string; lastName: string } | null; // trovato via CF
}

export async function loadExisting(cf: string | null): Promise<ExistingData> {
  const [c, d, j, p] = await Promise.all([
    supabase.from("companies").select("id,business_name"),
    supabase.from("doctors").select("id,first_name,last_name"),
    supabase.from("job_titles").select("id,name"),
    supabase.from("protocols").select("id,name,interval_months"),
  ]);
  for (const r of [c, d, j, p]) if (r.error) throw r.error;

  let employee = null as ExistingData["employee"];
  if (cf) {
    const e = await supabase.from("employees").select("id,first_name,last_name").eq("tax_code", cf).maybeSingle();
    if (e.error) throw e.error;
    if (e.data) employee = { id: e.data.id, firstName: e.data.first_name, lastName: e.data.last_name };
  }

  return {
    companies: (c.data ?? []).map((r) => ({ id: r.id, name: r.business_name })),
    doctors: (d.data ?? []).map((r) => ({ id: r.id, name: `${r.first_name} ${r.last_name}` })),
    jobTitles: (j.data ?? []).map((r) => ({ id: r.id, name: r.name })),
    protocols: (p.data ?? []).map((r) => ({ id: r.id, name: r.name, intervalMonths: r.interval_months })),
    employee,
  };
}

/** Una voce da risolvere nella schermata di revisione. */
export interface PlanItem {
  key: string;           // identificativo interno
  label: string;         // testo letto dal PDF
  kind: "company" | "doctor" | "jobTitle" | "protocol";
  result: MatchResult;
  /** decisione: id esistente da collegare, oppure "new" per crearlo */
  decision: number | "new";
}

export interface ImportPlan {
  parsed: ParsedCertificate;
  rawText: string;
  existing: ExistingData;
  items: PlanItem[];
  /** protocollo che determinerà la scadenza (scelto dall'utente) */
  deadlineProtocol: number | "new" | null;
}

export function buildPlan(parsed: ParsedCertificate, rawText: string, existing: ExistingData): ImportPlan {
  const items: PlanItem[] = [];

  const add = (key: string, kind: PlanItem["kind"], label: string | null, rows: NamedRow[]) => {
    if (!label) return;
    const result = match(label, rows);
    items.push({ key, kind, label, result, decision: result.status === "TROVATO" ? result.match!.id : "new" });
  };

  add("company", "company", parsed.azienda, existing.companies);
  add("doctor", "doctor", (parsed.medico || "").replace(/^Dr\.?\s*/i, "") || null, existing.doctors);
  add("jobTitle", "jobTitle", parsed.mansione, existing.jobTitles);
  parsed.fattoriRischio.forEach((f, i) => add(`protocol-${i}`, "protocol", stripLegalRef(f), existing.protocols));

  return { parsed, rawText, existing, items, deadlineProtocol: null };
}

// ---------------------------------------------------------------------
// Esecuzione dell'import
// ---------------------------------------------------------------------
export interface ImportResult {
  visitId: number;
  employeeId: number;
  created: string[];   // cosa è stato creato ex-novo
  nextDueDate: string; // scadenza calcolata dal CRM
}

/** "Maurizio Bellucci" -> { firstName: "Maurizio", lastName: "Bellucci" } (per i medici: Nome Cognome). */
function splitDoctorName(full: string): { firstName: string; lastName: string } {
  const parts = full.trim().split(/\s+/);
  if (parts.length === 1) return { firstName: parts[0], lastName: parts[0] };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

/**
 * Applica il piano: crea ciò che manca, crea la visita "effettuata" e allega il PDF.
 * La prossima scadenza NON viene scritta: la calcola il database (trigger + vista),
 * coerentemente con la scelta "vince il calcolo del CRM".
 */
export async function executeImport(plan: ImportPlan, file: File): Promise<ImportResult> {
  const { parsed, rawText, items } = plan;
  const created: string[] = [];
  const item = (key: string) => items.find((i) => i.key === key);

  if (!parsed.dataVisita) throw new Error("Data della visita non leggibile dal PDF: impossibile procedere.");
  if (plan.deadlineProtocol == null) throw new Error("Scegli il protocollo che determina la scadenza.");

  // --- Azienda ---
  const cItem = item("company");
  let companyId: number;
  if (cItem?.decision === "new") {
    companyId = (await createCompany({ businessName: cItem.label })).id;
    created.push(`Azienda "${cItem.label}"`);
  } else if (cItem) companyId = cItem.decision as number;
  else throw new Error("Azienda non leggibile dal PDF.");

  // --- Medico ---
  const dItem = item("doctor");
  let doctorId: number | undefined;
  if (dItem?.decision === "new") {
    const { firstName, lastName } = splitDoctorName(dItem.label);
    doctorId = (await createDoctor({ firstName, lastName, notes: "Medico esterno, creato dall'import di un PDF." })).id;
    created.push(`Medico "${dItem.label}"`);
  } else if (dItem) doctorId = dItem.decision as number;

  // --- Protocolli dai fattori di rischio ---
  const protocolIds: number[] = [];
  for (const p of items.filter((i) => i.kind === "protocol")) {
    if (p.decision === "new") {
      const np = await createProtocol({
        name: p.label,
        visitType: "periodica",
        intervalMonths: parsed.periodicita.intervalMonths ?? 12,
        description: "Fattore di rischio importato da un certificato PDF.",
      });
      protocolIds.push(np.id);
      created.push(`Protocollo "${p.label}"`);
    } else protocolIds.push(p.decision as number);
  }

  // --- Protocollo che guida la scadenza ---
  let deadlineProtocolId: number;
  if (plan.deadlineProtocol === "new") {
    const np = await createProtocol({
      name: `${parsed.mansione ?? "Sorveglianza"} — ${parsed.periodicita.raw ?? ""}`.trim(),
      visitType: "periodica",
      intervalMonths: parsed.periodicita.intervalMonths ?? 12,
      description: "Protocollo creato dall'import di un certificato PDF.",
    });
    deadlineProtocolId = np.id;
    created.push(`Protocollo "${np.name}"`);
  } else deadlineProtocolId = plan.deadlineProtocol;

  // --- Mansione ---
  const jItem = item("jobTitle");
  let jobTitleId: number | undefined;
  if (jItem?.decision === "new") {
    jobTitleId = (await createJobTitle({ name: jItem.label })).id;
    created.push(`Mansione "${jItem.label}"`);
  } else if (jItem) jobTitleId = jItem.decision as number;

  // --- Dipendente (chiave sicura: codice fiscale) ---
  let employeeId: number;
  if (plan.existing.employee) {
    employeeId = plan.existing.employee.id;
    // Il PDF è l'informazione più recente sulla sorveglianza in corso.
    await updateEmployee(employeeId, { protocolId: deadlineProtocolId, companyId, jobTitle: parsed.mansione ?? undefined });
  } else {
    const emp = await createEmployee({
      companyId,
      protocolId: deadlineProtocolId,
      firstName: parsed.lavoratore.firstName ?? "",
      lastName: parsed.lavoratore.lastName ?? "",
      taxCode: parsed.lavoratore.cf ?? undefined,
      birthDate: parsed.lavoratore.birthDate ?? undefined,
      jobTitle: parsed.mansione ?? undefined,
      active: true,
    });
    employeeId = emp.id;
    created.push(`Dipendente "${parsed.lavoratore.lastName} ${parsed.lavoratore.firstName}"`);
  }

  // --- Collegamenti molti-a-molti ---
  if (protocolIds.length) await setEmployeeProtocols(employeeId, { protocolIds: [...new Set(protocolIds)] });
  if (jobTitleId) await setEmployeeJobTitles(employeeId, { jobTitleIds: [jobTitleId] });

  // --- Visita effettuata (next_visit_date lo calcola il trigger del DB) ---
  const visit = await createVisit({
    employeeId,
    doctorId,
    protocolId: deadlineProtocolId,
    scheduledAt: `${parsed.dataVisita}T09:00`,
    visitType: (parsed.tipologia.visitType as VisitType) ?? "periodica",
    status: "effettuata",
    outcome: (parsed.giudizio.outcome as VisitOutcome) ?? undefined,
    outcomeNotes: parsed.giudizio.raw ?? undefined,
    notes: parsed.accertamenti ? `Accertamenti eseguiti: ${parsed.accertamenti}` : undefined,
  });

  // --- PDF nel bucket privato + riga di archivio ---
  const safeName = file.name.replace(/[^\w.\-]+/g, "_");
  const storagePath = `${employeeId}/${Date.now()}_${safeName}`;
  const up = await supabase.storage.from("visit-documents").upload(storagePath, file, { contentType: "application/pdf" });
  if (up.error) throw new Error(`Visita creata (id ${visit.id}), ma il caricamento del PDF è fallito: ${up.error.message}`);

  const doc = await supabase.from("visit_documents").insert({
    visit_id: visit.id,
    employee_id: employeeId,
    storage_path: storagePath,
    file_name: file.name,
    template: parsed.template,
    extracted: parsed as unknown as Record<string, unknown>,
    raw_text: rawText,
  });
  if (doc.error) throw new Error(`Visita creata e PDF caricato, ma l'archiviazione del documento è fallita: ${doc.error.message}`);

  return {
    visitId: visit.id,
    employeeId,
    created,
    nextDueDate: visit.nextVisitDate ?? "(calcolata dal database)",
  };
}
