import { useState } from "react";
import { useListDeadlines, useListCompanies } from "@/lib/api";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getDeadlineBadgeClass, getDeadlineLabel, formatDate } from "@/lib/deadlineColors";
import type { DeadlineStatus } from "@/lib/deadlineColors";
import { AlertTriangle, FileDown, Building2, MapPin, Phone, Mail, User, Stethoscope, StickyNote, Hash } from "lucide-react";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { EmployeeDeadline, Company } from "@/lib/api";

// ── Scheda anagrafica azienda (sola lettura) ─────────────────────────────────
function CompanyAnagrafica({ company }: { company: Company }) {
  const address = [
    company.address,
    company.city && company.province ? `${company.city} (${company.province})` : company.city,
    company.postalCode,
  ].filter(Boolean).join(", ");
  const doctor = (company.doctorLastName || company.doctorFirstName)
    ? `${company.doctorLastName ?? ""} ${company.doctorFirstName ?? ""}`.trim()
    : null;

  const Row = ({ icon: Icon, label, value }: { icon: typeof MapPin; label: string; value: string | null | undefined }) =>
    value ? (
      <div className="flex items-start gap-2 text-sm">
        <Icon className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-primary" />
        <span className="text-muted-foreground">{label}:</span>
        <span className="font-medium break-words">{value}</span>
      </div>
    ) : null;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Building2 className="w-4 h-4 text-primary" />
        <h3 className="font-semibold">{company.businessName}</h3>
      </div>
      <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5">
        <Row icon={Hash} label="P.IVA" value={company.vatNumber} />
        <Row icon={Hash} label="C.F." value={company.taxCode} />
        <Row icon={MapPin} label="Indirizzo" value={address || null} />
        <Row icon={Phone} label="Tel" value={company.phone} />
        <Row icon={Mail} label="Email" value={company.email} />
        <Row icon={User} label="Referente" value={company.contactName ? `${company.contactName}${company.contactRole ? ` (${company.contactRole})` : ""}` : null} />
        <Row icon={Stethoscope} label="Medico" value={doctor} />
      </div>
      {company.notes && (
        <div className="flex items-start gap-2 text-sm pt-1 border-t border-border mt-1">
          <StickyNote className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-primary" />
          <span className="text-muted-foreground">{company.notes}</span>
        </div>
      )}
    </div>
  );
}

const STATUS_COLOR: Record<string, [number, number, number]> = {
  scaduta:        [220, 38,  38],
  in_scadenza_30: [234, 88,  12],
  in_scadenza_60: [217, 119, 6],
  in_scadenza_90: [161, 128, 0],
  ok:             [22,  163, 74],
};

