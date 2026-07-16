import { useState } from "react";
import {
  useListJobTitles, useCreateJobTitle, useUpdateJobTitle, useDeleteJobTitle,
  useListProtocols, getListJobTitlesQueryKey,
  getJobTitleProtocols, setJobTitleProtocols,
} from "@/lib/api";
import type { JobTitle } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, Briefcase, X, ChevronDown, ChevronUp, FlaskConical } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

const schema = z.object({
  name: z.string().min(1, "Nome obbligatorio"),
  description: z.string().optional(),
  active: z.boolean().optional(),
});
type FormData = z.infer<typeof schema>;

function JobTitleForm({ defaultValues, onSubmit }: { defaultValues?: Partial<FormData>; onSubmit: (d: FormData) => void }) {
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { active: true, ...defaultValues },
  });
  return (
    <form id="jobtitle-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <Label>Nome mansione *</Label>
        <Input {...register("name")} placeholder="Es. Operaio, Magazziniere, Impiegato…" />
        {errors.name && <p className="text-xs text-destructive mt-1">{errors.name.message}</p>}
      </div>
      <div>
        <Label>Descrizione</Label>
        <Textarea rows={2} {...register("description")} />
      </div>
      <div className="flex items-center gap-2">
        <Switch checked={watch("active") ?? true} onCheckedChange={v => setValue("active", v)} />
        <Label>Attiva</Label>
      </div>
    </form>
  );
}

