import { useGetDashboardSummary, useListDeadlines, useListTodayVisits } from "@/lib/api";
import type { Visit } from "@/lib/api";
import { AlertTriangle, Building2, Calendar, Users, FileDown } from "lucide-react";
import { getDeadlineBadgeClass, getDeadlineLabel, getStatusBadgeClass, getStatusLabel, getOutcomeLabel, getVisitTypeLabel, formatDateTime, formatDate } from "@/lib/deadlineColors";
import { Link } from "wouter";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

function KpiCard({ title, value, icon: Icon, color }: { title: string; value: number | undefined; icon: React.ElementType; color: string }) {
  return (
    <div className="bg-card border border-card-border rounded-xl p-5 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm font-medium text-muted-foreground">{title}</p>
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${color}`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>
      <p className="text-3xl font-bold text-foreground">{value ?? "—"}</p>
    </div>
  );
}

const STATUS_COLOR: Record<string, [number, number, number]> = {
  pianificata: [29,  89,  194],
  effettuata:  [22,  163, 74],
  annullata:   [220, 38,  38],
  rimandata:   [161, 128, 0],
};

function exportTodayPdf(visits: Visit[]) {
  const today = new Intl.DateTimeFormat("it-IT", {
    weekday: "long", day: "2-digit", month: "long", year: "numeric",
  }).format(new Date());
  const todayStr = new Intl.DateTimeFormat("it-IT", {
    day: "2-digit", month: "2-digit", year: "numeric",
  }).format(new Date()).replace(/\//g, "-");
  const now = new Intl.DateTimeFormat("it-IT", {
    hour: "2-digit", minute: "2-digit",
  }).format(new Date());

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();

  // Header bar
  doc.setFillColor(29, 89, 194);
  doc.rect(0, 0, pageW, 22, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text("MedLavoro CRM", 14, 10);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text("Agenda Visite del Giorno", 14, 17);
  doc.setFontSize(8);
  doc.text(`Stampato alle ${now}`, pageW - 14, 17, { align: "right" });

  // Date banner
  doc.setFillColor(240, 245, 255);
  doc.rect(0, 22, pageW, 12, "F");
  doc.setTextColor(29, 89, 194);
  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  const dateCap = today.charAt(0).toUpperCase() + today.slice(1);
  doc.text(dateCap, pageW / 2, 30, { align: "center" });

  // Summary line
  doc.setTextColor(80, 80, 80);
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  const pianificate = visits.filter(v => v.status === "pianificata").length;
  const effettuate  = visits.filter(v => v.status === "effettuata").length;
  doc.text(
    `Totale appuntamenti: ${visits.length}   •   Pianificate: ${pianificate}   •   Effettuate: ${effettuate}`,
    pageW / 2, 40, { align: "center" }
  );

  // Table
  autoTable(doc, {
    startY: 45,
    head: [["Ora", "Dipendente", "Azienda", "Protocollo", "Tipo", "Durata", "Medico", "Stato", "Esito"]],
    body: visits.map(v => {
      const ora = v.scheduledAt
        ? new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit" }).format(new Date(v.scheduledAt))
        : "—";
      return [
        ora,
        `${v.employeeLastName ?? ""} ${v.employeeFirstName ?? ""}`.trim() || "—",
        v.companyName ?? "—",
        v.protocolName ?? "—",
        getVisitTypeLabel(v.visitType),
        v.durationMinutes ? `${v.durationMinutes} min` : "—",
        v.doctorLastName ? `${v.doctorLastName} ${v.doctorFirstName ?? ""}`.trim() : "—",
        getStatusLabel(v.status),
        getOutcomeLabel(v.outcome),
      ];
    }),
    headStyles: {
      fillColor: [29, 89, 194],
      textColor: 255,
      fontStyle: "bold",
      fontSize: 8,
    },
    bodyStyles: { fontSize: 8, textColor: [40, 40, 40] },
    alternateRowStyles: { fillColor: [246, 248, 255] },
    columnStyles: {
      0: { cellWidth: 12, halign: "center", fontStyle: "bold" },
      1: { cellWidth: 32, fontStyle: "bold" },
      2: { cellWidth: 30 },
      3: { cellWidth: 36 },
      4: { cellWidth: 18 },
      5: { cellWidth: 16, halign: "center" },
      6: { cellWidth: 28 },
      7: { cellWidth: 18 },
      8: { cellWidth: 20 },
    },
    didParseCell(data) {
      if (data.section === "body" && data.column.index === 7) {
        const s = visits[data.row.index]?.status ?? "";
        const c = STATUS_COLOR[s];
        if (c) data.cell.styles.textColor = c;
        data.cell.styles.fontStyle = "bold";
      }
    },
    margin: { left: 14, right: 14 },
  });

  // Footer
  const totalPages = (doc as jsPDF & { internal: { getNumberOfPages(): number } }).internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(160, 160, 160);
    doc.setFont("helvetica", "normal");
    doc.text(
      `Documento generato automaticamente da MedLavoro CRM — pagina ${i} di ${totalPages}`,
      pageW / 2, doc.internal.pageSize.getHeight() - 5, { align: "center" }
    );
  }

  doc.save(`visite_${todayStr}.pdf`);
}

export default function Dashboard() {
  const { data: summary } = useGetDashboardSummary();
  const { data: deadlines, isLoading: dlLoading } = useListDeadlines({ status: "scaduta" });
  const { data: todayVisits } = useListTodayVisits();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
        <p className="text-muted-foreground text-sm mt-1">Panoramica sorveglianza sanitaria</p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Aziende" value={summary?.totalCompanies} icon={Building2} color="bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400" />
        <KpiCard title="Dipendenti attivi" value={summary?.totalEmployees} icon={Users} color="bg-indigo-100 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400" />
        <KpiCard title="Visite oggi" value={summary?.todayVisitsCount} icon={Calendar} color="bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400" />
        <KpiCard title="Scadenze" value={summary?.scadute} icon={AlertTriangle} color="bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400" />
      </div>

      {/* Deadline Status Row */}
      {summary && (
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-card border border-card-border rounded-xl p-4 shadow-sm">
            <p className="text-xs font-medium text-muted-foreground mb-1">Entro 30 giorni</p>
            <p className="text-2xl font-bold text-orange-600">{summary.inScadenza30}</p>
          </div>
          <div className="bg-card border border-card-border rounded-xl p-4 shadow-sm">
            <p className="text-xs font-medium text-muted-foreground mb-1">Entro 60 giorni</p>
            <p className="text-2xl font-bold text-amber-600">{summary.inScadenza60}</p>
          </div>
          <div className="bg-card border border-card-border rounded-xl p-4 shadow-sm">
            <p className="text-xs font-medium text-muted-foreground mb-1">Entro 90 giorni</p>
            <p className="text-2xl font-bold text-yellow-600">{summary.inScadenza90}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Scadenze urgenti */}
        <div className="bg-card border border-card-border rounded-xl shadow-sm">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <h2 className="font-semibold text-sm">Scadenze scadute</h2>
            <Link href="/scadenze" className="text-xs text-primary hover:underline">Vedi tutte →</Link>
          </div>
          <div className="divide-y divide-border">
            {dlLoading ? (
              <div className="p-4 text-center text-sm text-muted-foreground">Caricamento…</div>
            ) : (deadlines ?? []).length === 0 ? (
              <div className="p-4 text-center text-sm text-muted-foreground">Nessuna scadenza critica</div>
            ) : (deadlines ?? []).slice(0, 8).map((d) => (
              <div key={d.employeeId} data-testid={`deadline-row-${d.employeeId}`} className="flex items-center justify-between px-5 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{d.lastName} {d.firstName}</p>
                  <p className="text-xs text-muted-foreground truncate">{d.companyName}</p>
                </div>
                <div className="ml-2 flex flex-col items-end gap-1">
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getDeadlineBadgeClass(d.deadlineStatus as "scaduta")}`}>
                    {getDeadlineLabel(d.deadlineStatus as "scaduta")}
                  </span>
                  {d.nextDueDate && <span className="text-xs text-muted-foreground">{formatDate(d.nextDueDate)}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Visite di oggi */}
        <div className="bg-card border border-card-border rounded-xl shadow-sm">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <h2 className="font-semibold text-sm">Visite di oggi</h2>
            <div className="flex items-center gap-3">
              <button
                onClick={() => exportTodayPdf(todayVisits ?? [])}
                disabled={!todayVisits || todayVisits.length === 0}
                className="flex items-center gap-1.5 text-xs font-medium text-primary hover:text-primary/80 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                title="Esporta agenda del giorno in PDF"
              >
                <FileDown className="w-3.5 h-3.5" />
                PDF
              </button>
              <Link href="/visite" className="text-xs text-primary hover:underline">Vedi tutte →</Link>
            </div>
          </div>
          <div className="divide-y divide-border">
            {(todayVisits ?? []).length === 0 ? (
              <div className="p-4 text-center text-sm text-muted-foreground">Nessuna visita programmata oggi</div>
            ) : (todayVisits ?? []).map((v) => (
              <div key={v.id} data-testid={`visit-today-${v.id}`} className="flex items-center justify-between px-5 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{v.employeeLastName} {v.employeeFirstName}</p>
                  <p className="text-xs text-muted-foreground truncate">{v.companyName} • {formatDateTime(v.scheduledAt)}</p>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getStatusBadgeClass(v.status)}`}>
                  {getStatusLabel(v.status)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
