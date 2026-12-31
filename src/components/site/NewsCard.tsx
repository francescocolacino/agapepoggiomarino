import Link from "next/link";
import { CalendarIcon } from "@/components/ui/Icons";
import { BrandPlaceholder, Picture } from "@/components/ui/Picture";
import { formatDateKey, romeDateKey } from "@/lib/dates";
import { NEWS_KIND_LABELS } from "@/lib/validation";
import type { NewsView } from "@/server/services/news";

/** Data di pubblicazione leggibile («6 gennaio 2027») e in formato macchina per <time>. */
export function newsDate(news: Pick<NewsView, "publishedAt">): { label: string; iso: string } | null {
  if (!news.publishedAt) return null;
  const key = romeDateKey(news.publishedAt);
  return { label: formatDateKey(key, false), iso: key };
}

/** Card notizia: come le card evento, un solo link (sul titolo) esteso a tutta la card. */
export function NewsCard({ news, headingLevel = 3 }: { news: NewsView; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const date = newsDate(news);
  return (
    <article className="card news-card">
      <div className="card-media">
        {news.cover ? (
          <Picture media={news.cover} decorative sizes="(max-width: 740px) 100vw, (max-width: 1180px) 33vw, 380px" />
        ) : (
          <BrandPlaceholder />
        )}
      </div>
      <div className="card-body">
        <div className="badges">
          <span className={`label${news.kind === "COMUNICATO" ? " label-notice" : ""}`}>{NEWS_KIND_LABELS[news.kind]}</span>
        </div>
        <Heading>
          <Link href={`/notizie/${news.slug}`}>{news.title}</Link>
        </Heading>
        {date ? (
          <p className="meta">
            <span>
              <CalendarIcon /> <time dateTime={date.iso}>{date.label}</time>
            </span>
          </p>
        ) : null}
        <p>{news.summary}</p>
      </div>
    </article>
  );
}