function ProtocolsPanel({ jobTitle, onClose }: { jobTitle: JobTitle; onClose: () => void }) {
  const { data: allProtocols } = useListProtocols();
  const [protocols, setProtocols] = useState<Array<{ id: number; name: string }>>([]);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [addId, setAddId] = useState<string>("");
  const { toast } = useToast();

  useState(() => {
    getJobTitleProtocols(jobTitle.id).then(ps => {
      setProtocols(ps.map(p => ({ id: p.id, name: p.name })));
      setLoaded(true);
    });
  });

  const available = (allProtocols ?? []).filter(p => p.active && !protocols.some(x => x.id === p.id));

  function addProtocol() {
    if (!addId) return;
    const p = (allProtocols ?? []).find(x => x.id === Number(addId));
    if (!p) return;
    setProtocols(prev => [...prev, { id: p.id, name: p.name }]);
    setAddId("");
  }

  function removeProtocol(id: number) {
    setProtocols(prev => prev.filter(p => p.id !== id));
  }

  async function save() {
    setSaving(true);
    try {
      await setJobTitleProtocols(jobTitle.id, { protocolIds: protocols.map(p => p.id) });
      toast({ title: "Accertamenti salvati" });
      onClose();
    } catch {
      toast({ title: "Errore salvataggio", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold">Accertamenti predefiniti</h3>
          <p className="text-xs text-muted-foreground">Per la mansione: <span className="font-medium">{jobTitle.name}</span></p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}><X className="w-4 h-4" /></Button>
      </div>

      {!loaded ? (
        <div className="text-sm text-muted-foreground py-4 text-center">Caricamento…</div>
      ) : (
        <>
          <div className="border rounded-lg divide-y">
            {protocols.length === 0 ? (
              <div className="p-4 text-center text-sm text-muted-foreground">Nessun accertamento predefinito</div>
            ) : (
              protocols.map(p => (
                <div key={p.id} className="flex items-center justify-between px-3 py-2">
                  <span className="text-sm flex items-center gap-2">
                    <FlaskConical className="w-3.5 h-3.5 text-primary" />
                    {p.name}
                  </span>
                  <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => removeProtocol(p.id)}>
                    <X className="w-3 h-3 text-destructive" />
                  </Button>
                </div>
              ))
            )}
          </div>

          <div className="flex gap-2">
            <Select value={addId} onValueChange={setAddId}>
              <SelectTrigger className="flex-1"><SelectValue placeholder="Aggiungi accertamento…" /></SelectTrigger>
              <SelectContent>
                {available.map(p => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={addProtocol} disabled={!addId}>
              <Plus className="w-4 h-4" />
            </Button>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Annulla</Button>
            <Button onClick={save} disabled={saving}>{saving ? "Salvataggio…" : "Salva accertamenti"}</Button>
          </div>
        </>
      )}
    </div>
  );
}

export default function JobTitles() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editItem, setEditItem] = useState<JobTitle | null>(null);
  const [protocolPanelFor, setProtocolPanelFor] = useState<JobTitle | null>(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: jobTitles, isLoading } = useListJobTitles();
  const createMut = useCreateJobTitle();
  const updateMut = useUpdateJobTitle();
  const deleteMut = useDeleteJobTitle();

  function invalidate() { qc.invalidateQueries({ queryKey: getListJobTitlesQueryKey() }); }

  function handleSubmit(data: FormData) {
    const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== "" && v !== undefined));
    if (editItem) {
      updateMut.mutate({ id: editItem.id, data: clean }, {
        onSuccess: () => { toast({ title: "Mansione aggiornata" }); setDialogOpen(false); invalidate(); },
        onError: () => toast({ title: "Errore", variant: "destructive" }),
      });
    } else {
      createMut.mutate({ data: clean as unknown as import("@/lib/api").JobTitleInput }, {
        onSuccess: () => { toast({ title: "Mansione creata" }); setDialogOpen(false); invalidate(); },
        onError: () => toast({ title: "Errore", variant: "destructive" }),
      });
    }
  }

  function handleDelete(id: number) {
    if (!confirm("Eliminare questa mansione?")) return;
    deleteMut.mutate({ id }, {
      onSuccess: () => { toast({ title: "Mansione eliminata" }); invalidate(); },
      onError: () => toast({ title: "Errore", variant: "destructive" }),
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Mansioni</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Tipologie di lavoro con accertamenti predefiniti</p>
        </div>
        <Button onClick={() => { setEditItem(null); setDialogOpen(true); }}>
          <Plus className="w-4 h-4 mr-1.5" />Nuova mansione
        </Button>
      </div>

      <div className="bg-card border border-card-border rounded-xl shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-muted-foreground">Caricamento…</div>
        ) : (jobTitles ?? []).length === 0 ? (
          <div className="p-12 text-center">
            <Briefcase className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">Nessuna mansione trovata</p>
            <Button variant="outline" className="mt-4" onClick={() => { setEditItem(null); setDialogOpen(true); }}>Aggiungi la prima mansione</Button>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {(jobTitles ?? []).map(jt => (
              <div key={jt.id}>
                <div className="flex items-center px-4 py-3 hover:bg-muted/20">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Briefcase className="w-4 h-4 text-primary flex-shrink-0" />
                      <span className="font-medium">{jt.name}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ml-1 ${jt.active ? "bg-green-100 text-green-800" : "bg-muted text-muted-foreground"}`}>
                        {jt.active ? "Attiva" : "Inattiva"}
                      </span>
                    </div>
                    {jt.description && <p className="text-xs text-muted-foreground mt-0.5 ml-6">{jt.description}</p>}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-xs gap-1.5 text-primary"
                      onClick={() => setProtocolPanelFor(protocolPanelFor?.id === jt.id ? null : jt)}
                    >
                      <FlaskConical className="w-3.5 h-3.5" />
                      Accertamenti
                      {protocolPanelFor?.id === jt.id ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => { setEditItem(jt); setDialogOpen(true); }}><Pencil className="w-3.5 h-3.5" /></Button>
                    <Button variant="ghost" size="icon" onClick={() => handleDelete(jt.id)}><Trash2 className="w-3.5 h-3.5 text-destructive" /></Button>
                  </div>
                </div>
                {protocolPanelFor?.id === jt.id && (
                  <div className="px-4 pb-4 bg-muted/30 border-t border-border">
                    <div className="pt-4">
                      <ProtocolsPanel jobTitle={jt} onClose={() => setProtocolPanelFor(null)} />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editItem ? "Modifica mansione" : "Nuova mansione"}</DialogTitle></DialogHeader>
          <JobTitleForm
            defaultValues={editItem ? { name: editItem.name, description: editItem.description ?? undefined, active: editItem.active } : undefined}
            onSubmit={handleSubmit}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Annulla</Button>
            <Button type="submit" form="jobtitle-form">Salva</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
