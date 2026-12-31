import type { Metadata } from "next";
import Link from "next/link";
import { EventFilters, ViewSwitch } from "@/components/site/EventFilters";
import { PageIntro } from "@/components/site/PageIntro";
import { ArrowLeftIcon, ArrowRightIcon } from "@/components/ui/Icons";
import {
  buildMonthGrid,
  currentRomeYearMonth,
  describeSchedule,
  eventDayKeys,
  formatDateKey,
  formatMonthYear,
  formatYearMonth,
  parseYearMonth,
  shiftMonth,
  todayRomeKey,
  type YearMonth,
} from "@/lib/dates";
import { STATUS_LABELS } from "@/lib/event-rules";
import { param, slugParam, type SearchParams } from "@/lib/search-params";
import { plural } from "@/lib/text";
import { absoluteUrl } from "@/server/security";
import { countUndatedListedEvents, listCategories, listEventsBetween, type EventView } from "@/server/services/events";
import { pageMetadata } from "@/server/seo";

const WEEKDAYS = [
  ["Lun", "lunedì"],
  ["Mar", "martedì"],
  ["Mer", "mercoledì"],
  ["Gio", "giovedì"],
  ["Ven", "venerdì"],
  ["Sab", "sabato"],
  ["Dom", "domenica"],
] as const;

type Props = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const requested = parseYearMonth(param(sp, "mese", 7));
  const ym = requested ?? currentRomeYearMonth();
  return pageMetadata({
    title: `Calendario – ${formatMonthYear(ym)}`,
    description: "Il calendario mensile degli eventi dell'Associazione Agape Poggiomarino.",
    path: "/calendario",
    // I mesi scorribili all'infinito non vanno indicizzati uno per uno.
    noindex: Boolean(requested || param(sp, "q") || param(sp, "categoria")),
  });
}

function monthHref(ym: YearMonth, q: string, category: string) {
  const params = new URLSearchParams({ mese: formatYearMonth(ym) });
  if (q) params.set("q", q);
  if (category) params.set("categoria", category);
  return `/calendario?${params.toString()}`;
}

function EventLink({ event }: { event: EventView }) {
  const status = event.status === "ANNULLATO" || event.status === "RINVIATO" ? event.status : null;
  const time = event.schedule.scheduleKind === "TIMED" ? event.schedule.startTime : null;
  return (
    <Link href={`/eventi/${event.slug}`} className={status ? status.toLowerCase() : undefined}>
      {status ? <span className="tag">{STATUS_LABELS[status]}</span> : null}
      {time ? `${time} · ` : ""}
      {event.title}
    </Link>
  );
}

