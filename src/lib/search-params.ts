export type SearchParams = Record<string, string | string[] | undefined>;

/** Primo valore testuale di un parametro di ricerca, ripulito e limitato in lunghezza. */
export function param(params: SearchParams, name: string, maxLength = 100): string {
  const raw = params[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

/** Parametro numerico intero positivo (es. pagina), altrimenti undefined. */
export function intParam(params: SearchParams, name: string, max = 10_000): number | undefined {
  const n = Number(param(params, name, 10));
  return Number.isInteger(n) && n > 0 ? Math.min(n, max) : undefined;
}

/** Slug di categoria: solo caratteri ammessi, altrimenti stringa vuota. */
export function slugParam(params: SearchParams, name: string): string {
  const value = param(params, name, 80);
  return /^[a-z0-9-]+$/.test(value) ? value : "";
}
