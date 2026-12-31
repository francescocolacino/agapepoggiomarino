import type { Metadata } from "next";
import { PageIntro } from "@/components/site/PageIntro";
import { Markdown } from "@/components/ui/Markdown";
import { Picture } from "@/components/ui/Picture";
import { getPublishedStory } from "@/server/services/story";
import { pageMetadata } from "@/server/seo";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    title: "La nostra storia",
    description: "La storia e il percorso dell'Associazione Agape Poggiomarino.",
    path: "/storia",
  });
}

export default async function StoryPage() {
  const { sections, milestones } = await getPublishedStory();
  const empty = sections.length === 0 && milestones.length === 0;

  return (
    <>
      <PageIntro title="La nostra storia" lead="Persone, generazioni e idee al servizio della comunità di Poggiomarino." />
      <section className="section">
        <div className="container">
          {empty ? (
            <div className="empty-state">
              <h2>Pagina in preparazione</h2>
              <p>Stiamo raccogliendo documenti e testimonianze per raccontare qui il percorso dell&apos;associazione.</p>
            </div>
          ) : null}

          {sections.map((section) => (
            <article key={section.id} className="story-section" aria-labelledby={`sezione-${section.id}`}>
              <h2 id={`sezione-${section.id}`}>{section.title}</h2>
              <Markdown>{section.body}</Markdown>
              {section.media ? (
                <figure className="story-media">
                  <Picture media={section.media} sizes="(max-width: 740px) 100vw, 760px" />
                  {section.media.caption || section.media.rightsNote ? (
                    <figcaption className="photo-credit">
                      {[section.media.caption, section.media.rightsNote].filter(Boolean).join(" · ")}
                    </figcaption>
                  ) : null}
                </figure>
              ) : null}
            </article>
          ))}

          {milestones.length ? (
            <section className="story-section" aria-labelledby="titolo-percorso">
              <h2 id="titolo-percorso">Il nostro percorso</h2>
              <ol className="timeline">
                {milestones.map((m) => (
                  <li key={m.id}>
                    <div className="when">{m.yearLabel}</div>
                    <div className="what">
                      <h3>{m.title}</h3>
                      <Markdown>{m.body}</Markdown>
                      {m.media ? <Picture media={m.media} sizes="(max-width: 740px) 100vw, 600px" /> : null}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </div>
      </section>
    </>
  );
}
