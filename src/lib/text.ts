/** Minuscolo, senza accenti e con spazi compressi: base per ricerca e slug. */
export function normalizeForSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Slug leggibile per URL: "Cavalcata dei Re Magi" → "cavalcata-dei-re-magi". */
export function slugify(value: string, maxLength = 80): string {
  const slug = normalizeForSearch(value)
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length <= maxLength) return slug;
  const cut = slug.slice(0, maxLength);
  // Se il taglio cade esattamente su un trattino, le parole già incluse sono intere.
  if (slug[maxLength] === "-") return cut.replace(/-+$/, "");
  return cut.replace(/-+[^-]*$/, "") || cut;
}

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isValidSlug(value: string): boolean {
  return value.length >= 2 && value.length <= 80 && SLUG_RE.test(value);
}

/** Email normalizzata per confronti e unicità. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Testo semplice ricavato dal Markdown, per anteprime e meta description. */
export function markdownToPlainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`>#~-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  const cut = value.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** Numero con etichetta al singolare o plurale: "1 foto", "3 album". */
export function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
