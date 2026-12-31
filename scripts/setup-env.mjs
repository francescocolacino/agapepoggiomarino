#!/usr/bin/env node
// Crea .env a partire da .env.example generando segreti casuali.
// Non sovrascrive mai un .env esistente.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const SECRET_KEYS = ["BETTER_AUTH_SECRET", "NEWSLETTER_TOKEN_SECRET", "CRON_SECRET"];

if (existsSync(".env")) {
  console.log(".env esiste già: nessuna modifica.");
  process.exit(0);
}

const lines = readFileSync(".env.example", "utf8").split(/\r?\n/);
const output = lines.map((line) => {
  const match = /^([A-Z0-9_]+)=$/.exec(line);
  if (match && SECRET_KEYS.includes(match[1])) {
    return `${match[1]}=${randomBytes(32).toString("base64url")}`;
  }
  return line;
});

writeFileSync(".env", output.join("\n"), { encoding: "utf8", mode: 0o600 });
console.log(".env creato con segreti casuali. Controlla i valori prima di avviare il sito.");
