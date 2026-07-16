import { useState, useEffect } from "react";
import {
  useListEmployees, useCreateEmployee, useUpdateEmployee, useDeleteEmployee,
  useListCompanies, useListProtocols, useListJobTitles, useListDoctors,
  useGetEmployeeJobTitles, useGetEmployeeProtocols,
  useListVisits, useCreateVisit, useUpdateVisit, useDeleteVisit,
  setEmployeeJobTitles, setEmployeeProtocols,
  getJobTitleProtocols,
  getListEmployeesQueryKey, getListVisitsQueryKey,
} from "@/lib/api";
import type { Employee, EmployeeInput, EmployeeUpdate, VisitInput, VisitUpdate, JobTitle } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, Search, Users, X, FlaskConical, Briefcase, History, CalendarCheck, AlertCircle } from "lucide-react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import {
  getStatusBadgeClass, getStatusLabel, getOutcomeBadgeClass, getOutcomeLabel,
  getVisitTypeLabel, formatDateTime,
} from "@/lib/deadlineColors";

const visitSchema = z.object({
  scheduledAt: z.string().min(1, "Data obbligatoria"),
  visitType: z.enum(["preventiva", "periodica", "straordinaria", "rientro"]),
  status: z.enum(["pianificata", "effettuata", "annullata", "rimandata"]),
  doctorId: z.coerce.number().int().optional(),
  protocolId: z.coerce.number().int().optional(),
  outcome: z.enum(["idoneo", "idoneo_con_limitazioni", "non_idoneo", "sospeso"]).optional(),
  outcomeNotes: z.string().optional(),
  notes: z.string().optional(),
});
type VisitFormData = z.infer<typeof visitSchema>;

function toDatetimeLocal(iso?: string): string {
  if (!iso) return new Date().toISOString().slice(0, 16);
  return iso.slice(0, 16);
}

type Visit = import("@/lib/api").Visit;