function exportPdf(
  deadlines: EmployeeDeadline[] | undefined,
  companyLabel: string,
  statusLabel: string,
  company?: Company,
) {
  if (!deadlines) return;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const now = new Intl.DateTimeFormat("it-IT", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  }).format(new Date());

  // Header bar
  doc.setFillColor(29, 89, 194);
  doc.rect(0, 0, pageW, 18, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text("MedLavoro CRM — Scadenze Visite Mediche", 14, 12);
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.text(`Stampato il ${now}`, pageW - 14, 12, { align: "right" });

  // Subtitle filters
  doc.setTextColor(80, 80, 80);
  doc.setFontSize(9);
  const filterText = [
    companyLabel !== "Tutte le aziende" ? `Azienda: ${companyLabel}` : null,
    statusLabel !== "Tutti gli stati" ? `Stato: ${statusLabel}` : null,
  ].filter(Boolean).join("  |  ") || "Tutti i filtri attivi";
  doc.text(filterText, 14, 25);

  // Riferimenti azienda (se filtrata una singola azienda)
  let tableStartY = 37;
  if (company) {
    const address = [
      company.address,
      company.city && company.province ? `${company.city} (${company.province})` : company.city,
      company.postalCode,
    ].filter(Boolean).join(", ");
    const parts = [
      company.vatNumber ? `P.IVA ${company.vatNumber}` : null,
      address || null,
      company.phone ? `Tel ${company.phone}` : null,
      company.email || null,
      company.contactName ? `Ref. ${company.contactName}${company.contactRole ? ` (${company.contactRole})` : ""}` : null,
      (company.doctorLastName || company.doctorFirstName) ? `Medico: ${company.doctorLastName ?? ""} ${company.doctorFirstName ?? ""}`.trim() : null,
    ].filter(Boolean).join("   ·   ");
    doc.setFontSize(8);
    doc.setTextColor(110, 110, 110);
    const lines = doc.splitTextToSize(parts, pageW - 28);
    doc.text(lines, 14, 31);
    tableStartY = 31 + lines.length * 4 + 6;
  }

  // Summary chips row
  const summary: Record<string, number> = {};
  for (const d of deadlines) {
    const s = d.deadlineStatus ?? "unknown";
    summary[s] = (summary[s] ?? 0) + 1;
  }
  const chips = [
    { key: "scaduta",        label: "Scadute",     color: [220, 38, 38] as [number,number,number] },
    { key: "in_scadenza_30", label: "Entro 30gg",  color: [234, 88, 12] as [number,number,number] },
    { key: "in_scadenza_60", label: "Entro 60gg",  color: [217, 119, 6] as [number,number,number] },
    { key: "in_scadenza_90", label: "Entro 90gg",  color: [161, 128, 0] as [number,number,number] },
    { key: "ok",             label: "In regola",   color: [22, 163, 74] as [number,number,number] },
  ];
  let cx = 14;
  for (const chip of chips) {
    const n = summary[chip.key] ?? 0;
    const text = `${chip.label}: ${n}`;
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...chip.color);
    doc.text(text, cx, tableStartY - 5);
    cx += doc.getTextWidth(text) + 8;
  }

  // Table
  autoTable(doc, {
    startY: tableStartY,
    head: [["Dipendente", "Azienda", "Mansione", "Protocollo", "Ultima visita", "Prossima scadenza", "Stato"]],
    body: deadlines.map(d => [
      `${d.lastName} ${d.firstName}`,
      d.companyName ?? "—",
      d.jobTitle ?? "—",
      d.protocolName ?? "—",
      formatDate(d.lastVisitDate),
      formatDate(d.nextDueDate),
      getDeadlineLabel(d.deadlineStatus as DeadlineStatus),
    ]),
    headStyles: {
      fillColor: [29, 89, 194],
      textColor: 255,
      fontStyle: "bold",
      fontSize: 9,
    },
    bodyStyles: { fontSize: 8.5, textColor: [40, 40, 40] },
    alternateRowStyles: { fillColor: [246, 248, 255] },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 38 },
      1: { cellWidth: 42 },
      2: { cellWidth: 32 },
      3: { cellWidth: 48 },
      4: { cellWidth: 28 },
      5: { cellWidth: 32 },
      6: { cellWidth: 24 },
    },
    didParseCell(data) {
      if (data.section === "body" && data.column.index === 6) {
        const s = deadlines[data.row.index]?.deadlineStatus ?? "";
        const c = STATUS_COLOR[s];
        if (c) data.cell.styles.textColor = c;
        data.cell.styles.fontStyle = "bold";
      }
    },
    margin: { left: 14, right: 14 },
    tableWidth: "auto",
  });

  // Footer on each page
  const totalPages = (doc as jsPDF & { internal: { getNumberOfPages(): number } }).internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(160, 160, 160);
    doc.setFont("helvetica", "normal");
    doc.text(`Documento generato automaticamente da MedLavoro CRM — pagina ${i} di ${totalPages}`, pageW / 2, doc.internal.pageSize.getHeight() - 5, { align: "center" });
  }

  const fileDate = new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date()).replace(/\//g, "-");
  doc.save(`scadenze_${fileDate}.pdf`);
}

