import "server-only";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";

/**
 * Markdown → HTML per le email. Nessun HTML grezzo: remark-rehype lo scarta e
 * rehype-sanitize applica una allowlist (niente script, stili o immagini remote).
 * Le pagine del sito usano invece react-markdown (src/components/ui/Markdown.tsx).
 */
const schema = {
  ...defaultSchema,
  tagNames: ["p", "br", "strong", "em", "a", "ul", "ol", "li", "h2", "h3", "h4", "blockquote", "hr", "del"],
  attributes: { a: ["href"] },
  protocols: { href: ["http", "https", "mailto"] },
};

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype)
  .use(rehypeSanitize, schema)
  .use(rehypeStringify);

export async function markdownToEmailHtml(markdown: string): Promise<string> {
  return String(await processor.process(markdown));
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
