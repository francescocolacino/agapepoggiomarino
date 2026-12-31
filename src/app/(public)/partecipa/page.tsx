import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { NewsletterPolicy } from "@/components/site/NewsletterPolicy";
import { PageIntro } from "@/components/site/PageIntro";
import { PollBlock, PollResults, ProposalForm } from "@/components/site/ParticipationForms";
import { formatDateKey } from "@/lib/dates";
import { listPublicPolls } from "@/server/services/polls";
import { getSiteSettings } from "@/server/services/settings";
import { pageMetadata } from "@/server/seo";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    title: "Partecipa",
    description: "Proponi un'iniziativa per Poggiomarino e vota i sondaggi dell'Associazione Agape sulle prossime attività.",
    path: "/partecipa",
  });
}

export default async function ParticipatePage() {
  const jar = await cookies();
  const [settings, polls] = await Promise.all([getSiteSettings(), listPublicPolls(jar.get("agape_votante")?.value ?? null)]);
  const proposalsOpen = settings.privacyPolicy.trim().length > 0;
  return (
    <>
      <PageIntro title="Partecipa" lead="Aiutaci a scegliere le prossime attività e proponi le tue idee per la comunità di Poggiomarino." />

      <section className="section" aria-labelledby="titolo-sondaggi">
        <div className="container stack">
          <div className="section-head">
            <div>
              <h2 id="titolo-sondaggi">Sondaggi della comunità</h2>
              <p>Brevi domande per capire cosa vi piacerebbe fare insieme. Si vota in forma anonima, senza registrazione.</p>
            </div>
          </div>
          {polls.open.length ? (
            <ul className="poll-list">
              {polls.open.map((poll) => (
                <li key={poll.id}>
                  <article className="poll-card" aria-labelledby={`domanda-${poll.id}`}>
                    <h3 id={`domanda-${poll.id}`}>{poll.question}</h3>
                    {poll.description ? <p>{poll.description}</p> : null}
                    {poll.closesOn ? <p className="hint">Si può votare fino al {formatDateKey(poll.closesOn, false)}.</p> : null}
                    <PollBlock
                      pollId={poll.id}
                      question={poll.question}
                      options={poll.options}
                      results={poll.results}
                      votedOptionId={poll.votedOptionId}
                    />
                  </article>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              <h3>Nessun sondaggio aperto in questo momento</h3>
              <p>Quando ne apriremo uno nuovo lo troverai qui.</p>
            </div>
          )}
        </div>
      </section>

      <section className="section alt" aria-labelledby="titolo-proposte">
        <div className="container">
          <div className="form-card stack">
            <h2 id="titolo-proposte">Proponi un&apos;iniziativa</h2>
            <p>
              Hai un&apos;idea per un evento, un&apos;attività o un aiuto concreto per il paese? Raccontacela: la proposta arriva
              solo all&apos;associazione, non viene pubblicata sul sito.
            </p>
            {proposalsOpen ? (
              <ProposalForm policy={<NewsletterPolicy privacyPolicy={settings.privacyPolicy} cookiePolicy={settings.cookiePolicy} />} />
            ) : (
              <p className="notice">
                Il modulo per le proposte sarà disponibile a breve, appena pubblicata l&apos;informativa sulla privacy.
                {settings.instagramUrl ? " Nel frattempo puoi scriverci su Instagram." : ""}
              </p>
            )}
          </div>
        </div>
      </section>

      {polls.closed.length ? (
        <section className="section" aria-labelledby="titolo-risultati">
          <div className="container stack">
            <div className="section-head">
              <h2 id="titolo-risultati">Risultati dei sondaggi conclusi</h2>
            </div>
            <ul className="poll-list">
              {polls.closed.map((poll) => (
                <li key={poll.id}>
                  <article className="poll-card" aria-labelledby={`domanda-${poll.id}`}>
                    <h3 id={`domanda-${poll.id}`}>{poll.question}</h3>
                    {poll.results ? <PollResults results={poll.results} votedOptionId={poll.votedOptionId} /> : null}
                  </article>
                </li>
              ))}
            </ul>
            <p className="hint">
              Vuoi restare aggiornato sulle decisioni? Segui le <Link href="/notizie">notizie</Link> o iscriviti alla{" "}
              <Link href="/newsletter">newsletter</Link>.
            </p>
          </div>
        </section>
      ) : null}
    </>
  );
}