export default function Deadlines() {
  const [companyFilter, setCompanyFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [infoCompanyId, setInfoCompanyId] = useState<number | null>(null);

  const { data: companies } = useListCompanies();
  const { data: deadlines, isLoading } = useListDeadlines({
    company_id: companyFilter !== "all" ? Number(companyFilter) : undefined,
    status: statusFilter !== "all" ? statusFilter : undefined,
  });

  // Azienda selezionata dal filtro (per il pannello a lato) e azienda del modal (click sul nome)
  const selectedCompany = companyFilter !== "all"
    ? (companies ?? []).find(c => String(c.id) === companyFilter) ?? null
    : null;
  const infoCompany = infoCompanyId != null
    ? (companies ?? []).find(c => c.id === infoCompanyId) ?? null
    : null;

  const counts = (deadlines ?? []).reduce<Record<string, number>>((acc, d) => {
    const s = d.deadlineStatus ?? "unknown";
    acc[s] = (acc[s] ?? 0) + 1;
    return acc;
  }, {});

  const companyLabel = companyFilter === "all"
    ? "Tutte le aziende"
    : (companies ?? []).find(c => String(c.id) === companyFilter)?.businessName ?? companyFilter;

  const statusLabels: Record<string, string> = {
    all: "Tutti gli stati",
    scaduta: "Scaduta",
    in_scadenza_30: "Entro 30 giorni",
    in_scadenza_60: "Entro 60 giorni",
    in_scadenza_90: "Entro 90 giorni",
    ok: "In regola",
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Scadenze</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Scadenze visite mediche per dipendente</p>
        </div>
        <button
          onClick={() => exportPdf(deadlines, companyLabel, statusLabels[statusFilter] ?? statusFilter, selectedCompany ?? undefined)}
          disabled={!deadlines || deadlines.length === 0}
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-brand text-white hover:bg-brand/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
        >
          <FileDown className="w-4 h-4" />
          Esporta PDF
        </button>
      </div>

      {/* Summary chips */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "scaduta", label: "Scadute" },
          { key: "in_scadenza_30", label: "Entro 30gg" },
          { key: "in_scadenza_60", label: "Entro 60gg" },
          { key: "in_scadenza_90", label: "Entro 90gg" },
          { key: "ok", label: "In regola" },
        ].map(({ key, label }) => (
          <button
            key={key}
            data-testid={`filter-${key}`}
            onClick={() => setStatusFilter(statusFilter === key ? "all" : key)}
            className={`text-xs px-3 py-1.5 rounded-full font-medium border transition-all ${
              statusFilter === key
                ? `${getDeadlineBadgeClass(key as DeadlineStatus)} border-current`
                : "bg-muted text-muted-foreground border-transparent hover:border-border"
            }`}
          >
            {label} {counts[key] !== undefined ? `(${counts[key]})` : ""}
          </button>
        ))}
      </div>

      <div className="flex gap-4 flex-wrap items-start">
        <div className="flex gap-3 flex-wrap">
          <Select value={companyFilter} onValueChange={setCompanyFilter}>
            <SelectTrigger data-testid="select-filter-company" className="w-52"><SelectValue placeholder="Tutte le aziende" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tutte le aziende</SelectItem>
              {(companies ?? []).map(c => <SelectItem key={c.id} value={String(c.id)}>{c.businessName}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger data-testid="select-filter-status" className="w-48"><SelectValue placeholder="Tutti gli stati" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tutti gli stati</SelectItem>
              <SelectItem value="scaduta">Scaduta</SelectItem>
              <SelectItem value="in_scadenza_30">Entro 30 giorni</SelectItem>
              <SelectItem value="in_scadenza_60">Entro 60 giorni</SelectItem>
              <SelectItem value="in_scadenza_90">Entro 90 giorni</SelectItem>
              <SelectItem value="ok">In regola</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Pannello anagrafica azienda (a destra dei filtri) quando è selezionata un'azienda */}
        {selectedCompany && (
          <div className="flex-1 min-w-[280px] bg-card border border-card-border rounded-xl shadow-sm p-4">
            <CompanyAnagrafica company={selectedCompany} />
          </div>
        )}
      </div>

      <div className="bg-card border border-card-border rounded-xl shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-muted-foreground">Caricamento…</div>
        ) : (deadlines ?? []).length === 0 ? (
          <div className="p-12 text-center">
            <AlertTriangle className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">Nessuna scadenza trovata</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Dipendente</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden md:table-cell">Azienda</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden lg:table-cell">Mansione</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden sm:table-cell">Protocollo</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden md:table-cell">Ultima visita</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Prossima</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Stato</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(deadlines ?? []).map(d => (
                  <tr key={d.employeeId} data-testid={`row-deadline-${d.employeeId}`} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-medium">{d.lastName} {d.firstName}</td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <button
                        type="button"
                        onClick={() => setInfoCompanyId(d.companyId)}
                        className="text-primary hover:underline text-left"
                        title="Vedi anagrafica azienda"
                      >
                        {d.companyName}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground hidden lg:table-cell">{d.jobTitle ?? "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground hidden sm:table-cell">{d.protocolName ?? "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground hidden md:table-cell">{formatDate(d.lastVisitDate)}</td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDate(d.nextDueDate)}</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getDeadlineBadgeClass(d.deadlineStatus as DeadlineStatus)}`}>
                        {getDeadlineLabel(d.deadlineStatus as DeadlineStatus)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal anagrafica azienda (click sul nome, sola lettura) */}
      <Dialog open={!!infoCompany} onOpenChange={(open) => { if (!open) setInfoCompanyId(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Anagrafica azienda</DialogTitle>
          </DialogHeader>
          {infoCompany && <CompanyAnagrafica company={infoCompany} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
