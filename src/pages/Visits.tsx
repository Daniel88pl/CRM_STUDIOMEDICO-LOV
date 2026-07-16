import { useState } from "react";
import {
  useListVisits, useCreateVisit, useUpdateVisit, useDeleteVisit,
  useListEmployees, useListDoctors, useListProtocols, useListCompanies,
  getListVisitsQueryKey,
} from "@/lib/api";
import type { Visit, VisitInput, VisitUpdate } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, Calendar } from "lucide-react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  getStatusBadgeClass, getStatusLabel, getOutcomeBadgeClass, getOutcomeLabel,
  getVisitTypeLabel, formatDateTime,
} from "@/lib/deadlineColors";

const schema = z.object({
  employeeId: z.coerce.number().int().positive("Dipendente obbligatorio"),
  doctorId: z.coerce.number().int().optional(),
  protocolId: z.coerce.number().int().optional(),
  scheduledAt: z.string().min(1, "Data obbligatoria"),
  durationMinutes: z.coerce.number().int().optional(),
  visitType: z.enum(["preventiva", "periodica", "straordinaria", "rientro"]),
  status: z.enum(["pianificata", "effettuata", "annullata", "rimandata"]),
  outcome: z.enum(["idoneo", "idoneo_con_limitazioni", "non_idoneo", "sospeso"]).optional(),
  outcomeNotes: z.string().optional(),
  nextVisitDate: z.string().optional(),
  notes: z.string().optional(),
});
type FormData = z.infer<typeof schema>;

function VisitForm({ defaultValues, onSubmit }: { defaultValues?: Partial<FormData>; onSubmit: (d: FormData) => void }) {
  const { register, handleSubmit, control, watch, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { visitType: "periodica", status: "pianificata", ...defaultValues },
  });
  const { data: employees } = useListEmployees();
  const { data: doctors } = useListDoctors();
  const { data: protocols } = useListProtocols();
  const status = watch("status");

  return (
    <form id="visit-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2">
          <Label>Dipendente *</Label>
          <Controller name="employeeId" control={control} render={({ field }) => (
            <Select value={field.value ? String(field.value) : ""} onValueChange={v => field.onChange(Number(v))}>
              <SelectTrigger data-testid="select-employeeId"><SelectValue placeholder="Seleziona dipendente" /></SelectTrigger>
              <SelectContent>
                {(employees ?? []).map(e => <SelectItem key={e.id} value={String(e.id)}>{e.lastName} {e.firstName} – {e.companyName}</SelectItem>)}
              </SelectContent>
            </Select>
          )} />
          {errors.employeeId && <p className="text-xs text-destructive mt-1">{errors.employeeId.message}</p>}
        </div>
        <div className="col-span-2">
          <Label>Medico</Label>
          <Controller name="doctorId" control={control} render={({ field }) => (
            <Select value={field.value ? String(field.value) : "none"} onValueChange={v => field.onChange(v === "none" ? undefined : Number(v))}>
              <SelectTrigger data-testid="select-doctorId"><SelectValue placeholder="Nessun medico" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Nessun medico</SelectItem>
                {(doctors ?? []).filter(d => d.active).map(d => <SelectItem key={d.id} value={String(d.id)}>{d.lastName} {d.firstName}</SelectItem>)}
              </SelectContent>
            </Select>
          )} />
        </div>
        <div className="col-span-2">
          <Label>Protocollo</Label>
          <Controller name="protocolId" control={control} render={({ field }) => (
            <Select value={field.value ? String(field.value) : "none"} onValueChange={v => field.onChange(v === "none" ? undefined : Number(v))}>
              <SelectTrigger data-testid="select-protocolId"><SelectValue placeholder="Nessun protocollo" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Nessun protocollo</SelectItem>
                {(protocols ?? []).filter(p => p.active).map(p => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )} />
        </div>
        <div>
          <Label>Data/ora *</Label>
          <Input data-testid="input-scheduledAt" type="datetime-local" {...register("scheduledAt")} />
          {errors.scheduledAt && <p className="text-xs text-destructive mt-1">{errors.scheduledAt.message}</p>}
        </div>
        <div>
          <Label>Durata (min)</Label>
          <Input data-testid="input-durationMinutes" type="number" min={5} step={5} {...register("durationMinutes")} />
        </div>
        <div>
          <Label>Tipo visita *</Label>
          <Controller name="visitType" control={control} render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger data-testid="select-visitType"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="preventiva">Preventiva</SelectItem>
                <SelectItem value="periodica">Periodica</SelectItem>
                <SelectItem value="straordinaria">Straordinaria</SelectItem>
                <SelectItem value="rientro">Rientro</SelectItem>
              </SelectContent>
            </Select>
          )} />
        </div>
        <div>
          <Label>Stato *</Label>
          <Controller name="status" control={control} render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger data-testid="select-status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="pianificata">Pianificata</SelectItem>
                <SelectItem value="effettuata">Effettuata</SelectItem>
                <SelectItem value="annullata">Annullata</SelectItem>
                <SelectItem value="rimandata">Rimandata</SelectItem>
              </SelectContent>
            </Select>
          )} />
        </div>
        {status === "effettuata" && (
          <>
            <div className="col-span-2">
              <Label>Esito</Label>
              <Controller name="outcome" control={control} render={({ field }) => (
                <Select value={field.value ?? "none"} onValueChange={v => field.onChange(v === "none" ? undefined : v)}>
                  <SelectTrigger data-testid="select-outcome"><SelectValue placeholder="Seleziona esito" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    <SelectItem value="idoneo">Idoneo</SelectItem>
                    <SelectItem value="idoneo_con_limitazioni">Idoneo con limitazioni</SelectItem>
                    <SelectItem value="non_idoneo">Non idoneo</SelectItem>
                    <SelectItem value="sospeso">Sospeso</SelectItem>
                  </SelectContent>
                </Select>
              )} />
            </div>
            <div className="col-span-2">
              <Label>Note esito</Label>
              <Textarea data-testid="input-outcomeNotes" rows={2} {...register("outcomeNotes")} />
            </div>
            <div className="col-span-2">
              <Label>Prossima visita (auto-calcolata se protocollo impostato)</Label>
              <Input data-testid="input-nextVisitDate" type="date" {...register("nextVisitDate")} />
            </div>
          </>
        )}
        <div className="col-span-2">
          <Label>Note</Label>
          <Textarea data-testid="input-notes" rows={2} {...register("notes")} />
        </div>
      </div>
    </form>
  );
}

