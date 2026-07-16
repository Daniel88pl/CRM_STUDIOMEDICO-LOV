export type DeadlineStatus = "scaduta" | "in_scadenza_30" | "in_scadenza_60" | "in_scadenza_90" | "ok" | null | undefined;

export function getDeadlineBadgeClass(status: DeadlineStatus): string {
  switch (status) {
    case "scaduta": return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400";
    case "in_scadenza_30": return "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400";
    case "in_scadenza_60": return "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400";
    case "in_scadenza_90": return "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400";
    case "ok": return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400";
    default: return "bg-muted text-muted-foreground";
  }
}

export function getDeadlineLabel(status: DeadlineStatus): string {
  switch (status) {
    case "scaduta": return "Scaduta";
    case "in_scadenza_30": return "Entro 30gg";
    case "in_scadenza_60": return "Entro 60gg";
    case "in_scadenza_90": return "Entro 90gg";
    case "ok": return "In regola";
    default: return "—";
  }
}

export function getOutcomeBadgeClass(outcome: string | null | undefined): string {
  switch (outcome) {
    case "idoneo": return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400";
    case "idoneo_con_limitazioni": return "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400";
    case "non_idoneo": return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400";
    case "sospeso": return "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400";
    default: return "bg-muted text-muted-foreground";
  }
}

export function getOutcomeLabel(outcome: string | null | undefined): string {
  switch (outcome) {
    case "idoneo": return "Idoneo";
    case "idoneo_con_limitazioni": return "Idoneo c/limitazioni";
    case "non_idoneo": return "Non idoneo";
    case "sospeso": return "Sospeso";
    default: return "—";
  }
}

export function getStatusBadgeClass(status: string | null | undefined): string {
  switch (status) {
    case "pianificata": return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400";
    case "effettuata": return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400";
    case "annullata": return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400";
    case "rimandata": return "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400";
    default: return "bg-muted text-muted-foreground";
  }
}

export function getStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case "pianificata": return "Pianificata";
    case "effettuata": return "Effettuata";
    case "annullata": return "Annullata";
    case "rimandata": return "Rimandata";
    default: return status ?? "—";
  }
}

export function getVisitTypeLabel(type: string | null | undefined): string {
  switch (type) {
    case "preventiva": return "Preventiva";
    case "periodica": return "Periodica";
    case "straordinaria": return "Straordinaria";
    case "rientro": return "Rientro";
    default: return type ?? "—";
  }
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  try {
    return new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(dateStr));
  } catch {
    return dateStr;
  }
}

export function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  try {
    return new Intl.DateTimeFormat("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(dateStr));
  } catch {
    return dateStr;
  }
}
