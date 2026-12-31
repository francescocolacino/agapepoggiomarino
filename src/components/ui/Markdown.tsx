import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Testi redazionali in Markdown. L'HTML grezzo viene scartato (skipHtml) e sono
 * ammessi solo gli elementi di testo: niente immagini (passano dalla libreria media,
 * con alt e diritti verificati), niente iframe o script. I titoli partono da h2,
 * perché l'h1 è il titolo della pagina.
 */
const ALLOWED = ["p", "br", "strong", "em", "a", "ul", "ol", "li", "h1", "h2", "h3", "h4", "blockquote", "hr", "del", "code"];

type HeadingBase = 2 | 3 | 4;

const link: Components["a"] = ({ href, title, children }) => {
  const external = typeof href === "string" && /^https?:\/\//i.test(href);
  return (
    <a href={href} title={title} {...(external ? { rel: "noopener noreferrer" } : {})}>
      {children}
    </a>
  );
};

/** «#» e «##» diventano il livello `base`, i successivi scendono di uno (massimo h6). */
function headingComponents(base: HeadingBase): Components {
  const make = (source: number) => {
    const level = Math.min(6, Math.max(base, source + base - 2));
    const Tag = `h${level}` as "h2" | "h3" | "h4" | "h5" | "h6";
    const Heading: NonNullable<Components["h1"]> = ({ id, className, children }) => (
      <Tag id={id} className={className}>
        {children}
      </Tag>
    );
    return Heading;
  };
  return { h1: make(1), h2: make(2), h3: make(3), h4: make(4), a: link };
}

const COMPONENTS: Record<HeadingBase, Components> = {
  2: headingComponents(2),
  3: headingComponents(3),
  4: headingComponents(4),
};

/** `headingBase` serve quando il testo sta dentro una sezione che ha già il suo titolo (es. l'informativa nel modulo). */
export function Markdown({
  children,
  className = "prose",
  headingBase = 2,
}: {
  children: string;
  className?: string;
  headingBase?: HeadingBase;
}) {
  if (!children.trim()) return null;
  return (
    <div className={className}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        allowedElements={ALLOWED}
        unwrapDisallowed
        components={COMPONENTS[headingBase]}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
