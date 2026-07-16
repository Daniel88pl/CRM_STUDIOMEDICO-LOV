import { useState } from "react";
import {
  useListCompanies, useCreateCompany, useUpdateCompany, useDeleteCompany, getListCompaniesQueryKey,
  useListCompanyLocations, useCreateCompanyLocation, useUpdateCompanyLocation, useDeleteCompanyLocation,
  useListDoctors,
} from "@/lib/api";
import { listEmployees, listDeadlines } from "@/lib/api";
import type { Company, CompanyInput, CompanyUpdate, Employee, EmployeeDeadline, CompanyLocation, CompanyLocationInput, Doctor } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, Search, Building2, FileDown, Loader2, MapPin, X, ChevronDown, ChevronUp, Stethoscope } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { getDeadlineLabel, formatDate } from "@/lib/deadlineColors";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

const BLUE: [number, number, number] = [29, 89, 194];

const DEADLINE_COLOR: Record<string, [number, number, number]> = {
  scaduta:          [220, 38,  38],
  in_scadenza_30:   [194, 82,  29],
  in_scadenza_60:   [180, 130, 0],
  in_scadenza_90:   [161, 148, 0],
  ok:               [22,  163, 74],
};

async function exportCompanyPdf(company: Company) {
  const [employees, deadlines] = await Promise.all([
    listEmployees({ company_id: company.id }),
    listDeadlines({ company_id: company.id }),
  ]);

  const deadlineMap = new Map<number, EmployeeDeadline>(deadlines.map(d => [d.employeeId, d]));

  const now = new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date());
  const fileDate = new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date()).replace(/\//g, "-");

  const counts = {
    scaduta: deadlines.filter(d => d.deadlineStatus === "scaduta").length,
    in30:    deadlines.filter(d => d.deadlineStatus === "in_scadenza_30").length,
    in60:    deadlines.filter(d => d.deadlineStatus === "in_scadenza_60").length,
    in90:    deadlines.filter(d => d.deadlineStatus === "in_scadenza_90").length,
    ok:      deadlines.filter(d => d.deadlineStatus === "ok").length,
    noproto: employees.filter((e: Employee) => !e.protocolId).length,
  };

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFillColor(...BLUE);
  doc.rect(0, 0, pageW, 24, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("MedLavoro CRM", 14, 10);
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.text("Scheda Sorveglianza Sanitaria Aziendale", 14, 17.5);
  doc.setFontSize(7.5);
  doc.text(`Generata il ${now}`, pageW - 14, 17.5, { align: "right" });

  doc.setFillColor(240, 245, 255);
  doc.rect(0, 24, pageW, 14, "F");
  doc.setTextColor(...BLUE);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(company.businessName, pageW / 2, 33, { align: "center" });

  let y = 44;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(60, 60, 60);

  const infoLeft: string[] = [];
  const infoRight: string[] = [];

  if (company.vatNumber) infoLeft.push(`P.IVA: ${company.vatNumber}`);
  if (company.taxCode)   infoLeft.push(`C.F.: ${company.taxCode}`);
  const addr = [company.address, company.city && company.province ? `${company.city} (${company.province})` : company.city, company.postalCode].filter(Boolean).join(", ");
  if (addr) infoLeft.push(`Indirizzo: ${addr}`);

  if (company.contactName) infoRight.push(`Referente: ${company.contactName}${company.contactRole ? ` — ${company.contactRole}` : ""}`);
  if (company.email)       infoRight.push(`Email: ${company.email}`);
  if (company.phone)       infoRight.push(`Tel: ${company.phone}`);

  const infoLines = Math.max(infoLeft.length, infoRight.length);
  for (let i = 0; i < infoLines; i++) {
    if (infoLeft[i])  doc.text(infoLeft[i]!,  14,        y + i * 5);
    if (infoRight[i]) doc.text(infoRight[i]!, pageW - 14, y + i * 5, { align: "right" });
  }
  y += Math.max(infoLines * 5, 8) + 4;

  doc.setDrawColor(200, 210, 230);
  doc.setLineWidth(0.3);
  doc.line(14, y, pageW - 14, y);
  y += 5;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(40, 40, 40);
  doc.text(`Dipendenti totali: ${employees.length}`, 14, y);

  const statsX = [60, 90, 118, 146, 170];
  const statsLabel = ["Scaduti", "Entro 30gg", "Entro 60gg", "Entro 90gg", "In regola"];
  const statsVal   = [counts.scaduta, counts.in30, counts.in60, counts.in90, counts.ok];
  const statsCols: [number, number, number][] = [
    [220, 38, 38], [194, 82, 29], [180, 130, 0], [161, 148, 0], [22, 163, 74],
  ];

  for (let i = 0; i < statsLabel.length; i++) {
    doc.setTextColor(...statsCols[i]!);
    doc.setFont("helvetica", "bold");
    doc.text(`${statsVal[i]}`, statsX[i]!, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 100, 100);
    doc.text(statsLabel[i]!, statsX[i]!, y + 4);
    doc.setFontSize(8.5);
  }
  if (counts.noproto > 0) {
    doc.setTextColor(120, 120, 120);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    doc.text(`* ${counts.noproto} dipendente/i senza accertamento assegnato`, 14, y + 9);
    y += 5;
  }
  y += 14;

  autoTable(doc, {
    startY: y,
    head: [["Dipendente", "Mansione", "Accertamento", "Prossima scadenza", "Stato sorveglianza"]],
    body: employees.map((e: Employee) => {
      const dl = deadlineMap.get(e.id);
      return [
        `${e.lastName} ${e.firstName}`,
        e.jobTitle ?? "—",
        e.protocolName ?? "—",
        dl?.nextDueDate ? formatDate(dl.nextDueDate) : "—",
        dl?.deadlineStatus ? getDeadlineLabel(dl.deadlineStatus) : (e.protocolId ? "—" : "Nessun accertamento"),
      ];
    }),
    headStyles: { fillColor: BLUE, textColor: 255, fontStyle: "bold", fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [40, 40, 40] },
    alternateRowStyles: { fillColor: [246, 248, 255] },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: "bold" },
      1: { cellWidth: 34 },
      2: { cellWidth: 46 },
      3: { cellWidth: 28, halign: "center" },
      4: { cellWidth: 28, halign: "center" },
    },
    didParseCell(data) {
      if (data.section === "body" && data.column.index === 4) {
        const e = employees[data.row.index] as Employee | undefined;
        const dl = e ? deadlineMap.get(e.id) : undefined;
        const s = dl?.deadlineStatus ?? "";
        const c = DEADLINE_COLOR[s];
        if (c) data.cell.styles.textColor = c;
        data.cell.styles.fontStyle = "bold";
      }
    },
    margin: { left: 14, right: 14 },
  });

  const totalPages = (doc as jsPDF & { internal: { getNumberOfPages(): number } }).internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(160, 160, 160);
    doc.setFont("helvetica", "normal");
    doc.text(
      `MedLavoro CRM — ${company.businessName} — pagina ${i} di ${totalPages}`,
      pageW / 2, doc.internal.pageSize.getHeight() - 5, { align: "center" }
    );
  }

  const slug = company.businessName.replace(/[^a-zA-Z0-9]/g, "_").toLowerCase().slice(0, 30);
  doc.save(`scheda_${slug}_${fileDate}.pdf`);
}

