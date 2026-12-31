import type { Metadata } from "next";
import Link from "next/link";
import { AlbumCard } from "@/components/site/AlbumCard";
import { EventCard } from "@/components/site/EventCard";
import { JsonLd } from "@/components/site/JsonLd";
import { SubscribeForm } from "@/components/site/NewsletterForms";
import { NewsletterPolicy } from "@/components/site/NewsletterPolicy";
import { ArrowRightIcon, InstagramIcon } from "@/components/ui/Icons";
import { BrandPlaceholder, Picture } from "@/components/ui/Picture";
import { markdownToPlainText, truncate } from "@/lib/text";
import { absoluteUrl } from "@/server/security";
import { listPublishedAlbums } from "@/server/services/albums";
import { listHomeEvents } from "@/server/services/events";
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
  const [settings, events, albums, story] = await Promise.all([
    getSiteSettings(),
    listHomeEvents(),
    listPublishedAlbums({ limit: 3 }),
    getPublishedStory(),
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
