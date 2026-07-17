import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FileUp, CheckCircle2, AlertTriangle, Sparkles, Loader2, ArrowRight, ShieldCheck, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/deadlineColors";
import {
  parsePdf, loadExisting, buildPlan, executeImport,
  UnknownTemplateError, type ImportPlan, type PlanItem, type ImportResult,
} from "@/lib/pdfImport";

const KIND_LABEL: Record<PlanItem["kind"], string> = {
  company: "Azienda", doctor: "Medico", jobTitle: "Mansione", protocol: "Fattore di rischio",
};

function StatusBadge({ status }: { status: PlanItem["result"]["status"] }) {
  const map = {
    TROVATO: { txt: "Già presente", cls: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400" },
    SIMILE: { txt: "Da confermare", cls: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400" },
    NUOVO: { txt: "Nuovo", cls: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400" },
  }[status];
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${map.cls}`}>{map.txt}</span>;
}

export default function ImportPdf() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(f: File) {
    setBusy(true); setError(null); setResult(null); setPlan(null); setFile(f);
    try {
      const { parsed, rawText } = await parsePdf(f);
      const existing = await loadExisting(parsed.lavoratore.cf);
      const p = buildPlan(parsed, rawText, existing);
      // Preseleziona come "protocollo della scadenza" il primo rischio già esistente
      // il cui intervallo coincide con la periodicità dichiarata nel PDF.
      const firstOk = p.items.find(
        (i) => i.kind === "protocol" && typeof i.decision === "number" &&
          existing.protocols.find((x) => x.id === i.decision)?.intervalMonths === parsed.periodicita.intervalMonths
      );
      p.deadlineProtocol = typeof firstOk?.decision === "number" ? firstOk.decision : null;
      setPlan({ ...p });
    } catch (e) {
      setError(e instanceof UnknownTemplateError
        ? "Formato non riconosciuto: questo PDF viene da un medico/gestionale per cui non esiste ancora un template. Serve aggiungerlo."
        : (e as Error).message);
    } finally { setBusy(false); }
  }

  function setDecision(key: string, decision: number | "new") {
    if (!plan) return;
    setPlan({ ...plan, items: plan.items.map((i) => (i.key === key ? { ...i, decision } : i)) });
  }

  async function handleConfirm() {
    if (!plan || !file) return;
    setBusy(true); setError(null);
    try {
      const r = await executeImport(plan, file);
      setResult(r); setPlan(null); setFile(null);
      qc.invalidateQueries();
      toast({ title: "Import completato", description: `Visita creata (id ${r.visitId})` });
    } catch (e) {
      setError((e as Error).message);
      toast({ title: "Import fallito", variant: "destructive" });
    } finally { setBusy(false); }
  }

  const p = plan?.parsed;
  const needsAttention = plan?.items.filter((i) => i.result.status === "SIMILE").length ?? 0;

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <FileUp className="w-6 h-6 text-primary" />
          Importa certificato PDF
        </h1>
        <p className="text-muted-foreground text-sm mt-0.5">
          Carica il giudizio di idoneità: i dati vengono letti e trasformati in una visita effettuata.
          Il PDF viene letto sul tuo dispositivo e non esce mai verso servizi esterni.
        </p>
      </div>

      {/* Upload */}
      {!plan && !result && (
        <div className="bg-card border border-card-border rounded-xl shadow-sm p-8 text-center">
          <input
            id="pdf-input" type="file" accept="application/pdf" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ""; }}
          />
          <FileUp className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground mb-4">Seleziona il PDF del certificato di idoneità</p>
          <Button disabled={busy} onClick={() => document.getElementById("pdf-input")?.click()}>
            {busy ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Lettura…</> : "Scegli file PDF"}
          </Button>
        </div>
      )}

      {error && (
        <div className="bg-destructive/10 border border-destructive/30 text-destructive rounded-xl p-4 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <div className="text-sm">{error}</div>
        </div>
      )}

      {/* Esito */}
      {result && (
        <div className="bg-card border border-card-border rounded-xl shadow-sm p-6 space-y-3">
          <div className="flex items-center gap-2 text-green-700 dark:text-green-400">
            <CheckCircle2 className="w-5 h-5" />
            <h2 className="font-semibold">Import completato</h2>
          </div>
          <p className="text-sm">Visita creata (id {result.visitId}). Prossima scadenza calcolata dal sistema: <strong>{formatDate(result.nextDueDate)}</strong></p>
          {result.created.length > 0 && (
            <div className="text-sm">
              <p className="text-muted-foreground mb-1">Creati ex-novo:</p>
              <ul className="list-disc list-inside space-y-0.5">{result.created.map((c) => <li key={c}>{c}</li>)}</ul>
            </div>
          )}
          <Button variant="outline" onClick={() => setResult(null)}>Importa un altro PDF</Button>
        </div>
      )}

      {/* Revisione */}
      {plan && p && (
        <div className="space-y-4">
          {/* Dati letti */}
          <div className="bg-card border border-card-border rounded-xl shadow-sm p-5 space-y-3">
            <h2 className="font-semibold flex items-center gap-2"><Sparkles className="w-4 h-4 text-primary" />Dati letti dal PDF</h2>
            <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
              <div><span className="text-muted-foreground">Lavoratore:</span> <strong>{p.lavoratore.lastName} {p.lavoratore.firstName}</strong></div>
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">Codice fiscale:</span> <strong>{p.lavoratore.cf}</strong>
                {p.cfCheck.valid
                  ? <span className="inline-flex items-center gap-1 text-xs text-green-700 dark:text-green-400"><ShieldCheck className="w-3.5 h-3.5" />verificato</span>
                  : <span className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-500"><ShieldAlert className="w-3.5 h-3.5" />non coerente con nome/data</span>}
              </div>
              <div><span className="text-muted-foreground">Nato il:</span> {formatDate(p.lavoratore.birthDate)} a {p.lavoratore.birthPlace}</div>
              <div><span className="text-muted-foreground">Mansione:</span> {p.mansione}</div>
              <div><span className="text-muted-foreground">Data visita:</span> <strong>{formatDate(p.dataVisita)}</strong></div>
              <div><span className="text-muted-foreground">Tipo:</span> {p.tipologia.raw} → <code className="text-xs">{p.tipologia.visitType}</code></div>
              <div><span className="text-muted-foreground">Giudizio:</span> {p.giudizio.raw} → <code className="text-xs">{p.giudizio.outcome}</code></div>
              <div><span className="text-muted-foreground">Periodicità:</span> {p.periodicita.raw} ({p.periodicita.intervalMonths} mesi)</div>
            </div>
            {p.dataVisita && p.periodicita.intervalMonths && (
              <p className="text-xs text-muted-foreground border-t border-border pt-2">
                Il PDF indica come prossima visita il <strong>{formatDate(p.prossimaVisitaPdf)}</strong>, ma la scadenza
                verrà <strong>calcolata dal sistema</strong> (data visita + {p.periodicita.intervalMonths} mesi), come da configurazione.
              </p>
            )}
          </div>

          {/* Dipendente */}
          <div className="bg-card border border-card-border rounded-xl shadow-sm p-5">
            <h2 className="font-semibold mb-2">Dipendente</h2>
            {plan.existing.employee ? (
              <p className="text-sm flex items-center gap-2">
                <StatusBadge status="TROVATO" /> Trovato tramite codice fiscale: <strong>{plan.existing.employee.lastName} {plan.existing.employee.firstName}</strong>
                <span className="text-muted-foreground">— la visita verrà aggiunta a questo dipendente</span>
              </p>
            ) : (
              <p className="text-sm flex items-center gap-2">
                <StatusBadge status="NUOVO" /> <strong>{p.lavoratore.lastName} {p.lavoratore.firstName}</strong>
                <span className="text-muted-foreground">— non esiste, verrà creato</span>
              </p>
            )}
          </div>

          {/* Voci da risolvere */}
          <div className="bg-card border border-card-border rounded-xl shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Anagrafiche</h2>
              {needsAttention > 0 && (
                <span className="text-xs text-amber-700 dark:text-amber-500 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />{needsAttention} da confermare
                </span>
              )}
            </div>

            {plan.items.map((it) => {
              const rows = it.kind === "company" ? plan.existing.companies
                : it.kind === "doctor" ? plan.existing.doctors
                : it.kind === "jobTitle" ? plan.existing.jobTitles
                : plan.existing.protocols;
              return (
                <div key={it.key} className="border-t border-border pt-3 first:border-0 first:pt-0">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <div className="text-xs text-muted-foreground">{KIND_LABEL[it.kind]}</div>
                      <div className="font-medium">{it.label}</div>
                    </div>
                    <StatusBadge status={it.result.status} />
                  </div>

                  {it.result.status === "SIMILE" && (
                    <p className="text-xs text-amber-700 dark:text-amber-500 mt-1">
                      Assomiglia a <strong>{it.result.match?.name}</strong> ({Math.round(it.result.score * 100)}%): è la stessa cosa o è nuova?
                    </p>
                  )}

                  <div className="mt-2">
                    <Select value={String(it.decision)} onValueChange={(v) => setDecision(it.key, v === "new" ? "new" : Number(v))}>
                      <SelectTrigger className="w-full sm:w-96"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="new">➕ Crea nuovo: "{it.label}"</SelectItem>
                        {rows.map((r) => (
                          <SelectItem key={r.id} value={String(r.id)}>
                            🔗 Collega a: {r.name}
                            {it.result.candidates.find((c) => c.row.id === r.id) ? ` (${Math.round((it.result.candidates.find((c) => c.row.id === r.id)!.score) * 100)}%)` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Protocollo della scadenza */}
          <div className="bg-card border border-card-border rounded-xl shadow-sm p-5">
            <h2 className="font-semibold mb-1">Protocollo che determina la scadenza</h2>
            <p className="text-xs text-muted-foreground mb-3">
              Il PDF dichiara una periodicità <strong>{p.periodicita.raw}</strong> ({p.periodicita.intervalMonths} mesi).
              Scegli il protocollo da assegnare al dipendente: è il suo intervallo a calcolare la prossima scadenza.
            </p>
            <Select
              value={plan.deadlineProtocol == null ? "" : String(plan.deadlineProtocol)}
              onValueChange={(v) => setPlan({ ...plan, deadlineProtocol: v === "new" ? "new" : Number(v) })}
            >
              <SelectTrigger className="w-full sm:w-[28rem]"><SelectValue placeholder="Scegli un protocollo…" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="new">➕ Crea un protocollo dedicato ({p.periodicita.intervalMonths} mesi)</SelectItem>
                {plan.existing.protocols.map((pr) => (
                  <SelectItem key={pr.id} value={String(pr.id)}>
                    {pr.intervalMonths === p.periodicita.intervalMonths ? "✅" : "⚠️"} {pr.name} — {pr.intervalMonths} mesi
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {plan.deadlineProtocol != null && plan.deadlineProtocol !== "new" &&
              plan.existing.protocols.find((x) => x.id === plan.deadlineProtocol)?.intervalMonths !== p.periodicita.intervalMonths && (
                <p className="text-xs text-amber-700 dark:text-amber-500 mt-2 flex items-start gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                  Attenzione: l'intervallo di questo protocollo non coincide con la periodicità del PDF. La scadenza sarà diversa da quella indicata dal medico.
                </p>
              )}
          </div>

          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => { setPlan(null); setFile(null); }}>Annulla</Button>
            <Button onClick={handleConfirm} disabled={busy || plan.deadlineProtocol == null}>
              {busy ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Importazione…</> : <>Conferma e importa <ArrowRight className="w-4 h-4 ml-1.5" /></>}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
