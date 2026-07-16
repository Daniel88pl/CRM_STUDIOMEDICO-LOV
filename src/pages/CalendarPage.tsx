import { useRef, useState, useCallback } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import type {
  EventClickArg,
  EventDropArg,
  EventContentArg,
  EventInput,
} from "@fullcalendar/core";
import type { DateClickArg } from "@fullcalendar/interaction";
import {
  useListVisits,
  useCreateVisit,
  useUpdateVisit,
  useDeleteVisit,
  useListCompanies,
  useListDoctors,
  useListEmployees,
  useListProtocols,
  useListDeadlines,
  getListVisitsQueryKey,
} from "@/lib/api";
import type { Visit, VisitInput, VisitUpdate, EmployeeDeadline } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Pencil, Trash2, CalendarDays, Plus, Clock } from "lucide-react";
import itLocale from "@fullcalendar/core/locales/it";

// ── Status colours (bg, text, border) ────────────────────────────────────────
const STATUS_STYLE: Record<string, { bg: string; text: string; border: string }> = {
  pianificata: { bg: "#dbeafe", text: "#1d3a8a", border: "#3b82f6" },
  effettuata:  { bg: "#dcfce7", text: "#14532d", border: "#22c55e" },
  annullata:   { bg: "#fee2e2", text: "#7f1d1d", border: "#ef4444" },
  rimandata:   { bg: "#fef9c3", text: "#713f12", border: "#eab308" },
};

// Stile distinto per le "prossime visite previste" (scadenze calcolate, non ancora registrate)
const DEADLINE_STYLE = { bg: "#fff7ed", text: "#9a3412", border: "#f97316" };

function visitColor(status: string) {
  return STATUS_STYLE[status] ?? { bg: "#f3f4f6", text: "#374151", border: "#9ca3af" };
}

// ── Form schema (same as Visits.tsx) ────────────────────────────────────────
const schema = z.object({
  employeeId: z.coerce.number().int().positive("Dipendente obbligatorio"),
  doctorId: z.coerce.number().int().optional(),
  protocolId: z.coerce.number().int().optional(),
  scheduledAt: z.string().min(1, "Data obbligatoria"),
  durationMinutes: z.coerce.number().int().optional(),
  visitType: z.enum(["preventiva", "periodica", "straordinaria", "rientro"]),
  status: z.enum(["pianificata", "effettuata", "annullata", "rimandata"]),
  outcome: z
    .enum(["idoneo", "idoneo_con_limitazioni", "non_idoneo", "sospeso"])
    .optional(),
  outcomeNotes: z.string().optional(),
  nextVisitDate: z.string().optional(),
  notes: z.string().optional(),
});
type FormData = z.infer<typeof schema>;

