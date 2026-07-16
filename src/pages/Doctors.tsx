import { useState, useMemo } from "react";
import { useListDoctors, useCreateDoctor, useUpdateDoctor, useDeleteDoctor, getListDoctorsQueryKey, useListCompanies } from "@/lib/api";
import type { Doctor, DoctorInput, DoctorUpdate, Company } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, Stethoscope, Building2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Controller } from "react-hook-form";
import { useToast } from "@/hooks/use-toast";

const schema = z.object({
  firstName: z.string().min(1, "Nome obbligatorio"),
  lastName: z.string().min(1, "Cognome obbligatorio"),
  email: z.string().optional(),
  phone: z.string().optional(),
  licenseNumber: z.string().optional(),
  notes: z.string().optional(),
  active: z.boolean().optional(),
});
type FormData = z.infer<typeof schema>;

function DoctorForm({ defaultValues, onSubmit }: { defaultValues?: Partial<FormData>; onSubmit: (d: FormData) => void }) {
  const { register, handleSubmit, control, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { active: true, ...defaultValues },
  });

  return (
    <form id="doctor-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label>Nome *</Label>
          <Input data-testid="input-firstName" {...register("firstName")} />
          {errors.firstName && <p className="text-xs text-destructive mt-1">{errors.firstName.message}</p>}
        </div>
        <div>
          <Label>Cognome *</Label>
          <Input data-testid="input-lastName" {...register("lastName")} />
          {errors.lastName && <p className="text-xs text-destructive mt-1">{errors.lastName.message}</p>}
        </div>
        <div>
          <Label>Email</Label>
          <Input data-testid="input-email" type="email" {...register("email")} />
        </div>
        <div>
          <Label>Telefono</Label>
          <Input data-testid="input-phone" {...register("phone")} />
        </div>
        <div className="col-span-2">
          <Label>N. iscrizione albo</Label>
          <Input data-testid="input-licenseNumber" {...register("licenseNumber")} />
        </div>
        <div className="col-span-2">
          <Label>Note</Label>
          <Textarea data-testid="input-notes" rows={2} {...register("notes")} />
        </div>
        <div className="col-span-2 flex items-center gap-2">
          <Controller name="active" control={control} render={({ field }) => (
            <Switch checked={field.value ?? true} onCheckedChange={field.onChange} data-testid="switch-active" />
          )} />
          <Label>Attivo</Label>
        </div>
      </div>
    </form>
  );
}

export default function Doctors() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editItem, setEditItem] = useState<Doctor | null>(null);
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: doctors, isLoading } = useListDoctors();
  const { data: companies } = useListCompanies();
  const createMut = useCreateDoctor();

  // Aziende seguite, raggruppate per medico (una azienda ha 1 medico, un medico ha N aziende)
  const companiesByDoctor = useMemo(() => {
    const m = new Map<number, Company[]>();
    for (const c of companies ?? []) {
      if (c.doctorId == null) continue;
      const list = m.get(c.doctorId);
      if (list) list.push(c);
      else m.set(c.doctorId, [c]);
    }
    return m;
  }, [companies]);
  const updateMut = useUpdateDoctor();
  const deleteMut = useDeleteDoctor();

  function invalidate() { qc.invalidateQueries({ queryKey: getListDoctorsQueryKey() }); }

  function handleSubmit(data: FormData) {
    const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== "" && v !== undefined));
    if (editItem) {
      updateMut.mutate({ id: editItem.id, data: clean as unknown as DoctorUpdate }, {
        onSuccess: () => { toast({ title: "Medico aggiornato" }); setDialogOpen(false); invalidate(); },
        onError: () => toast({ title: "Errore", variant: "destructive" }),
      });
    } else {
      createMut.mutate({ data: clean as unknown as DoctorInput }, {
        onSuccess: () => { toast({ title: "Medico creato" }); setDialogOpen(false); invalidate(); },
        onError: () => toast({ title: "Errore", variant: "destructive" }),
      });
    }
  }

  function handleDelete(id: number) {
    if (!confirm("Eliminare questo medico?")) return;
    deleteMut.mutate({ id }, {
      onSuccess: () => { toast({ title: "Eliminato" }); invalidate(); },
      onError: () => toast({ title: "Errore", variant: "destructive" }),
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Medici</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Medici competenti</p>
        </div>
        <Button data-testid="button-new-doctor" onClick={() => { setEditItem(null); setDialogOpen(true); }}>
          <Plus className="w-4 h-4 mr-1.5" />Nuovo medico
        </Button>
      </div>

      <div className="bg-card border border-card-border rounded-xl shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-muted-foreground">Caricamento…</div>
        ) : (doctors ?? []).length === 0 ? (
          <div className="p-12 text-center">
            <Stethoscope className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">Nessun medico</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Nome</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden sm:table-cell">Email</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden md:table-cell">Telefono</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden md:table-cell">Albo</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Aziende seguite</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden lg:table-cell">Stato</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(doctors ?? []).map(d => (
                  <tr key={d.id} data-testid={`row-doctor-${d.id}`} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-medium">{d.lastName} {d.firstName}</td>
                    <td className="px-4 py-3 text-muted-foreground hidden sm:table-cell">{d.email ?? "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground hidden md:table-cell">{d.phone ?? "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground hidden md:table-cell">{d.licenseNumber ?? "—"}</td>
                    <td className="px-4 py-3">
                      {(() => {
                        const cos = companiesByDoctor.get(d.id) ?? [];
                        if (cos.length === 0) return <span className="text-xs text-muted-foreground italic">Nessuna azienda</span>;
                        return (
                          <div className="flex flex-wrap gap-1">
                            {cos.map(c => (
                              <span key={c.id} className="inline-flex items-center gap-1 text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                                <Building2 className="w-3 h-3" />{c.businessName}
                              </span>
                            ))}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3 hidden lg:table-cell">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${d.active ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400" : "bg-muted text-muted-foreground"}`}>
                        {d.active ? "Attivo" : "Inattivo"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 justify-end">
                        <Button variant="ghost" size="icon" data-testid={`button-edit-doctor-${d.id}`} onClick={() => { setEditItem(d); setDialogOpen(true); }}><Pencil className="w-3.5 h-3.5" /></Button>
                        <Button variant="ghost" size="icon" data-testid={`button-delete-doctor-${d.id}`} onClick={() => handleDelete(d.id)}><Trash2 className="w-3.5 h-3.5 text-destructive" /></Button>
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
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "Modifica medico" : "Nuovo medico"}</DialogTitle></DialogHeader>
          <DoctorForm
            defaultValues={editItem ? { ...editItem, email: editItem.email ?? undefined, phone: editItem.phone ?? undefined, licenseNumber: editItem.licenseNumber ?? undefined, notes: editItem.notes ?? undefined } : undefined}
            onSubmit={handleSubmit}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Annulla</Button>
            <Button data-testid="button-save-doctor" type="submit" form="doctor-form">Salva</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