export default function Visits() {
  const [companyFilter, setCompanyFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editItem, setEditItem] = useState<Visit | null>(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: companies } = useListCompanies();
  const { data: visits, isLoading } = useListVisits({
    company_id: companyFilter !== "all" ? Number(companyFilter) : undefined,
    status: statusFilter !== "all" ? statusFilter : undefined,
  });
  const createMut = useCreateVisit();
  const updateMut = useUpdateVisit();
  const deleteMut = useDeleteVisit();

  function invalidate() { qc.invalidateQueries({ queryKey: getListVisitsQueryKey() }); }

  function handleSubmit(data: FormData) {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v !== "" && v !== undefined && v !== null && v !== "none") clean[k] = v;
    }
    if (editItem) {
      updateMut.mutate({ id: editItem.id, data: clean as unknown as VisitUpdate }, {
        onSuccess: () => { toast({ title: "Visita aggiornata" }); setDialogOpen(false); invalidate(); },
        onError: () => toast({ title: "Errore", variant: "destructive" }),
      });
    } else {
      createMut.mutate({ data: clean as unknown as VisitInput }, {
        onSuccess: () => { toast({ title: "Visita creata" }); setDialogOpen(false); invalidate(); },
        onError: () => toast({ title: "Errore", variant: "destructive" }),
      });
    }
  }

  function handleDelete(id: number) {
    if (!confirm("Eliminare questa visita?")) return;
    deleteMut.mutate({ id }, {
      onSuccess: () => { toast({ title: "Eliminata" }); invalidate(); },
      onError: () => toast({ title: "Errore", variant: "destructive" }),
    });
  }

  function toLocalDatetimeString(iso: string | null | undefined) {
    if (!iso) return "";
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Visite</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Visite mediche pianificate ed effettuate</p>
        </div>
        <Button data-testid="button-new-visit" onClick={() => { setEditItem(null); setDialogOpen(true); }}>
          <Plus className="w-4 h-4 mr-1.5" />Nuova visita
        </Button>
      </div>

      <div className="flex gap-3 flex-wrap">
        <Select value={companyFilter} onValueChange={setCompanyFilter}>
          <SelectTrigger data-testid="select-filter-company" className="w-52"><SelectValue placeholder="Tutte le aziende" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tutte le aziende</SelectItem>
            {(companies ?? []).map(c => <SelectItem key={c.id} value={String(c.id)}>{c.businessName}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger data-testid="select-filter-status" className="w-44"><SelectValue placeholder="Tutti gli stati" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tutti gli stati</SelectItem>
            <SelectItem value="pianificata">Pianificata</SelectItem>
            <SelectItem value="effettuata">Effettuata</SelectItem>
            <SelectItem value="annullata">Annullata</SelectItem>
            <SelectItem value="rimandata">Rimandata</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="bg-card border border-card-border rounded-xl shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-muted-foreground">Caricamento…</div>
        ) : (visits ?? []).length === 0 ? (
          <div className="p-12 text-center">
            <Calendar className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">Nessuna visita trovata</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Dipendente</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden md:table-cell">Azienda</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Data/ora</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden sm:table-cell">Tipo</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Stato</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden lg:table-cell">Esito</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden lg:table-cell">Medico</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(visits ?? []).map(v => (
                  <tr key={v.id} data-testid={`row-visit-${v.id}`} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-medium">{v.employeeLastName} {v.employeeFirstName}</td>
                    <td className="px-4 py-3 text-muted-foreground hidden md:table-cell">{v.companyName ?? "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDateTime(v.scheduledAt)}</td>
                    <td className="px-4 py-3 text-muted-foreground hidden sm:table-cell">{getVisitTypeLabel(v.visitType)}</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getStatusBadgeClass(v.status)}`}>{getStatusLabel(v.status)}</span>
                    </td>
                    <td className="px-4 py-3 hidden lg:table-cell">
                      {v.outcome ? <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getOutcomeBadgeClass(v.outcome)}`}>{getOutcomeLabel(v.outcome)}</span> : "—"}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground hidden lg:table-cell">
                      {v.doctorLastName ? `${v.doctorLastName} ${v.doctorFirstName}` : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 justify-end">
                        <Button variant="ghost" size="icon" data-testid={`button-edit-visit-${v.id}`} onClick={() => { setEditItem(v); setDialogOpen(true); }}><Pencil className="w-3.5 h-3.5" /></Button>
                        <Button variant="ghost" size="icon" data-testid={`button-delete-visit-${v.id}`} onClick={() => handleDelete(v.id)}><Trash2 className="w-3.5 h-3.5 text-destructive" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editItem ? "Modifica visita" : "Nuova visita"}</DialogTitle></DialogHeader>
          <VisitForm
            defaultValues={editItem ? {
              employeeId: editItem.employeeId,
              doctorId: editItem.doctorId ?? undefined,
              protocolId: editItem.protocolId ?? undefined,
              scheduledAt: toLocalDatetimeString(editItem.scheduledAt),
              durationMinutes: editItem.durationMinutes ?? undefined,
              visitType: editItem.visitType as "preventiva" | "periodica" | "straordinaria" | "rientro",
              status: editItem.status as "pianificata" | "effettuata" | "annullata" | "rimandata",
              outcome: (editItem.outcome as "idoneo" | "idoneo_con_limitazioni" | "non_idoneo" | "sospeso") ?? undefined,
              outcomeNotes: editItem.outcomeNotes ?? undefined,
              nextVisitDate: editItem.nextVisitDate ?? undefined,
              notes: editItem.notes ?? undefined,
            } : undefined}
            onSubmit={handleSubmit}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Annulla</Button>
            <Button data-testid="button-save-visit" type="submit" form="visit-form">Salva</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