// ── Location types ─────────────────────────────────────────────

const LOCATION_TYPES: Record<string, string> = {
  legale: "Sede legale",
  operativa: "Sede operativa",
};

const locationSchema = z.object({
  locationType: z.enum(["legale", "operativa"]),
  name: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  province: z.string().optional(),
  postalCode: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  notes: z.string().optional(),
});
type LocationFormData = z.infer<typeof locationSchema>;

function LocationsSection({ companyId }: { companyId: number }) {
  const qc = useQueryClient();
  const { data: locations } = useListCompanyLocations(companyId);
  const createLocMut = useCreateCompanyLocation();
  const updateLocMut = useUpdateCompanyLocation();
  const deleteLocMut = useDeleteCompanyLocation();
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editLoc, setEditLoc] = useState<CompanyLocation | null>(null);

  const { register, handleSubmit, reset, setValue, watch, formState: { errors } } = useForm<LocationFormData>({
    resolver: zodResolver(locationSchema),
    defaultValues: { locationType: "operativa" },
  });

  function invalidateLoc() { qc.invalidateQueries({ queryKey: ["listCompanyLocations", companyId] }); }

  function openAdd() { reset({ locationType: "operativa" }); setEditLoc(null); setAddOpen(true); }
  function openEdit(loc: CompanyLocation) {
    setEditLoc(loc);
    reset({
      locationType: loc.locationType as "legale" | "operativa",
      name: loc.name ?? undefined,
      address: loc.address ?? undefined,
      city: loc.city ?? undefined,
      province: loc.province ?? undefined,
      postalCode: loc.postalCode ?? undefined,
      phone: loc.phone ?? undefined,
      email: loc.email ?? undefined,
      notes: loc.notes ?? undefined,
    });
    setAddOpen(true);
  }

  function onSubmit(data: LocationFormData) {
    const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== "" && v !== undefined));
    if (editLoc) {
      updateLocMut.mutate({ id: editLoc.id, data: clean }, {
        onSuccess: () => { toast({ title: "Sede aggiornata" }); setAddOpen(false); invalidateLoc(); },
        onError: () => toast({ title: "Errore", variant: "destructive" }),
      });
    } else {
      createLocMut.mutate({ data: { ...clean, companyId } as unknown as CompanyLocationInput }, {
        onSuccess: () => { toast({ title: "Sede aggiunta" }); setAddOpen(false); invalidateLoc(); },
        onError: () => toast({ title: "Errore", variant: "destructive" }),
      });
    }
  }

  function handleDeleteLoc(id: number) {
    if (!confirm("Eliminare questa sede?")) return;
    deleteLocMut.mutate({ id }, {
      onSuccess: () => { toast({ title: "Sede eliminata" }); invalidateLoc(); },
      onError: () => toast({ title: "Errore", variant: "destructive" }),
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-semibold">Sedi operative aggiuntive</h3>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={openAdd}>
          <Plus className="w-3.5 h-3.5 mr-1" />Aggiungi sede
        </Button>
      </div>

      {(locations ?? []).length === 0 && !addOpen ? (
        <p className="text-xs text-muted-foreground italic">Nessuna sede aggiuntiva</p>
      ) : (
        <div className="space-y-2">
          {(locations ?? []).map(loc => (
            <div key={loc.id} className="border rounded-lg p-3 bg-muted/20">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                      {LOCATION_TYPES[loc.locationType] ?? loc.locationType}
                    </span>
                    {loc.name && <span className="text-sm font-medium">{loc.name}</span>}
                  </div>
                  <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                    {(loc.address || loc.city) && (
                      <p>{[loc.address, loc.city && loc.province ? `${loc.city} (${loc.province})` : loc.city, loc.postalCode].filter(Boolean).join(", ")}</p>
                    )}
                    {loc.phone && <p>Tel: {loc.phone}</p>}
                    {loc.email && <p>Email: {loc.email}</p>}
                  </div>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(loc)}><Pencil className="w-3 h-3" /></Button>
                  <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleDeleteLoc(loc.id)}><Trash2 className="w-3 h-3 text-destructive" /></Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {addOpen && (
        <div className="border rounded-lg p-3 bg-card space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-medium">{editLoc ? "Modifica sede" : "Nuova sede"}</h4>
            <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={() => setAddOpen(false)}>
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>
          <form id="location-form" onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Label>Tipo sede *</Label>
              <Select value={watch("locationType")} onValueChange={v => setValue("locationType", v as "legale" | "operativa")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="legale">Sede legale</SelectItem>
                  <SelectItem value="operativa">Sede operativa</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label>Nome / etichetta</Label>
              <Input placeholder="Es. Magazzino Nord, Uffici Milano…" {...register("name")} />
            </div>
            <div className="col-span-2">
              <Label>Indirizzo</Label>
              <Input {...register("address")} />
            </div>
            <div>
              <Label>Città</Label>
              <Input {...register("city")} />
            </div>
            <div>
              <Label>Provincia</Label>
              <Input maxLength={2} {...register("province")} />
            </div>
            <div>
              <Label>CAP</Label>
              <Input {...register("postalCode")} />
            </div>
            <div>
              <Label>Telefono</Label>
              <Input {...register("phone")} />
            </div>
            <div className="col-span-2">
              <Label>Email</Label>
              <Input type="email" {...register("email")} />
            </div>
            <div className="col-span-2">
              <Label>Note</Label>
              <Textarea rows={2} {...register("notes")} />
            </div>
            <div className="col-span-2 flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAddOpen(false)}>Annulla</Button>
              <Button type="submit" form="location-form" size="sm">
                {editLoc ? "Aggiorna" : "Aggiungi"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ── Company form schema ─────────────────────────────────────────

const companySchema = z.object({
  businessName: z.string().min(1, "Ragione sociale obbligatoria"),
  vatNumber: z.string().optional(),
  taxCode: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  province: z.string().optional(),
  postalCode: z.string().optional(),
  email: z.string().optional(),
  phone: z.string().optional(),
  contactName: z.string().optional(),
  contactRole: z.string().optional(),
  notes: z.string().optional(),
  doctorId: z.string().optional(),
});
type FormData = z.infer<typeof companySchema>;

function CompanyForm({ defaultValues, onSubmit, isLoading, doctors }: {
  defaultValues?: Partial<FormData>;
  onSubmit: (data: FormData) => void;
  isLoading: boolean;
  doctors: Doctor[];
}) {
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(companySchema),
    defaultValues: defaultValues ?? {},
  });

  return (
    <form id="company-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2">
          <Label>Ragione sociale *</Label>
          <Input {...register("businessName")} />
          {errors.businessName && <p className="text-xs text-destructive mt-1">{errors.businessName.message}</p>}
        </div>
        <div className="col-span-2">
          <Label>Medico competente assegnato</Label>
          <Select value={watch("doctorId") || "none"} onValueChange={(v) => setValue("doctorId", v)}>
            <SelectTrigger><SelectValue placeholder="Nessun medico" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Nessun medico</SelectItem>
              {doctors.map((d) => (
                <SelectItem key={d.id} value={String(d.id)}>{d.lastName} {d.firstName}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Partita IVA</Label>
          <Input {...register("vatNumber")} />
        </div>
        <div>
          <Label>Codice fiscale</Label>
          <Input {...register("taxCode")} />
        </div>
        <div className="col-span-2">
          <Label>Indirizzo (sede legale)</Label>
          <Input {...register("address")} />
        </div>
        <div>
          <Label>Città</Label>
          <Input {...register("city")} />
        </div>
        <div>
          <Label>Provincia</Label>
          <Input maxLength={2} {...register("province")} />
        </div>
        <div>
          <Label>CAP</Label>
          <Input {...register("postalCode")} />
        </div>
        <div>
          <Label>Telefono</Label>
          <Input {...register("phone")} />
        </div>
        <div className="col-span-2">
          <Label>Email</Label>
          <Input type="email" {...register("email")} />
        </div>
        <div>
          <Label>Referente</Label>
          <Input {...register("contactName")} />
        </div>
        <div>
          <Label>Ruolo referente</Label>
          <Input {...register("contactRole")} />
        </div>
        <div className="col-span-2">
          <Label>Note</Label>
          <Textarea rows={3} {...register("notes")} />
        </div>
      </div>
    </form>
  );
}

// ── Page ───────────────────────────────────────────────────────

export default function Companies() {
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editItem, setEditItem] = useState<Company | null>(null);
  const [showLocationsFor, setShowLocationsFor] = useState<number | null>(null);
  const [exportingId, setExportingId] = useState<number | null>(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: companies, isLoading } = useListCompanies({ search: search || undefined });
  const { data: doctors } = useListDoctors();
  const createMut = useCreateCompany();
  const updateMut = useUpdateCompany();
  const deleteMut = useDeleteCompany();

  function invalidate() { qc.invalidateQueries({ queryKey: getListCompaniesQueryKey() }); }

  function openCreate() { setEditItem(null); setDialogOpen(true); }
  function openEdit(c: Company) { setEditItem(c); setDialogOpen(true); }

  function handleSubmit(data: FormData) {
    const { doctorId: doctorIdStr, ...rest } = data;
    const clean = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== "" && v !== undefined));
    // "none" o vuoto ⇒ nessun medico (null lo disassegna in fase di modifica)
    const doctorId = doctorIdStr && doctorIdStr !== "none" ? Number(doctorIdStr) : null;
    const payload = { ...clean, doctorId };
    if (editItem) {
      updateMut.mutate({ id: editItem.id, data: payload as unknown as CompanyUpdate }, {
        onSuccess: () => { toast({ title: "Azienda aggiornata" }); setDialogOpen(false); invalidate(); },
        onError: () => toast({ title: "Errore aggiornamento", variant: "destructive" }),
      });
    } else {
      createMut.mutate({ data: payload as unknown as CompanyInput }, {
        onSuccess: () => { toast({ title: "Azienda creata" }); setDialogOpen(false); invalidate(); },
        onError: () => toast({ title: "Errore creazione", variant: "destructive" }),
      });
    }
  }

  function handleDelete(id: number) {
    if (!confirm("Eliminare questa azienda?")) return;
    deleteMut.mutate({ id }, {
      onSuccess: () => { toast({ title: "Azienda eliminata" }); invalidate(); },
      onError: () => toast({ title: "Errore eliminazione", variant: "destructive" }),
    });
  }

  async function handleExport(company: Company) {
    setExportingId(company.id);
    try { await exportCompanyPdf(company); }
    catch { toast({ title: "Errore nella generazione del PDF", variant: "destructive" }); }
    finally { setExportingId(null); }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Aziende</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Gestione aziende clienti</p>
        </div>
        <Button onClick={openCreate}><Plus className="w-4 h-4 mr-1.5" />Nuova azienda</Button>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input className="pl-9" placeholder="Cerca azienda…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <div className="bg-card border border-card-border rounded-xl shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-muted-foreground">Caricamento…</div>
        ) : (companies ?? []).length === 0 ? (
          <div className="p-12 text-center">
            <Building2 className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">Nessuna azienda trovata</p>
            <Button variant="outline" className="mt-4" onClick={openCreate}>Aggiungi la prima azienda</Button>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {(companies ?? []).map(c => (
              <div key={c.id}>
                <div className="flex items-center px-4 py-3 hover:bg-muted/20 transition-colors">
                  <div className="flex-1 grid grid-cols-1 md:grid-cols-4 gap-1 min-w-0">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{c.businessName}</div>
                      <div className="text-xs flex items-center gap-1 mt-0.5 truncate">
                        <Stethoscope className="w-3 h-3 flex-shrink-0 text-primary" />
                        {c.doctorLastName || c.doctorFirstName
                          ? <span className="text-muted-foreground truncate">{c.doctorLastName} {c.doctorFirstName}</span>
                          : <span className="text-amber-600 dark:text-amber-500">Nessun medico</span>}
                      </div>
                    </div>
                    <div className="text-muted-foreground text-sm hidden md:block">{c.vatNumber ?? "—"}</div>
                    <div className="text-muted-foreground text-sm hidden md:block">{c.city ? `${c.city}${c.province ? ` (${c.province})` : ""}` : "—"}</div>
                    <div className="text-muted-foreground text-sm hidden md:block">{c.contactName ?? "—"}</div>
                  </div>
                  <div className="flex items-center gap-1 ml-2">
                    <Button
                      variant="ghost" size="sm"
                      className={`text-xs gap-1 ${showLocationsFor === c.id ? "text-primary" : "text-muted-foreground"}`}
                      onClick={() => setShowLocationsFor(showLocationsFor === c.id ? null : c.id)}
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      Sedi
                      {showLocationsFor === c.id ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </Button>
                    <Button variant="ghost" size="icon" title="Scheda PDF" disabled={exportingId === c.id} onClick={() => handleExport(c)}>
                      {exportingId === c.id ? <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" /> : <FileDown className="w-3.5 h-3.5 text-primary" />}
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => openEdit(c)}><Pencil className="w-3.5 h-3.5" /></Button>
                    <Button variant="ghost" size="icon" onClick={() => handleDelete(c.id)}><Trash2 className="w-3.5 h-3.5 text-destructive" /></Button>
                  </div>
                </div>
                {showLocationsFor === c.id && (
                  <div className="px-4 pb-4 bg-muted/20 border-t border-border">
                    <div className="pt-3">
                      <LocationsSection companyId={c.id} />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editItem ? "Modifica azienda" : "Nuova azienda"}</DialogTitle>
          </DialogHeader>

          <CompanyForm
            defaultValues={editItem ? {
              ...editItem,
              vatNumber: editItem.vatNumber ?? undefined,
              taxCode: editItem.taxCode ?? undefined,
              address: editItem.address ?? undefined,
              city: editItem.city ?? undefined,
              province: editItem.province ?? undefined,
              postalCode: editItem.postalCode ?? undefined,
              email: editItem.email ?? undefined,
              phone: editItem.phone ?? undefined,
              contactName: editItem.contactName ?? undefined,
              contactRole: editItem.contactRole ?? undefined,
              notes: editItem.notes ?? undefined,
              doctorId: editItem.doctorId != null ? String(editItem.doctorId) : "none",
            } : undefined}
            onSubmit={handleSubmit}
            isLoading={createMut.isPending || updateMut.isPending}
            doctors={doctors ?? []}
          />

          {editItem && (
            <div className="border-t pt-4 mt-2">
              <LocationsSection companyId={editItem.id} />
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Annulla</Button>
            <Button type="submit" form="company-form" disabled={createMut.isPending || updateMut.isPending}>
              {createMut.isPending || updateMut.isPending ? "Salvataggio…" : "Salva"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
