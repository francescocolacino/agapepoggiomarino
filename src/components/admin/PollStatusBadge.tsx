/** Stato come lo vede il pubblico: un sondaggio aperto oltre l'ultimo giorno risulta già chiuso. */
export function PollStatusBadge({ poll }: { poll: { status: "BOZZA" | "APERTO" | "CHIUSO"; open: boolean } }) {
  if (poll.status === "BOZZA") return <span className="status-badge bozza">Bozza</span>;
  if (poll.open) return <span className="status-badge pubblicato">Aperto</span>;
  return <span className="status-badge archiviato">{poll.status === "APERTO" ? "Chiuso (data passata)" : "Chiuso"}</span>;
}