function VisitForm({
  formId,
  register,
  handleSubmit,
  control,
  watch,
  errors,
  onSubmit,
  isPending,
  isEdit,
  onCancel,
  doctors,
  allProtocols,
}: {
  formId: string;
  register: ReturnType<typeof useForm<VisitFormData>>["register"];
  handleSubmit: ReturnType<typeof useForm<VisitFormData>>["handleSubmit"];
  control: ReturnType<typeof useForm<VisitFormData>>["control"];
  watch: ReturnType<typeof useForm<VisitFormData>>["watch"];
  errors: ReturnType<typeof useForm<VisitFormData>>["formState"]["errors"];
  onSubmit: (data: VisitFormData) => void;
  isPending: boolean;
  isEdit: boolean;
  onCancel: () => void;
  doctors: import("@/lib/api").Doctor[] | undefined;
  allProtocols: import("@/lib/api").Protocol[] | undefined;
}) {
  const status = watch("status");
  return (
    <form id={formId} onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-2 gap-3">
      <div>
        <Label>Data/ora *</Label>
        <Input type="datetime-local" {...register("scheduledAt")} />
        {errors.scheduledAt && <p className="text-xs text-destructive mt-1">{errors.scheduledAt.message}</p>}
      </div>
      <div>
        <Label>Tipo visita *</Label>
        <Controller name="visitType" control={control} render={({ field }) => (
          <Select value={field.value} onValueChange={field.onChange}>
            <SelectTrigger><SelectValue /></SelectTrigger>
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
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pianificata">Pianificata</SelectItem>
              <SelectItem value="effettuata">Effettuata</SelectItem>
              <SelectItem value="annullata">Annullata</SelectItem>
              <SelectItem value="rimandata">Rimandata</SelectItem>
            </SelectContent>
          </Select>
        )} />
      </div>
      <div>
        <Label>Medico</Label>
        <Controller name="doctorId" control={control} render={({ field }) => (
          <Select value={field.value ? String(field.value) : "none"} onValueChange={v => field.onChange(v === "none" ? undefined : Number(v))}>
            <SelectTrigger><SelectValue placeholder="Nessun medico" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Nessun medico</SelectItem>
              {(doctors ?? []).filter(d => d.active).map(d => (
                <SelectItem key={d.id} value={String(d.id)}>{d.lastName} {d.firstName}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )} />
      </div>
      <div className="col-span-2">
        <Label>Accertamento</Label>
        <Controller name="protocolId" control={control} render={({ field }) => (
          <Select value={field.value ? String(field.value) : "none"} onValueChange={v => field.onChange(v === "none" ? undefined : Number(v))}>
            <SelectTrigger><SelectValue placeholder="Nessun accertamento" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Nessun accertamento</SelectItem>
              {(allProtocols ?? []).filter(p => p.active).map(p => (
                <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
              ))}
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
                <SelectTrigger><SelectValue placeholder="Seleziona esito" /></SelectTrigger>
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
            <Textarea rows={2} {...register("outcomeNotes")} />
          </div>
        </>
      )}
      <div className="col-span-2">
        <Label>Note</Label>
        <Textarea rows={2} {...register("notes")} />
      </div>
      <div className="col-span-2 flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>Annulla</Button>
        <Button type="submit" form={formId} size="sm" disabled={isPending}>
          {isPending ? "Salvataggio…" : isEdit ? "Salva modifiche" : "Registra visita"}
        </Button>
      </div>
    </form>
  );
}

function StoricoTab({
  employee,
  empVisits,
  visitsLoading,
}: {
  employee: import("@/lib/api").Employee;
  empVisits: Visit[];
  visitsLoading: boolean;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingVisit, setEditingVisit] = useState<Visit | null>(null);
  const [deletingVisitId, setDeletingVisitId] = useState<number | null>(null);

  const createVisitMut = useCreateVisit();
  const updateVisitMut = useUpdateVisit();
  const deleteVisitMut = useDeleteVisit();
  const { data: doctors } = useListDoctors();
  const { data: allProtocols } = useListProtocols();

  const { register, handleSubmit, control, watch, reset, formState: { errors } } = useForm<VisitFormData>({
    resolver: zodResolver(visitSchema),
    defaultValues: { scheduledAt: toDatetimeLocal(), visitType: "periodica", status: "pianificata" },
  });

  function invalidate() {
    qc.invalidateQueries({ queryKey: getListVisitsQueryKey({ employee_id: employee.id }) });
    qc.invalidateQueries({ queryKey: getListVisitsQueryKey() });
  }

  function openNewForm() {
    setEditingVisit(null);
    reset({ scheduledAt: toDatetimeLocal(), visitType: "periodica", status: "pianificata" });
    setShowForm(true);
  }

  function openEditForm(v: Visit) {
    setEditingVisit(v);
    reset({
      scheduledAt: toDatetimeLocal(v.scheduledAt),
      visitType: v.visitType as VisitFormData["visitType"],
      status: v.status as VisitFormData["status"],
      doctorId: v.doctorId ?? undefined,
      protocolId: v.protocolId ?? undefined,
      outcome: (v.outcome ?? undefined) as VisitFormData["outcome"],
      outcomeNotes: v.outcomeNotes ?? undefined,
      notes: v.notes ?? undefined,
    });
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingVisit(null);
  }

  function onSubmit(data: VisitFormData) {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v !== "" && v !== undefined && v !== null) clean[k] = v;
    }
    if (editingVisit) {
      updateVisitMut.mutate({ id: editingVisit.id, data: clean as unknown as VisitUpdate }, {
        onSuccess: () => { toast({ title: "Visita aggiornata" }); closeForm(); invalidate(); },
        onError: () => toast({ title: "Errore nell'aggiornamento", variant: "destructive" }),
      });
    } else {
      clean.employeeId = employee.id;
      createVisitMut.mutate({ data: clean as unknown as VisitInput }, {
        onSuccess: () => { toast({ title: "Visita registrata" }); closeForm(); invalidate(); },
        onError: () => toast({ title: "Errore nella registrazione", variant: "destructive" }),
      });
    }
  }

  function confirmDelete(id: number) {
    deleteVisitMut.mutate({ id }, {
      onSuccess: () => { toast({ title: "Visita eliminata" }); setDeletingVisitId(null); invalidate(); },
      onError: () => toast({ title: "Errore nell'eliminazione", variant: "destructive" }),
    });
  }

  const sorted = [...empVisits].sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));
  const isPending = createVisitMut.isPending || updateVisitMut.isPending;

  return (
    <TabsContent value="storico" className="flex-1 overflow-y-auto px-6 pb-6 mt-4 space-y-4">
      {/* ── Nuova visita button / form ── */}
      {!showForm ? (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={openNewForm}>
            <Plus className="w-3.5 h-3.5 mr-1.5" />Nuova visita
          </Button>
        </div>
      ) : (
        <div className="border rounded-xl p-4 bg-muted/20 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-sm flex items-center gap-2">
              <CalendarCheck className="w-4 h-4 text-primary" />
              {editingVisit ? "Modifica visita" : "Registra nuova visita"}
            </h4>
            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={closeForm}>
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>
          <VisitForm
            formId="quick-visit-form"
            register={register}
            handleSubmit={handleSubmit}
            control={control}
            watch={watch}
            errors={errors}
            onSubmit={onSubmit}
            isPending={isPending}
            isEdit={!!editingVisit}
            onCancel={closeForm}
            doctors={doctors}
            allProtocols={allProtocols}
          />
        </div>
      )}

      {/* ── Lista storico ── */}
      {visitsLoading ? (
        <div className="py-8 text-center text-muted-foreground text-sm">Caricamento…</div>
      ) : sorted.length === 0 ? (
        <div className="py-8 text-center">
          <History className="w-9 h-9 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">Nessuna visita registrata per questo dipendente</p>
        </div>
      ) : (
        <div className="space-y-3">
          {sorted.map(v => (
            <div key={v.id} className="border rounded-lg p-4 hover:bg-muted/20 transition-colors group">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  <CalendarCheck className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                  <span className="font-semibold text-sm">{formatDateTime(v.scheduledAt)}</span>
                  <span className="text-xs text-muted-foreground">{getVisitTypeLabel(v.visitType)}</span>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getStatusBadgeClass(v.status)}`}>
                    {getStatusLabel(v.status)}
                  </span>
                  {v.outcome && (
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${getOutcomeBadgeClass(v.outcome)}`}>
                      {getOutcomeLabel(v.outcome)}
                    </span>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={() => { openEditForm(v); }}
                    title="Modifica"
                  >
                    <Pencil className="w-3 h-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity text-destructive hover:text-destructive"
                    onClick={() => setDeletingVisitId(v.id === deletingVisitId ? null : v.id)}
                    title="Elimina"
                  >
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>
              </div>
              {/* ── Confirm delete inline ── */}
              {deletingVisitId === v.id && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-destructive/10 border border-destructive/20 px-3 py-2">
                  <p className="text-xs text-destructive font-medium">Confermi l'eliminazione di questa visita?</p>
                  <div className="flex gap-1.5">
                    <Button variant="outline" size="sm" className="h-6 text-xs" onClick={() => setDeletingVisitId(null)}>
                      Annulla
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      className="h-6 text-xs"
                      disabled={deleteVisitMut.isPending}
                      onClick={() => confirmDelete(v.id)}
                    >
                      {deleteVisitMut.isPending ? "…" : "Elimina"}
                    </Button>
                  </div>
                </div>
              )}
              <div className="mt-2 ml-6 space-y-1 text-xs text-muted-foreground">
                {v.protocolName && (
                  <p className="flex items-center gap-1.5">
                    <FlaskConical className="w-3 h-3" />
                    {v.protocolName}
                  </p>
                )}
                {v.nextVisitDate && (
                  <p className="flex items-center gap-1.5 text-primary font-medium">
                    <AlertCircle className="w-3 h-3" />
                    Prossima visita: {formatDateTime(v.nextVisitDate)}
                  </p>
                )}
                {v.outcomeNotes && (
                  <p className="italic mt-1 text-foreground/60">{v.outcomeNotes}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </TabsContent>
  );
}

const schema = z.object({
  companyId: z.coerce.number().int().positive("Azienda obbligatoria"),
  firstName: z.string().min(1, "Nome obbligatorio"),
  lastName: z.string().min(1, "Cognome obbligatorio"),
  taxCode: z.string().optional(),
  birthDate: z.string().optional(),
  department: z.string().optional(),
  workplace: z.string().optional(),
  riskNotes: z.string().optional(),
  active: z.boolean().optional(),
  hireDate: z.string().optional(),
});
type FormData = z.infer<typeof schema>;

function MansioniBadge({ ids, allJobTitles }: { ids: number[]; allJobTitles: JobTitle[] }) {
  if (ids.length === 0) return <span className="text-muted-foreground">—</span>;
  const names = ids.map(id => allJobTitles.find(j => j.id === id)?.name ?? "").filter(Boolean);
  return (
    <div className="flex flex-wrap gap-1">
      {names.map(n => (
        <span key={n} className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium">{n}</span>
      ))}
    </div>
  );
}

function EmployeeDialog({
  open, onOpenChange, editItem,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editItem: Employee | null;
  onSave: (data: FormData, jobTitleIds: number[], protocolIds: number[]) => Promise<void>;
}) {
  const { register, handleSubmit, control, reset, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { active: true },
  });

  const { data: companies } = useListCompanies();
  const { data: allProtocols } = useListProtocols();
  const { data: allJobTitles } = useListJobTitles();

  const [selectedJobTitles, setSelectedJobTitles] = useState<Array<{ id: number; name: string }>>([]);
  const [selectedProtocols, setSelectedProtocols] = useState<Array<{ id: number; name: string }>>([]);
  const [addJtId, setAddJtId] = useState<string>("");
  const [addProtoId, setAddProtoId] = useState<string>("");
  const [saving, setSaving] = useState(false);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: empJobTitles } = useGetEmployeeJobTitles(editItem?.id ?? 0, { query: { enabled: !!editItem } as any });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: empProtocols } = useGetEmployeeProtocols(editItem?.id ?? 0, { query: { enabled: !!editItem } as any });

  useEffect(() => {
    if (!open) return;
    if (editItem) {
      reset({
        companyId: editItem.companyId,
        firstName: editItem.firstName,
        lastName: editItem.lastName,
        taxCode: editItem.taxCode ?? undefined,
        birthDate: editItem.birthDate ?? undefined,
        department: editItem.department ?? undefined,
        workplace: editItem.workplace ?? undefined,
        riskNotes: editItem.riskNotes ?? undefined,
        active: editItem.active,
        hireDate: editItem.hireDate ?? undefined,
      });
      setSelectedJobTitles(empJobTitles?.map(j => ({ id: j.id, name: j.name })) ?? []);
      setSelectedProtocols(empProtocols?.map(p => ({ id: p.id, name: p.name })) ?? []);
    } else {
      reset({ active: true });
      setSelectedJobTitles([]);
      setSelectedProtocols([]);
    }
  }, [open, editItem, empJobTitles, empProtocols, reset]);

  async function addJobTitle() {
    if (!addJtId) return;
    const jt = (allJobTitles ?? []).find(j => j.id === Number(addJtId));
    if (!jt || selectedJobTitles.some(x => x.id === jt.id)) return;
    setSelectedJobTitles(prev => [...prev, { id: jt.id, name: jt.name }]);
    setAddJtId("");
    try {
      const defaults = await getJobTitleProtocols(jt.id);
      setSelectedProtocols(prev => {
        const existing = new Set(prev.map(p => p.id));
        const toAdd = defaults.filter(p => !existing.has(p.id)).map(p => ({ id: p.id, name: p.name }));
        return [...prev, ...toAdd];
      });
    } catch { /* ignore */ }
  }

  function removeJobTitle(id: number) {
    setSelectedJobTitles(prev => prev.filter(j => j.id !== id));
  }

  function addProtocol() {
    if (!addProtoId) return;
    const p = (allProtocols ?? []).find(x => x.id === Number(addProtoId));
    if (!p || selectedProtocols.some(x => x.id === p.id)) return;
    setSelectedProtocols(prev => [...prev, { id: p.id, name: p.name }]);
    setAddProtoId("");
  }

  function removeProtocol(id: number) {
    setSelectedProtocols(prev => prev.filter(p => p.id !== id));
  }

  async function onSubmit(data: FormData) {
    setSaving(true);
    try {
      await onSave(data, selectedJobTitles.map(j => j.id), selectedProtocols.map(p => p.id));
    } finally {
      setSaving(false);
    }
  }

  const availableJt = (allJobTitles ?? []).filter(j => j.active && !selectedJobTitles.some(x => x.id === j.id));
  const availableProto = (allProtocols ?? []).filter(p => p.active && !selectedProtocols.some(x => x.id === p.id));

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: empVisits, isLoading: visitsLoading } = useListVisits(
    { employee_id: editItem?.id } as any,
    { query: { enabled: !!editItem } as any }
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col overflow-hidden p-0">
        <DialogHeader className="px-6 pt-6 pb-0 flex-shrink-0">
          <DialogTitle>
            {editItem ? `${editItem.lastName} ${editItem.firstName}` : "Nuovo dipendente"}
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="anagrafica" className="flex-1 flex flex-col overflow-hidden">
          <TabsList className="mx-6 mt-3 mb-0 flex-shrink-0 self-start">
            <TabsTrigger value="anagrafica">Anagrafica</TabsTrigger>
            {editItem && (
              <TabsTrigger value="storico" className="gap-1.5">
                <History className="w-3.5 h-3.5" />
                Storico visite
                {(empVisits ?? []).length > 0 && (
                  <span className="ml-0.5 text-xs bg-primary/15 text-primary px-1.5 py-0.5 rounded-full font-semibold">
                    {(empVisits ?? []).length}
                  </span>
                )}
              </TabsTrigger>
            )}
          </TabsList>

          {/* ── Tab Anagrafica ── */}
          <TabsContent value="anagrafica" className="flex-1 overflow-y-auto px-6 pb-2 mt-4 space-y-5">
        <form id="employee-form" onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          {/* ── Dati anagrafici ── */}
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Dati anagrafici</h3>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <Label>Nome *</Label>
                <Input {...register("firstName")} />
                {errors.firstName && <p className="text-xs text-destructive mt-1">{errors.firstName.message}</p>}
              </div>
              <div>
                <Label>Cognome *</Label>
                <Input {...register("lastName")} />
                {errors.lastName && <p className="text-xs text-destructive mt-1">{errors.lastName.message}</p>}
              </div>
              <div className="col-span-2">
                <Label>Azienda *</Label>
                <Controller name="companyId" control={control} render={({ field }) => (
                  <Select value={field.value ? String(field.value) : ""} onValueChange={v => field.onChange(Number(v))}>
                    <SelectTrigger><SelectValue placeholder="Seleziona azienda" /></SelectTrigger>
                    <SelectContent>
                      {(companies ?? []).map(c => <SelectItem key={c.id} value={String(c.id)}>{c.businessName}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )} />
                {errors.companyId && <p className="text-xs text-destructive mt-1">{errors.companyId.message}</p>}
              </div>
              <div>
                <Label>Codice fiscale</Label>
                <Input {...register("taxCode")} />
              </div>
              <div>
                <Label>Data nascita</Label>
                <Input type="date" {...register("birthDate")} />
              </div>
              <div>
                <Label>Reparto</Label>
                <Input {...register("department")} />
              </div>
              <div>
                <Label>Sede lavoro</Label>
                <Input {...register("workplace")} />
              </div>
              <div>
                <Label>Data assunzione</Label>
                <Input type="date" {...register("hireDate")} />
              </div>
              <div className="flex items-center gap-2 pt-4">
                <Controller name="active" control={control} render={({ field }) => (
                  <Switch checked={field.value ?? true} onCheckedChange={field.onChange} />
                )} />
                <Label>Attivo</Label>
              </div>
              <div className="col-span-2">
                <Label>Note rischi</Label>
                <Textarea rows={2} {...register("riskNotes")} />
              </div>
            </div>
          </div>

          {/* ── Mansioni ── */}
          <div className="space-y-2 border rounded-lg p-3">
            <div className="flex items-center gap-2 mb-2">
              <Briefcase className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-semibold">Mansioni</h3>
            </div>
            <div className="flex flex-wrap gap-1.5 min-h-[28px]">
              {selectedJobTitles.length === 0 ? (
                <span className="text-xs text-muted-foreground italic">Nessuna mansione assegnata</span>
              ) : selectedJobTitles.map(jt => (
                <span key={jt.id} className="flex items-center gap-1 text-xs bg-primary/10 text-primary px-2 py-1 rounded-full font-medium">
                  {jt.name}
                  <button type="button" onClick={() => removeJobTitle(jt.id)} className="hover:text-destructive">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <Select value={addJtId} onValueChange={setAddJtId}>
                <SelectTrigger className="flex-1 h-8 text-xs"><SelectValue placeholder="Aggiungi mansione…" /></SelectTrigger>
                <SelectContent>
                  {availableJt.map(j => <SelectItem key={j.id} value={String(j.id)}>{j.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button type="button" variant="outline" size="sm" onClick={addJobTitle} disabled={!addJtId}>
                <Plus className="w-3.5 h-3.5" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">Aggiungendo una mansione vengono pre-caricati i suoi accertamenti predefiniti</p>
          </div>

          {/* ── Accertamenti medici ── */}
          <div className="space-y-2 border rounded-lg p-3">
            <div className="flex items-center gap-2 mb-2">
              <FlaskConical className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-semibold">Accertamenti medici</h3>
            </div>
            <div className="divide-y divide-border border rounded-md">
              {selectedProtocols.length === 0 ? (
                <div className="text-xs text-muted-foreground italic p-3">Nessun accertamento assegnato</div>
              ) : selectedProtocols.map(p => (
                <div key={p.id} className="flex items-center justify-between px-3 py-2">
                  <span className="text-sm">{p.name}</span>
                  <button type="button" onClick={() => removeProtocol(p.id)} className="text-muted-foreground hover:text-destructive ml-2">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <Select value={addProtoId} onValueChange={setAddProtoId}>
                <SelectTrigger className="flex-1 h-8 text-xs"><SelectValue placeholder="Aggiungi accertamento…" /></SelectTrigger>
                <SelectContent>
                  {availableProto.map(p => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button type="button" variant="outline" size="sm" onClick={addProtocol} disabled={!addProtoId}>
                <Plus className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </form>
          </TabsContent>

          {/* ── Tab Storico visite ── */}
          {editItem && (
            <StoricoTab
              employee={editItem}
              empVisits={empVisits ?? []}
              visitsLoading={visitsLoading}
            />
          )}
        </Tabs>

        <div className="px-6 py-4 border-t flex-shrink-0 flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Annulla</Button>
          <Button type="submit" form="employee-form" disabled={saving}>{saving ? "Salvataggio…" : "Salva"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function Employees() {
  const [search, setSearch] = useState("");
  const [companyFilter, setCompanyFilter] = useState<string>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editItem, setEditItem] = useState<Employee | null>(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: companies } = useListCompanies();
  const { data: allJobTitles } = useListJobTitles();
  const { data: employees, isLoading } = useListEmployees({
    search: search || undefined,
    company_id: companyFilter !== "all" ? Number(companyFilter) : undefined,
  });
  const createMut = useCreateEmployee();
  const updateMut = useUpdateEmployee();
  const deleteMut = useDeleteEmployee();

  function invalidate() { qc.invalidateQueries({ queryKey: getListEmployeesQueryKey() }); }

  async function handleSave(data: FormData, jobTitleIds: number[], protocolIds: number[]) {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v !== "" && v !== undefined && v !== null) clean[k] = v;
    }

    let empId: number;
    if (editItem) {
      await new Promise<void>((resolve, reject) => {
        updateMut.mutate({ id: editItem.id, data: clean as unknown as EmployeeUpdate }, {
          onSuccess: () => resolve(),
          onError: reject,
        });
      });
      empId = editItem.id;
    } else {
      const created = await new Promise<Employee>((resolve, reject) => {
        createMut.mutate({ data: clean as unknown as EmployeeInput }, {
          onSuccess: (emp) => resolve(emp),
          onError: reject,
        });
      });
      empId = created.id;
    }

    await Promise.all([
      setEmployeeJobTitles(empId, { jobTitleIds }),
      setEmployeeProtocols(empId, { protocolIds }),
    ]);

    toast({ title: editItem ? "Dipendente aggiornato" : "Dipendente creato" });
    setDialogOpen(false);
    invalidate();
  }

  function handleDelete(id: number) {
    if (!confirm("Eliminare questo dipendente?")) return;
    deleteMut.mutate({ id }, {
      onSuccess: () => { toast({ title: "Eliminato" }); invalidate(); },
      onError: () => toast({ title: "Errore", variant: "destructive" }),
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Dipendenti</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Lavoratori soggetti a sorveglianza</p>
        </div>
        <Button onClick={() => { setEditItem(null); setDialogOpen(true); }}>
          <Plus className="w-4 h-4 mr-1.5" />Nuovo dipendente
        </Button>
      </div>

      <div className="flex gap-3 flex-wrap">
        <div className="relative max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Cerca dipendente…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <Select value={companyFilter} onValueChange={setCompanyFilter}>
          <SelectTrigger className="w-52"><SelectValue placeholder="Tutte le aziende" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tutte le aziende</SelectItem>
            {(companies ?? []).map(c => <SelectItem key={c.id} value={String(c.id)}>{c.businessName}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="bg-card border border-card-border rounded-xl shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-muted-foreground">Caricamento…</div>
        ) : (employees ?? []).length === 0 ? (
          <div className="p-12 text-center">
            <Users className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">Nessun dipendente trovato</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Nome</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden md:table-cell">Azienda</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden lg:table-cell">Mansioni</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden md:table-cell">Stato</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(employees ?? []).map(e => (
                  <tr key={e.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-medium">{e.lastName} {e.firstName}</td>
                    <td className="px-4 py-3 text-muted-foreground hidden md:table-cell">{e.companyName ?? "—"}</td>
                    <td className="px-4 py-3 hidden lg:table-cell">
                      {e.jobTitle ? (
                        <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">{e.jobTitle}</span>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${e.active ? "bg-green-100 text-green-800" : "bg-muted text-muted-foreground"}`}>
                        {e.active ? "Attivo" : "Inattivo"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 justify-end">
                        <Button variant="ghost" size="icon" onClick={() => { setEditItem(e); setDialogOpen(true); }}><Pencil className="w-3.5 h-3.5" /></Button>
                        <Button variant="ghost" size="icon" onClick={() => handleDelete(e.id)}><Trash2 className="w-3.5 h-3.5 text-destructive" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <EmployeeDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editItem={editItem}
        onSave={handleSave}
      />
    </div>
  );
}
