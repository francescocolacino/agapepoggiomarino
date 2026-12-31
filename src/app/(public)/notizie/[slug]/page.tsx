import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { JsonLd } from "@/components/site/JsonLd";
import { newsDate } from "@/components/site/NewsCard";
import { PageIntro } from "@/components/site/PageIntro";
import { ShareButton } from "@/components/site/ShareButton";
import { Markdown } from "@/components/ui/Markdown";
import { mediaUrl, Picture } from "@/components/ui/Picture";
import { NEWS_KIND_LABELS } from "@/lib/validation";
import { absoluteUrl } from "@/server/security";
import { getPublishedNewsBySlug } from "@/server/services/news";
import { getSiteSettings } from "@/server/services/settings";
import { pageMetadata, socialImage } from "@/server/seo";

type Props = { params: Promise<{ slug: string }> };

const loadNews = cache((slug: string) => getPublishedNewsBySlug(slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const news = await loadNews(slug);
  if (!news) return { title: "Notizia non trovata" };
  return pageMetadata({
    title: news.title,
    description: news.summary,
    path: `/notizie/${news.slug}`,
    type: "article",
    image: socialImage(news.cover),
  });
}

export default async function NewsDetailPage({ params }: Props) {
  const { slug } = await params;
  const [news, settings] = await Promise.all([loadNews(slug), getSiteSettings()]);
  if (!news) notFound();
  const url = absoluteUrl(`/notizie/${news.slug}`);
  const date = newsDate(news);
  const organization = { "@type": "Organization", name: settings.displayName, url: absoluteUrl("/") };
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: news.title,
    description: news.summary,
    url,
    ...(news.publishedAt ? { datePublished: news.publishedAt.toISOString() } : {}),
    dateModified: news.updatedAt.toISOString(),
    ...(news.cover ? { image: [absoluteUrl(mediaUrl(news.cover.id, "full"))] } : {}),
    author: organization,
    publisher: organization,
  };
  return (
    <>
      <JsonLd data={jsonLd} />
      <PageIntro title={news.title} lead={news.summary} crumbs={[{ href: "/notizie", label: "Notizie e comunicati" }]}>
        <p className="news-meta">
          <span className={`label${news.kind === "COMUNICATO" ? " label-notice" : ""}`}>{NEWS_KIND_LABELS[news.kind]}</span>
          {date ? (
            <span>
              Pubblicato il <time dateTime={date.iso}>{date.label}</time>
            </span>
          ) : null}
        </p>
      </PageIntro>
      <section className="section">
        <div className="container article-layout stack">
          {news.cover ? (
            <figure className="detail-media">
              <Picture media={news.cover} priority sizes="(max-width: 740px) 100vw, 760px" />
              {news.cover.caption || news.cover.rightsNote ? (
                <figcaption className="photo-credit">{[news.cover.caption, news.cover.rightsNote].filter(Boolean).join(" · ")}</figcaption>
              ) : null}
            </figure>
          ) : null}
          <Markdown>{news.body}</Markdown>
          <div className="row-actions">
            <ShareButton title={news.title} url={url} />
            <Link className="btn subtle" href="/notizie">
              Tutte le notizie
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