export default async function CalendarPage({ searchParams }: Props) {
  const sp = await searchParams;
  const q = param(sp, "q");
  const category = slugParam(sp, "categoria");
  const ym = parseYearMonth(param(sp, "mese", 7)) ?? currentRomeYearMonth();
  const weeks = buildMonthGrid(ym);
  const gridFirst = weeks[0][0].key;
  const gridLast = weeks[weeks.length - 1][6].key;
  const today = todayRomeKey();

  const [events, categories, undated] = await Promise.all([
    listEventsBetween(gridFirst, gridLast, { q: q || undefined, category: category || undefined }),
    listCategories(),
    countUndatedListedEvents(),
  ]);

  const byDay = new Map<string, EventView[]>();
  for (const event of events) {
    if (!event.schedule.startDate) continue;
    for (const key of eventDayKeys(event.schedule.startDate, event.schedule.endDate, gridFirst, gridLast)) {
      byDay.set(key, [...(byDay.get(key) ?? []), event]);
    }
  }
  const monthDays = weeks.flat().filter((d) => d.inMonth && byDay.has(d.key));
  const monthEventCount = new Set(monthDays.flatMap((d) => byDay.get(d.key)!.map((e) => e.id))).size;
  const prev = shiftMonth(ym, -1);
  const next = shiftMonth(ym, 1);
  const current = currentRomeYearMonth();
  const isCurrent = current.year === ym.year && current.month === ym.month;
  const title = formatMonthYear(ym);
  const feedUrl = absoluteUrl("/calendario.ics");

  return (
    <>
      <PageIntro title="Calendario" lead="Gli appuntamenti mese per mese." />
      <section className="section" aria-labelledby="titolo-mese">
        <div className="container">
          <div className="toolbar">
            <EventFilters
              action="/calendario"
              categories={categories}
              q={q}
              category={category}
              hidden={{ mese: formatYearMonth(ym) }}
            />
            <ViewSwitch current="calendario" />
          </div>

          <div className="cal-head">
            <h2 id="titolo-mese">{title}</h2>
            <nav className="cal-nav" aria-label="Cambia mese">
              <Link href={monthHref(prev, q, category)} rel="prev">
                <ArrowLeftIcon width={18} height={18} />
                <span className="visually-hidden">Mese precedente: </span>
                <span className="month-name">{formatMonthYear(prev)}</span>
              </Link>
              {!isCurrent ? <Link href={monthHref(current, q, category)}>Mese corrente</Link> : null}
              <Link href={monthHref(next, q, category)} rel="next">
                <span className="visually-hidden">Mese successivo: </span>
                <span className="month-name">{formatMonthYear(next)}</span>
                <ArrowRightIcon width={18} height={18} />
              </Link>
            </nav>
          </div>

          <p className="result-count" role="status">
            {monthEventCount
              ? `${plural(monthEventCount, "evento", "eventi")} in ${title.toLowerCase()}.`
              : `Nessun evento in ${title.toLowerCase()}.`}
          </p>

          <table className="cal-table">
            <caption className="visually-hidden">Eventi di {title}</caption>
            <thead>
              <tr>
                {WEEKDAYS.map(([short, long]) => (
                  <th key={short} scope="col">
                    <span aria-hidden="true">{short}</span>
                    <span className="visually-hidden">{long}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((week) => (
                <tr key={week[0].key}>
                  {week.map((day) => {
                    const dayEvents = byDay.get(day.key) ?? [];
                    return (
                      <td
                        key={day.key}
                        className={day.inMonth ? undefined : "outside"}
                        aria-current={day.key === today ? "date" : undefined}
                      >
                        <time className="day-number" dateTime={day.key}>
                          <span aria-hidden="true">{day.day}</span>
                          <span className="visually-hidden">
                            {formatDateKey(day.key)}
                            {day.key === today ? " (oggi)" : ""}
                          </span>
                        </time>
                        {dayEvents.length ? (
                          <ul className="cal-events">
                            {dayEvents.map((event) => (
                              <li key={event.id}>
                                <EventLink event={event} />
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          {monthDays.length ? (
            <ol className="agenda" aria-label={`Agenda di ${title}`}>
              {monthDays.map((day) => (
                <li key={day.key}>
                  <h3>
                    <time dateTime={day.key}>{formatDateKey(day.key)}</time>
                    {day.key === today ? " – oggi" : ""}
                  </h3>
                  <ul>
                    {byDay.get(day.key)!.map((event) => {
                      const { time } = describeSchedule(event.schedule);
                      const status = event.status === "ANNULLATO" || event.status === "RINVIATO" ? event.status : null;
                      return (
                        <li key={event.id}>
                          <Link href={`/eventi/${event.slug}`} className={status ? status.toLowerCase() : undefined}>
                            <strong>{event.title}</strong>
                            {status ? <span className="tag">{STATUS_LABELS[status]} · </span> : null}
                            {[time, event.location].filter(Boolean).join(" · ")}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ol>
          ) : (
            <div className="agenda empty-state">
              <p>Nessun evento in questo mese.</p>
            </div>
          )}

          {undated > 0 ? (
            <p className="cal-footnote">
              {plural(undated, "evento ha", "eventi hanno")} la data ancora da definire e non {undated === 1 ? "compare" : "compaiono"} nel
              calendario: <Link href="/eventi">vedi l&apos;elenco degli eventi</Link>.
            </p>
          ) : null}

          <aside className="notice calendar-subscribe" aria-labelledby="titolo-abbonamento">
            <h2 id="titolo-abbonamento">Gli eventi nel tuo calendario</h2>
            <p>
              Abbonati al calendario dell&apos;associazione: gli appuntamenti compaiono nell&apos;app del telefono e si aggiornano da
              soli, anche quando un evento viene annullato o rinviato.
            </p>
            <p>
              <a className="btn secondary" href={feedUrl.replace(/^https?:/, "webcal:")}>
                Abbonati al calendario
              </a>
            </p>
            <p className="cal-footnote">
              Da Google Calendar sul computer: «Altri calendari», poi «Da URL», e incolla questo indirizzo:{" "}
              <code className="feed-url">{feedUrl}</code>
            </p>
          </aside>
        </div>
      </section>
    </>
  );
}
