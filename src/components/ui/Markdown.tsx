import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Testi redazionali in Markdown. L'HTML grezzo viene scartato (skipHtml) e sono
 * ammessi solo gli elementi di testo: niente immagini (passano dalla libreria media,
 * con alt e diritti verificati), niente iframe o script. I titoli partono da h2,
 * perché l'h1 è il titolo della pagina.
 */
const ALLOWED = ["p", "br", "strong", "em", "a", "ul", "ol", "li", "h1", "h2", "h3", "h4", "blockquote", "hr", "del", "code"];

const components: Components = {
  h1: ({ id, className, children }) => (
    <h2 id={id} className={className}>
      {children}
    </h2>
  ),
  a: ({ href, title, children }) => {
    const external = typeof href === "string" && /^https?:\/\//i.test(href);
    return (
      <a href={href} title={title} {...(external ? { rel: "noopener noreferrer" } : {})}>
        {children}
      </a>
    );
  },
};

export function Markdown({ children, className = "prose" }: { children: string; className?: string }) {
  if (!children.trim()) return null;
  return (
    <div className={className}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml allowedElements={ALLOWED} unwrapDisallowed components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
