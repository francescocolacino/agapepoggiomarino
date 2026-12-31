import { prisma } from "@/server/db";
import { invalidEnvVariables } from "@/server/env";
import { json } from "@/server/http";

/**
 * Stato del servizio, per l'hosting e per la diagnosi dopo un deploy.
 * 200 = sito operativo, 503 = sito non operativo con l'elenco dei problemi.
 * Riporta solo i nomi delle variabili da correggere, mai valori o messaggi interni.
 */
export async function GET() {
  const variables = invalidEnvVariables();
  if (variables.length > 0) {
    return unavailable(`Variabili d'ambiente mancanti o non valide: ${variables.join(", ")}.`);
  }

  let admins: number;
  try {
    // La tabella esiste solo dopo le migrazioni (npm run start le applica prima dell'avvio).
    admins = await prisma.user.count({ where: { role: "ADMIN", state: "ACTIVE" } });
  } catch (error) {
    console.error("[health] database non disponibile", error);
    const code = (error as { code?: unknown } | null)?.code;
    return unavailable(
      code === "P2021"
        ? "Database senza tabelle: le migrazioni non sono state applicate (npm run db:deploy)."
        : "Database non raggiungibile: controllare DATABASE_URL.",
    );
  }

  const warnings = admins === 0 ? ["Nessun amministratore attivo: vedere ADMIN_EMAIL e ADMIN_PASSWORD in docs/OPERAZIONI.md."] : [];
  return json({ status: "ok", warnings });
}

function unavailable(problem: string) {
  return json({ status: "error", problems: [problem] }, { status: 503 });
}
