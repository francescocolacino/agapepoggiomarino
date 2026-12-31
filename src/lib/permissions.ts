/**
 * Matrice dei permessi (RBAC). È la sola fonte di verità: la usano i controlli
 * lato server (src/server/authz.ts) e, solo per comodità, l'interfaccia admin.
 */

export type Role = "ADMIN" | "EDITOR";

export const PERMISSIONS = {
  "content:manage": ["ADMIN", "EDITOR"], // eventi, notizie, sondaggi, archivio, storia, media, categorie
  "proposals:manage": ["ADMIN"], // proposte dei cittadini: contengono dati personali (nome, email)
  "newsletter:draft": ["ADMIN", "EDITOR"], // bozze, anteprima, invio di test al proprio indirizzo
  "newsletter:send": ["ADMIN"], // invio agli iscritti confermati
  "newsletter:subscribers": ["ADMIN"], // elenco ed esportazione iscritti
  "settings:manage": ["ADMIN"],
  "users:manage": ["ADMIN"],
  "audit:read": ["ADMIN"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Amministratore",
  EDITOR: "Redattore",
};
