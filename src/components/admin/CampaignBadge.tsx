const LABELS = { DRAFT: "Bozza", SENDING: "In invio", SENT: "Inviata" } as const;
const CLASSES = { DRAFT: "bozza", SENDING: "rinviato", SENT: "pubblicato" } as const;

export function CampaignBadge({ status }: { status: keyof typeof LABELS }) {
  return <span className={`status-badge ${CLASSES[status]}`}>{LABELS[status]}</span>;
}
