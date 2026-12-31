import type { Metadata } from "next";
import Link from "next/link";
import { AlbumCard } from "@/components/site/AlbumCard";
import { EventCard } from "@/components/site/EventCard";
import { JsonLd } from "@/components/site/JsonLd";
import { NewsCard } from "@/components/site/NewsCard";
import { SubscribeForm } from "@/components/site/NewsletterForms";
import { NewsletterPolicy } from "@/components/site/NewsletterPolicy";
import { ArrowRightIcon, InstagramIcon } from "@/components/ui/Icons";
import { BrandPlaceholder, Picture } from "@/components/ui/Picture";
import { markdownToPlainText, truncate } from "@/lib/text";
import { absoluteUrl } from "@/server/security";
import { listPublishedAlbums } from "@/server/services/albums";
import { listHomeEvents } from "@/server/services/events";
import { listLatestNews } from "@/server/services/news";
import { countOpenPolls } from "@/server/services/polls";
import { getSiteSettings } from "@/server/services/settings";
import { getPublishedStory } from "@/server/services/story";
import { pageMetadata, socialImage } from "@/server/seo";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  return pageMetadata({
    description: settings.heroText,
    path: "/",
    image: socialImage(settings.heroMedia),
  });
}

export default async function HomePage() {
  const [settings, events, albums, story, news, openPolls] = await Promise.all([
    getSiteSettings(),
    listHomeEvents(),
    listPublishedAlbums({ limit: 3 }),
    getPublishedStory(),
    listLatestNews(3),
    countOpenPolls(),
  ]);
  const storyIntro = story.sections[0] ?? null;
  const sameAs = [settings.instagramUrl, settings.facebookUrl, settings.youtubeUrl].filter((u): u is string => Boolean(u));

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: settings.displayName,
          url: absoluteUrl("/"),
          logo: absoluteUrl("/brand/logo-agape.png"),
          ...(sameAs.length ? { sameAs } : {}),
          ...(settings.contactEmail ? { email: settings.contactEmail } : {}),
        }}
      />

      <section className="hero" aria-labelledby="titolo-home">
        <div className="hero-copy">
          <h1 id="titolo-home">{settings.heroTitle}</h1>
          <p>{settings.heroText}</p>
          <div className="hero-actions">
            <Link className="btn" href="/eventi">
              Scopri gli eventi
            </Link>
            <Link className="btn secondary" href="/storia">
              La nostra storia
            </Link>
          </div>
        </div>
        {settings.heroMedia ? (
          <div className="hero-visual">
            <Picture media={settings.heroMedia} priority sizes="(max-width: 740px) 100vw, 53vw" />
          </div>
        ) : (
          <div className="hero-visual placeholder">
            {/* eslint-disable-next-line @next/next/no-img-element -- logo originale come segnaposto, decorativo */}
            <img src="/brand/logo-agape.webp" width={694} height={410} alt="" fetchPriority="high" />
          </div>
        )}
      </section>

      <section className="section" aria-labelledby="titolo-eventi">
        <div className="container">
          <div className="section-head">
            <div>
              <h2 id="titolo-eventi">Prossimi eventi</h2>
              <p>Le occasioni per incontrarci e vivere il nostro territorio.</p>
            </div>
            <Link className="link-arrow" href="/eventi">
              Tutti gli eventi <ArrowRightIcon width={18} height={18} />
            </Link>
          </div>
          {events.length ? (
            <ul className="grid">
              {events.map((event) => (
                <li key={event.id}>
                  <EventCard event={event} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              <h3>Nessun evento in programma</h3>
              <p>I prossimi appuntamenti verranno pubblicati qui non appena saranno confermati.</p>
              {settings.instagramUrl ? (
                <p>
                  <a className="link-arrow" href={settings.instagramUrl} rel="noopener noreferrer">
                    <InstagramIcon width={20} height={20} /> Seguici su Instagram per restare aggiornato
                  </a>
                </p>
              ) : null}
            </div>
          )}
        </div>
      </section>

      {news.length ? (
        <section className="section" aria-labelledby="titolo-notizie">
          <div className="container">
            <div className="section-head">
              <div>
                <h2 id="titolo-notizie">Notizie e comunicati</h2>
                <p>Le ultime novità e gli avvisi dell&apos;associazione.</p>
              </div>
              <Link className="link-arrow" href="/notizie">
                Tutte le notizie <ArrowRightIcon width={18} height={18} />
              </Link>
            </div>
            <ul className="grid">
              {news.map((item) => (
                <li key={item.id}>
                  <NewsCard news={item} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {storyIntro ? (
        <section className="section sky" aria-labelledby="titolo-storia">
          <div className="container feature">
            <div>
              <h2 id="titolo-storia">{storyIntro.title}</h2>
              <p>{truncate(markdownToPlainText(storyIntro.body), 320)}</p>
              <Link className="btn secondary" href="/storia">
                Leggi la nostra storia
              </Link>
            </div>
            {storyIntro.media ? (
              <div className="feature-media">
                <Picture media={storyIntro.media} sizes="(max-width: 740px) 100vw, 50vw" />
              </div>
            ) : (
              <BrandPlaceholder className="feature-media placeholder" />
            )}
          </div>
        </section>
      ) : null}

      {albums.length ? (
        <section className="section" aria-labelledby="titolo-archivio">
          <div className="container">
            <div className="section-head">
              <div>
                <h2 id="titolo-archivio">Ricordi da condividere</h2>
                <p>I momenti che raccontano la comunità.</p>
              </div>
              <Link className="link-arrow" href="/archivio">
                Vai all&apos;archivio <ArrowRightIcon width={18} height={18} />
              </Link>
            </div>
            <ul className="grid">
              {albums.map((album) => (
                <li key={album.id}>
                  <AlbumCard album={album} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <section className="section" aria-labelledby="titolo-partecipa">
        <div className="container">
          <div className="participate-band">
            <div>
              <h2 id="titolo-partecipa">Partecipa</h2>
              <p>
                {openPolls > 0
                  ? openPolls === 1
                    ? "C'è un sondaggio aperto: aiutaci a scegliere le prossime attività."
                    : `Ci sono ${openPolls} sondaggi aperti: aiutaci a scegliere le prossime attività.`
                  : "Hai un'idea per Poggiomarino? Proponila all'associazione."}
              </p>
            </div>
            <div className="hero-actions">
              <Link className="btn" href="/partecipa">
                {openPolls > 1 ? "Vota i sondaggi" : openPolls === 1 ? "Vota il sondaggio" : "Proponi un'iniziativa"}
              </Link>
              {openPolls > 0 ? (
                <Link className="btn secondary" href="/partecipa#titolo-proposte">
                  Proponi un&apos;iniziativa
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="titolo-newsletter">
        <div className="container">
          <div className="newsletter-box">
            <div>
              <h2 id="titolo-newsletter">Resta in contatto</h2>
              <p>Ricevi notizie sugli eventi e sulle iniziative di Agape.</p>
            </div>
            {settings.newsletterOpen ? (
              <SubscribeForm
                source="home"
                idPrefix="home-nl"
                policy={<NewsletterPolicy privacyPolicy={settings.privacyPolicy} cookiePolicy={settings.cookiePolicy} />}
              />
            ) : (
              <p className="notice">
                Le iscrizioni alla newsletter apriranno a breve.
                {settings.instagramUrl ? " Nel frattempo puoi seguirci su Instagram." : ""}
              </p>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