function toLocalDatetimeString(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ── Edit dialog ───────────────────────────────────────────────────────────────
function EditDialog({
  visit,
  onClose,
  onSaved,
}: {
  visit: Visit;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const updateMut = useUpdateVisit();
  const deleteMut = useDeleteVisit();
  const { data: employees } = useListVisits();
  const { data: doctors } = useListDoctors();

  const { register, handleSubmit, control, watch, formState: { errors } } =
    useForm<FormData>({
      resolver: zodResolver(schema),
      defaultValues: {
        employeeId: visit.employeeId,
        doctorId: visit.doctorId ?? undefined,
        protocolId: visit.protocolId ?? undefined,
        scheduledAt: toLocalDatetimeString(visit.scheduledAt),
        durationMinutes: visit.durationMinutes ?? undefined,
        visitType: visit.visitType as FormData["visitType"],
        status: visit.status as FormData["status"],
        outcome: (visit.outcome as FormData["outcome"]) ?? undefined,
        outcomeNotes: visit.outcomeNotes ?? undefined,
        nextVisitDate: visit.nextVisitDate ?? undefined,
        notes: visit.notes ?? undefined,
      },
    });

  const status = watch("status");

  function handleSave(data: FormData) {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v !== "" && v !== undefined && v !== null && v !== "none") clean[k] = v;
    }
    updateMut.mutate(
      { id: visit.id, data: clean as VisitUpdate },
      {
        onSuccess: () => {
          toast({ title: "Visita aggiornata" });
          onSaved();
        },
        onError: () => toast({ title: "Errore", variant: "destructive" }),
      }
    );
  }

  function handleDelete() {
    if (!confirm("Eliminare questa visita?")) return;
    deleteMut.mutate(
      { id: visit.id },
      {
        onSuccess: () => {
          toast({ title: "Visita eliminata" });
          onSaved();
        },
        onError: () => toast({ title: "Errore", variant: "destructive" }),
      }
    );
  }

  // Unique employees from visits list (for the select)
  const empOptions = (employees ?? []).reduce<{ id: number; label: string }[]>(
    (acc, v) => {
      if (!acc.find((x) => x.id === v.employeeId)) {
        acc.push({
          id: v.employeeId,
          label: `${v.employeeLastName ?? ""} ${v.employeeFirstName ?? ""}`.trim(),
        });
      }
      return acc;
    },
    []
  );

  return (
    <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>
          Modifica visita — {visit.employeeLastName} {visit.employeeFirstName}
        </DialogTitle>
      </DialogHeader>

      <form id="cal-edit-form" onSubmit={handleSubmit(handleSave)} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          {/* Dipendente */}
          <div className="col-span-2">
            <Label>Dipendente *</Label>
            <Controller
              name="employeeId"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value ? String(field.value) : ""}
                  onValueChange={(v) => field.onChange(Number(v))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Seleziona dipendente" />
                  </SelectTrigger>
                  <SelectContent>
                    {empOptions.map((e) => (
                      <SelectItem key={e.id} value={String(e.id)}>
                        {e.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.employeeId && (
              <p className="text-xs text-destructive mt-1">{errors.employeeId.message}</p>
            )}
          </div>

          {/* Medico */}
          <div className="col-span-2">
            <Label>Medico</Label>
            <Controller
              name="doctorId"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value ? String(field.value) : "none"}
                  onValueChange={(v) =>
                    field.onChange(v === "none" ? undefined : Number(v))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Nessun medico" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nessun medico</SelectItem>
                    {(doctors ?? [])
                      .filter((d) => d.active)
                      .map((d) => (
                        <SelectItem key={d.id} value={String(d.id)}>
                          {d.lastName} {d.firstName}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          {/* Data/ora */}
          <div>
            <Label>Data/ora *</Label>
            <Input type="datetime-local" {...register("scheduledAt")} />
            {errors.scheduledAt && (
              <p className="text-xs text-destructive mt-1">{errors.scheduledAt.message}</p>
            )}
          </div>

          {/* Durata */}
          <div>
            <Label>Durata (min)</Label>
            <Input type="number" min={5} step={5} {...register("durationMinutes")} />
          </div>

          {/* Tipo */}
          <div>
            <Label>Tipo visita *</Label>
            <Controller
              name="visitType"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="preventiva">Preventiva</SelectItem>
                    <SelectItem value="periodica">Periodica</SelectItem>
                    <SelectItem value="straordinaria">Straordinaria</SelectItem>
                    <SelectItem value="rientro">Rientro</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          {/* Stato */}
          <div>
            <Label>Stato *</Label>
            <Controller
              name="status"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pianificata">Pianificata</SelectItem>
                    <SelectItem value="effettuata">Effettuata</SelectItem>
                    <SelectItem value="annullata">Annullata</SelectItem>
                    <SelectItem value="rimandata">Rimandata</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          {/* Esito (solo se effettuata) */}
          {status === "effettuata" && (
            <>
              <div className="col-span-2">
                <Label>Esito</Label>
                <Controller
                  name="outcome"
                  control={control}
                  render={({ field }) => (
                    <Select
                      value={field.value ?? "none"}
                      onValueChange={(v) =>
                        field.onChange(v === "none" ? undefined : v)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Seleziona esito" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">—</SelectItem>
                        <SelectItem value="idoneo">Idoneo</SelectItem>
                        <SelectItem value="idoneo_con_limitazioni">
                          Idoneo con limitazioni
                        </SelectItem>
                        <SelectItem value="non_idoneo">Non idoneo</SelectItem>
                        <SelectItem value="sospeso">Sospeso</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
              <div className="col-span-2">
                <Label>Note esito</Label>
                <Textarea rows={2} {...register("outcomeNotes")} />
              </div>
              <div className="col-span-2">
                <Label>Prossima visita</Label>
                <Input type="date" {...register("nextVisitDate")} />
              </div>
            </>
          )}

          <div className="col-span-2">
            <Label>Note</Label>
            <Textarea rows={2} {...register("notes")} />
          </div>
        </div>
      </form>

      <DialogFooter className="flex items-center justify-between">
        <Button
          variant="destructive"
          size="sm"
          onClick={handleDelete}
          disabled={deleteMut.isPending}
        >
          <Trash2 className="w-3.5 h-3.5 mr-1.5" />
          Elimina
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose}>
            Annulla
          </Button>
          <Button
            type="submit"
            form="cal-edit-form"
            disabled={updateMut.isPending}
          >
            <Pencil className="w-3.5 h-3.5 mr-1.5" />
            Salva
          </Button>
        </div>
      </DialogFooter>
    </DialogContent>
  );
}

// ── Create dialog ─────────────────────────────────────────────────────────────
function CreateDialog({
  initialDatetime,
  initialEmployeeId,
  initialProtocolId,
  onClose,
  onSaved,
}: {
  initialDatetime: string;
  initialEmployeeId?: number;
  initialProtocolId?: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const createMut = useCreateVisit();
  const { data: employees } = useListEmployees();
  const { data: doctors } = useListDoctors();
  const { data: protocols } = useListProtocols();

  const { register, handleSubmit, control, watch, formState: { errors } } =
    useForm<FormData>({
      resolver: zodResolver(schema),
      defaultValues: {
        employeeId: initialEmployeeId,
        protocolId: initialProtocolId,
        scheduledAt: initialDatetime,
        visitType: "periodica",
        status: "pianificata",
      },
    });

  const status = watch("status");

  function handleCreate(data: FormData) {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v !== "" && v !== undefined && v !== null && v !== "none") clean[k] = v;
    }
    createMut.mutate(
      { data: clean as unknown as VisitInput },
      {
        onSuccess: () => {
          toast({ title: "Visita creata" });
          onSaved();
        },
        onError: () => toast({ title: "Errore nella creazione", variant: "destructive" }),
      }
    );
  }

  return (
    <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Plus className="w-4 h-4 text-primary" />
          Nuova visita
        </DialogTitle>
      </DialogHeader>

      <form id="cal-create-form" onSubmit={handleSubmit(handleCreate)} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          {/* Dipendente */}
          <div className="col-span-2">
            <Label>Dipendente *</Label>
            <Controller
              name="employeeId"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value ? String(field.value) : ""}
                  onValueChange={(v) => field.onChange(Number(v))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Seleziona dipendente" />
                  </SelectTrigger>
                  <SelectContent>
                    {(employees ?? []).map((e) => (
                      <SelectItem key={e.id} value={String(e.id)}>
                        {e.lastName} {e.firstName}
                        {e.companyName ? ` – ${e.companyName}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.employeeId && (
              <p className="text-xs text-destructive mt-1">{errors.employeeId.message}</p>
            )}
          </div>

          {/* Medico */}
          <div className="col-span-2">
            <Label>Medico</Label>
            <Controller
              name="doctorId"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value ? String(field.value) : "none"}
                  onValueChange={(v) => field.onChange(v === "none" ? undefined : Number(v))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Nessun medico" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nessun medico</SelectItem>
                    {(doctors ?? [])
                      .filter((d) => d.active)
                      .map((d) => (
                        <SelectItem key={d.id} value={String(d.id)}>
                          {d.lastName} {d.firstName}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          {/* Protocollo */}
          <div className="col-span-2">
            <Label>Protocollo</Label>
            <Controller
              name="protocolId"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value ? String(field.value) : "none"}
                  onValueChange={(v) => field.onChange(v === "none" ? undefined : Number(v))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Nessun protocollo" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nessun protocollo</SelectItem>
                    {(protocols ?? [])
                      .filter((p) => p.active)
                      .map((p) => (
                        <SelectItem key={p.id} value={String(p.id)}>
                          {p.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          {/* Data/ora */}
          <div>
            <Label>Data/ora *</Label>
            <Input type="datetime-local" {...register("scheduledAt")} />
            {errors.scheduledAt && (
              <p className="text-xs text-destructive mt-1">{errors.scheduledAt.message}</p>
            )}
          </div>

          {/* Durata */}
          <div>
            <Label>Durata (min)</Label>
            <Input type="number" min={5} step={5} {...register("durationMinutes")} />
          </div>

          {/* Tipo */}
          <div>
            <Label>Tipo visita *</Label>
            <Controller
              name="visitType"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="preventiva">Preventiva</SelectItem>
                    <SelectItem value="periodica">Periodica</SelectItem>
                    <SelectItem value="straordinaria">Straordinaria</SelectItem>
                    <SelectItem value="rientro">Rientro</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          {/* Stato */}
          <div>
            <Label>Stato *</Label>
            <Controller
              name="status"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pianificata">Pianificata</SelectItem>
                    <SelectItem value="effettuata">Effettuata</SelectItem>
                    <SelectItem value="annullata">Annullata</SelectItem>
                    <SelectItem value="rimandata">Rimandata</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          {/* Esito (solo se effettuata) */}
          {status === "effettuata" && (
            <>
              <div className="col-span-2">
                <Label>Esito</Label>
                <Controller
                  name="outcome"
                  control={control}
                  render={({ field }) => (
                    <Select
                      value={field.value ?? "none"}
                      onValueChange={(v) => field.onChange(v === "none" ? undefined : v)}
                    >
                      <SelectTrigger><SelectValue placeholder="Seleziona esito" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">—</SelectItem>
                        <SelectItem value="idoneo">Idoneo</SelectItem>
                        <SelectItem value="idoneo_con_limitazioni">Idoneo con limitazioni</SelectItem>
                        <SelectItem value="non_idoneo">Non idoneo</SelectItem>
                        <SelectItem value="sospeso">Sospeso</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
              <div className="col-span-2">
                <Label>Note esito</Label>
                <Textarea rows={2} {...register("outcomeNotes")} />
              </div>
              <div className="col-span-2">
                <Label>Prossima visita</Label>
                <Input type="date" {...register("nextVisitDate")} />
              </div>
            </>
          )}

          <div className="col-span-2">
            <Label>Note</Label>
            <Textarea rows={2} {...register("notes")} />
          </div>
        </div>
      </form>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Annulla</Button>
        <Button type="submit" form="cal-create-form" disabled={createMut.isPending}>
          <Plus className="w-3.5 h-3.5 mr-1.5" />
          {createMut.isPending ? "Salvataggio…" : "Crea visita"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

// ── Calendar page ─────────────────────────────────────────────────────────────
export default function CalendarPage() {
  const calRef = useRef<FullCalendar>(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const [companyFilter, setCompanyFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [doctorFilter, setDoctorFilter] = useState("all");
  const [selectedVisit, setSelectedVisit] = useState<Visit | null>(null);
  const [createPrefill, setCreatePrefill] = useState<
    { datetime: string; employeeId?: number; protocolId?: number } | null
  >(null);

  const { data: companies } = useListCompanies();
  const { data: doctors } = useListDoctors();
  const { data: visits } = useListVisits({
    company_id: companyFilter !== "all" ? Number(companyFilter) : undefined,
    status: statusFilter !== "all" ? statusFilter : undefined,
    doctor_id: doctorFilter !== "all" ? Number(doctorFilter) : undefined,
  });
  // Scadenze calcolate (prossime visite previste). Filtrate per azienda se attivo il filtro.
  const { data: deadlines } = useListDeadlines({
    company_id: companyFilter !== "all" ? Number(companyFilter) : undefined,
  });

  const updateMut = useUpdateVisit();

  function invalidate() {
    qc.invalidateQueries({ queryKey: getListVisitsQueryKey() });
    // Le scadenze (previsioni) dipendono dalle visite effettuate: vanno rinfrescate anch'esse.
    qc.invalidateQueries({ queryKey: ["listDeadlines"] });
  }

  // Convert visits to FullCalendar events
  const visitEvents: EventInput[] = (visits ?? []).map((v) => {
    const c = visitColor(v.status);
    const end = v.durationMinutes
      ? new Date(new Date(v.scheduledAt).getTime() + v.durationMinutes * 60000).toISOString()
      : undefined;
    return {
      id: String(v.id),
      title: `${v.employeeLastName ?? ""} ${v.employeeFirstName ?? ""}`.trim(),
      start: v.scheduledAt,
      end,
      backgroundColor: c.bg,
      borderColor: c.border,
      textColor: c.text,
      extendedProps: { visit: v },
    };
  });

  // Dipendenti che hanno GIÀ una prossima visita programmata (pianificata/rimandata, futura):
  // per loro non mostriamo il promemoria della scadenza (è già a calendario come visita reale).
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const scheduledEmployeeIds = new Set(
    (visits ?? [])
      .filter((v) => (v.status === "pianificata" || v.status === "rimandata") && new Date(v.scheduledAt) >= todayStart)
      .map((v) => v.employeeId)
  );

  // "Prossime visite previste": una per dipendente, dalla scadenza calcolata (ultima visita effettuata + intervallo).
  // Mostrate solo nella vista non filtrata per stato/medico (sono previsioni, non visite reali con stato/medico).
  const showDeadlines = statusFilter === "all" && doctorFilter === "all";
  const deadlineEvents: EventInput[] = showDeadlines
    ? (deadlines ?? [])
        .filter((d) => d.nextDueDate && !scheduledEmployeeIds.has(d.employeeId))
        .map((d) => ({
          id: `deadline-${d.employeeId}`,
          title: `${d.lastName} ${d.firstName}`,
          start: d.nextDueDate!,
          allDay: true,
          editable: false,
          backgroundColor: DEADLINE_STYLE.bg,
          borderColor: DEADLINE_STYLE.border,
          textColor: DEADLINE_STYLE.text,
          extendedProps: { deadline: d },
        }))
    : [];

  const events: EventInput[] = [...visitEvents, ...deadlineEvents];

  // Drag & drop handler (solo visite reali; le previsioni non sono trascinabili)
  const handleEventDrop = useCallback(
    (info: EventDropArg) => {
      const v = info.event.extendedProps.visit as Visit | undefined;
      if (!v) {
        info.revert();
        return;
      }
      const newStart = info.event.start;
      if (!newStart) {
        info.revert();
        return;
      }
      updateMut.mutate(
        {
          id: v.id,
          data: { scheduledAt: newStart.toISOString() } as VisitUpdate,
        },
        {
          onSuccess: () => {
            toast({ title: "Visita spostata" });
            invalidate();
          },
          onError: () => {
            toast({ title: "Errore nello spostamento", variant: "destructive" });
            info.revert();
          },
        }
      );
    },
    [updateMut, toast]
  );

  // Click on event → visita reale apre la modifica; previsione apre la creazione precompilata
  const handleEventClick = useCallback((info: EventClickArg) => {
    const v = info.event.extendedProps.visit as Visit | undefined;
    if (v) {
      setSelectedVisit(v);
      return;
    }
    const d = info.event.extendedProps.deadline as EmployeeDeadline | undefined;
    if (d && d.nextDueDate) {
      // Precompila la nuova visita per questo dipendente alla data di scadenza (ore 09:00)
      setCreatePrefill({
        datetime: `${d.nextDueDate}T09:00`,
        employeeId: d.employeeId,
        protocolId: d.protocolId ?? undefined,
      });
    }
  }, []);

  // Click on empty day/slot → open create dialog pre-filled with that datetime
  const handleDateClick = useCallback((info: DateClickArg) => {
    const d = info.date;
    // In month view the time is 00:00 — default to 08:00 for usability
    if (d.getHours() === 0 && d.getMinutes() === 0) {
      d.setHours(8, 0, 0, 0);
    }
    const pad = (n: number) => String(n).padStart(2, "0");
    const dt = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    setCreatePrefill({ datetime: dt });
  }, []);

  // Custom event render — compact pill with status colour
  function renderEvent(arg: EventContentArg) {
    const deadline = arg.event.extendedProps.deadline as EmployeeDeadline | undefined;
    if (deadline) {
      return (
        <div
          style={{
            backgroundColor: arg.event.backgroundColor,
            borderLeft: `3px dashed ${arg.event.borderColor}`,
            color: arg.event.textColor,
          }}
          className="rounded px-1.5 py-0.5 text-xs leading-tight w-full overflow-hidden cursor-pointer flex items-center gap-1"
          title={`Prossima visita prevista — ${deadline.lastName} ${deadline.firstName} (${deadline.companyName})`}
        >
          <Clock className="w-3 h-3 flex-shrink-0" />
          <span className="font-semibold truncate">{arg.event.title}</span>
        </div>
      );
    }
    const v = arg.event.extendedProps.visit as Visit;
    const time = arg.event.start
      ? new Intl.DateTimeFormat("it-IT", {
          hour: "2-digit",
          minute: "2-digit",
        }).format(arg.event.start)
      : "";
    const isMonth = arg.view.type === "dayGridMonth";

    return (
      <div
        style={{
          backgroundColor: arg.event.backgroundColor,
          borderLeft: `3px solid ${arg.event.borderColor}`,
          color: arg.event.textColor,
        }}
        className="rounded px-1.5 py-0.5 text-xs leading-tight w-full overflow-hidden cursor-pointer"
      >
        <span className="font-semibold truncate block">
          {isMonth ? `${time} ` : ""}
          {arg.event.title}
        </span>
        {!isMonth && v.companyName && (
          <span className="truncate block opacity-80">{v.companyName}</span>
        )}
      </div>
    );
  }

  // Legend items
  const legend = [
    { label: "Pianificata", ...STATUS_STYLE.pianificata },
    { label: "Effettuata", ...STATUS_STYLE.effettuata },
    { label: "Annullata", ...STATUS_STYLE.annullata },
    { label: "Rimandata", ...STATUS_STYLE.rimandata },
    { label: "Prossima visita prevista", ...DEADLINE_STYLE },
  ];

  return (
    <div className="space-y-4 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <CalendarDays className="w-6 h-6 text-primary" />
            Calendario visite
          </h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            Visualizza, sposta e modifica le visite direttamente sul calendario
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap items-center">
        <Select value={companyFilter} onValueChange={setCompanyFilter}>
          <SelectTrigger className="w-52">
            <SelectValue placeholder="Tutte le aziende" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tutte le aziende</SelectItem>
            {(companies ?? []).map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.businessName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Tutti gli stati" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tutti gli stati</SelectItem>
            <SelectItem value="pianificata">Pianificata</SelectItem>
            <SelectItem value="effettuata">Effettuata</SelectItem>
            <SelectItem value="annullata">Annullata</SelectItem>
            <SelectItem value="rimandata">Rimandata</SelectItem>
          </SelectContent>
        </Select>

        <Select value={doctorFilter} onValueChange={setDoctorFilter}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Tutti i medici" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tutti i medici</SelectItem>
            {(doctors ?? [])
              .filter((d) => d.active)
              .map((d) => (
                <SelectItem key={d.id} value={String(d.id)}>
                  {d.lastName} {d.firstName}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>

        {/* Legend */}
        <div className="flex items-center gap-3 ml-auto flex-wrap">
          {legend.map((l) => (
            <div key={l.label} className="flex items-center gap-1.5">
              <span
                className="w-3 h-3 rounded-sm flex-shrink-0"
                style={{ backgroundColor: l.border }}
              />
              <span className="text-xs text-muted-foreground">{l.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Calendar */}
      <div className="bg-card border border-card-border rounded-xl shadow-sm overflow-hidden flex-1 min-h-0 p-3">
        <style>{`
          .fc .fc-toolbar-title { font-size: 1rem; font-weight: 600; }
          .fc .fc-button { font-size: 0.75rem; padding: 0.3rem 0.7rem; border-radius: 0.375rem; }
          .fc .fc-button-primary { background-color: hsl(215 90% 52%); border-color: hsl(215 90% 52%); }
          .fc .fc-button-primary:hover { background-color: hsl(215 90% 45%); border-color: hsl(215 90% 45%); }
          .fc .fc-button-primary:not(:disabled).fc-button-active { background-color: hsl(215 90% 40%); border-color: hsl(215 90% 40%); }
          .fc .fc-day-today { background-color: hsl(215 90% 52% / 0.06) !important; }
          .fc .fc-daygrid-day-number { font-size: 0.8rem; padding: 4px 6px; }
          .fc .fc-col-header-cell-cushion { font-size: 0.8rem; font-weight: 600; text-transform: capitalize; }
          .fc-event { cursor: grab !important; }
          .fc-event:active { cursor: grabbing !important; }
          .fc .fc-timegrid-slot { height: 2rem; }
        `}</style>
        <FullCalendar
          ref={calRef}
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          locale={itLocale}
          headerToolbar={{
            left: "prev,next today",
            center: "title",
            right: "dayGridMonth,timeGridWeek,timeGridDay",
          }}
          buttonText={{
            today: "Oggi",
            month: "Mese",
            week: "Settimana",
            day: "Giorno",
          }}
          events={events}
          editable={true}
          droppable={false}
          eventDrop={handleEventDrop}
          eventClick={handleEventClick}
          dateClick={handleDateClick}
          eventContent={renderEvent}
          dayMaxEvents={4}
          height="100%"
          nowIndicator={true}
          slotMinTime="07:00:00"
          slotMaxTime="20:00:00"
          allDaySlot={false}
        />
      </div>

      {/* Edit dialog */}
      <Dialog
        open={!!selectedVisit}
        onOpenChange={(open) => {
          if (!open) setSelectedVisit(null);
        }}
      >
        {selectedVisit && (
          <EditDialog
            visit={selectedVisit}
            onClose={() => setSelectedVisit(null)}
            onSaved={() => {
              setSelectedVisit(null);
              invalidate();
            }}
          />
        )}
      </Dialog>

      {/* Create dialog */}
      <Dialog
        open={!!createPrefill}
        onOpenChange={(open) => {
          if (!open) setCreatePrefill(null);
        }}
      >
        {createPrefill && (
          <CreateDialog
            initialDatetime={createPrefill.datetime}
            initialEmployeeId={createPrefill.employeeId}
            initialProtocolId={createPrefill.protocolId}
            onClose={() => setCreatePrefill(null)}
            onSaved={() => {
              setCreatePrefill(null);
              invalidate();
            }}
          />
        )}
      </Dialog>
    </div>
  );
}
