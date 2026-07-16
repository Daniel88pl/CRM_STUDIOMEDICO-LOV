import { useState } from "react";
import { useListProtocols, useCreateProtocol, useUpdateProtocol, useDeleteProtocol, getListProtocolsQueryKey } from "@/lib/api";
import type { Protocol, ProtocolInput, ProtocolUpdate } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, ClipboardList } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Controller } from "react-hook-form";
import { getVisitTypeLabel } from "@/lib/deadlineColors";

const schema = z.object({
  name: z.string().min(1, "Nome obbligatorio"),
  description: z.string().optional(),
  visitType: z.enum(["preventiva", "periodica", "straordinaria", "rientro"]),
  intervalMonths: z.coerce.number().int().min(1, "Minimo 1 mese"),
  notes: z.string().optional(),
  active: z.boolean().optional(),
});
type FormData = z.infer<typeof schema>;

function ProtocolForm({ defaultValues, onSubmit }: { defaultValues?: Partial<FormData>; onSubmit: (d: FormData) => void }) {
  const { register, handleSubmit, control, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { visitType: "periodica", intervalMonths: 12, active: true, ...defaultValues },
  });

  return (
    <form id="protocol-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <Label>Nome protocollo *</Label>
        <Input data-testid="input-name" {...register("name")} />
        {errors.name && <p className="text-xs text-destructive mt-1">{errors.name.message}</p>}
      </div>
      <div>
        <Label>Descrizione</Label>
        <Textarea data-testid="input-description" rows={2} {...register("description")} />
      </div>
      <div className="grid grid-cols-2 gap-4">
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
          <Label>Intervallo (mesi) *</Label>
          <Input data-testid="input-intervalMonths" type="number" min={1} {...register("intervalMonths")} />
          {errors.intervalMonths && <p className="text-xs text-destructive mt-1">{errors.intervalMonths.message}</p>}
        </div>
      </div>
      <div>
        <Label>Note</Label>
        <Textarea data-testid="input-notes" rows={2} {...register("notes")} />
      </div>
      <div className="flex items-center gap-2">
        <Controller name="active" control={control} render={({ field }) => (
          <Switch checked={field.value ?? true} onCheckedChange={field.onChange} data-testid="switch-active" />
        )} />
        <Label>Attivo</Label>
      </div>
    </form>
  );
}

export default function Protocols() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editItem, setEditItem] = useState<Protocol | null>(null);
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: protocols, isLoading } = useListProtocols();
  const createMut = useCreateProtocol();
  const updateMut = useUpdateProtocol();
  const deleteMut = useDeleteProtocol();

  function invalidate() { qc.invalidateQueries({ queryKey: getListProtocolsQueryKey() }); }

  function handleSubmit(data: FormData) {
    const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== "" && v !== undefined));
    if (editItem) {
      updateMut.mutate({ id: editItem.id, data: clean as unknown as ProtocolUpdate }, {
        onSuccess: () => { toast({ title: "Protocollo aggiornato" }); setDialogOpen(false); invalidate(); },
        onError: () => toast({ title: "Errore", variant: "destructive" }),
      });
    } else {
      createMut.mutate({ data: clean as unknown as ProtocolInput }, {
        onSuccess: () => { toast({ title: "Protocollo creato" }); setDialogOpen(false); invalidate(); },
        onError: () => toast({ title: "Errore", variant: "destructive" }),
      });
    }
  }

  function handleDelete(id: number) {
    if (!confirm("Eliminare questo protocollo?")) return;
    deleteMut.mutate({ id }, {
      onSuccess: () => { toast({ title: "Eliminato" }); invalidate(); },
      onError: () => toast({ title: "Errore", variant: "destructive" }),
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Accertamenti Medici</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Accertamenti medici per la sorveglianza sanitaria</p>
        </div>
        <Button data-testid="button-new-protocol" onClick={() => { setEditItem(null); setDialogOpen(true); }}>
          <Plus className="w-4 h-4 mr-1.5" />Nuovo accertamento
        </Button>
      </div>
      <div className="bg-card border border-card-border rounded-xl shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-muted-foreground">Caricamento…</div>
        ) : (protocols ?? []).length === 0 ? (
          <div className="p-12 text-center">
            <ClipboardList className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">Nessun accertamento</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Nome</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden sm:table-cell">Tipo visita</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Intervallo</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden md:table-cell">Stato</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(protocols ?? []).map(p => (
                  <tr key={p.id} data-testid={`row-protocol-${p.id}`} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-medium">{p.name}</td>
                    <td className="px-4 py-3 text-muted-foreground hidden sm:table-cell">{getVisitTypeLabel(p.visitType)}</td>
                    <td className="px-4 py-3 text-muted-foreground">{p.intervalMonths} mesi</td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${p.active ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400" : "bg-muted text-muted-foreground"}`}>
                        {p.active ? "Attivo" : "Inattivo"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1 justify-end">
                        <Button variant="ghost" size="icon" data-testid={`button-edit-protocol-${p.id}`} onClick={() => { setEditItem(p); setDialogOpen(true); }}><Pencil className="w-3.5 h-3.5" /></Button>
                        <Button variant="ghost" size="icon" data-testid={`button-delete-protocol-${p.id}`} onClick={() => handleDelete(p.id)}><Trash2 className="w-3.5 h-3.5 text-destructive" /></Button>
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
          <DialogHeader><DialogTitle>{editItem ? "Modifica accertamento" : "Nuovo accertamento"}</DialogTitle></DialogHeader>
          <ProtocolForm
            defaultValues={editItem ? { ...editItem, description: editItem.description ?? undefined, notes: editItem.notes ?? undefined } : undefined}
            onSubmit={handleSubmit}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Annulla</Button>
            <Button data-testid="button-save-protocol" type="submit" form="protocol-form">Salva</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
