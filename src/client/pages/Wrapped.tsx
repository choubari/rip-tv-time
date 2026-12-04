import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { TMDB_IMG } from "../../../shared/types";
import type { Wrapped, WrappedTitle } from "../../../shared/wrapped";
import { api } from "../lib/api";
import { toast } from "../lib/toast";
import { Loading } from "../components/Loading";
import { SwipeDeck } from "../components/SwipeDeck";

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const WEEKDAYS =
  "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");

const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
const plural = (n: number, word: string) =>
  `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const hours = (mins: number) => Math.round(mins / 60);
const duration = (mins: number) =>
  mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`;

export function WrappedPage() {
  const nav = useNavigate();
  const year = Number(useParams().year) || new Date().getFullYear();
  const [data, setData] = useState<Wrapped | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setData(null);
    setFailed(false);
    api
      .wrapped(year)
      .then(setData)
      .catch(() => setFailed(true));
  }, [year]);

  if (failed)
    return <p className="wrapped-empty">Couldn't load your {year} wrapped.</p>;
  if (!data) return <Loading />;

  return (
    <div className="wrapped">
      <div className="wrapped-bar">
        <Link to="/profile" className="chip">
          ‹ Profile
        </Link>
        <div className="wrapped-years">
          {data.years.map((y) => (
            <button
              key={y}
              className={`chip ${y === year ? "on" : ""}`}
              onClick={() => nav(`/wrapped/${y}`, { replace: true })}
            >
              {y}
            </button>
          ))}
        </div>
      </div>
      {data.episodes + data.movies === 0 ? (
        <p className="wrapped-empty">Nothing watched in {year} yet.</p>
      ) : (
        <Cards key={year} d={data} />
      )}
    </div>
  );
}

function Cards({ d }: { d: Wrapped }) {
  const peakMonth = d.months.indexOf(Math.max(...d.months));
  const maxMonth = Math.max(...d.months, 1);
  const favDay = d.weekdays.indexOf(Math.max(...d.weekdays));
  const top = d.topShows[0];
  const summary = [
    `My ${d.year} wrapped:`,
    `${plural(d.episodes, "episode")}, ${plural(d.movies, "movie")}, ${plural(hours(d.minutes), "hour")}.`,
    top ? `Top show: ${top.name}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  async function share() {
    try {
      if (navigator.share) await navigator.share({ text: summary });
      else {
        await navigator.clipboard.writeText(summary);
        toast("Copied to clipboard");
      }
    } catch {
      /* share sheet dismissed */
    }
  }

  return (
    <SwipeDeck>
      <Card tone="a" kicker={`Your ${d.year}`}>
        <div className="wrapped-big">{hours(d.minutes).toLocaleString()}</div>
        <h2>{hours(d.minutes) === 1 ? "hour" : "hours"} on screen</h2>
        <p>
          {plural(d.episodes, "episode")} · {plural(d.movies, "movie")}
        </p>
      </Card>

      {top && (
        <Card tone="b" kicker="Your top show">
          <Poster t={top} large />
          <h2>{top.name}</h2>
          <p>
            {plural(top.count, "episode")} ·{" "}
            {plural(hours(top.minutes), "hour")}
          </p>
        </Card>
      )}

      {d.topShows.length > 1 && (
        <Card tone="c" kicker="Top shows">
          <ol className="wrapped-list">
            {d.topShows.map((t) => (
              <li key={t.ref}>
                <Poster t={t} />
                <span>{t.name}</span>
                <small>{t.count} ep</small>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <Card tone="d" kicker="By the numbers">
        <dl className="wrapped-numbers">
          {[
            ["Shows watched", d.shows.length],
            ["New this year", d.newShows.length],
            ["Episodes", d.episodes],
            ["Movies", d.movies],
            ["Hours of TV", hours(d.tvMinutes)],
            ["Hours of movies", hours(d.movieMinutes)],
            ["Days watched", d.activeDays],
            ["Minutes per watch day", Math.round(d.minutes / d.activeDays)],
          ].map(([label, n]) => (
            <div key={label}>
              <dd>{n.toLocaleString()}</dd>
              <dt>{label}</dt>
            </div>
          ))}
        </dl>
      </Card>

      {d.shows.length > 0 && (
        <Card tone="c" kicker="Every show you watched">
          <TitleList
            items={d.shows}
            detail={(t) =>
              `${plural(t.count, "episode")} · ${duration(t.minutes)}`
            }
          />
        </Card>
      )}

      {d.movieList.length > 0 && (
        <Card tone="d" kicker="Every movie you watched">
          <TitleList items={d.movieList} detail={(t) => duration(t.minutes)} />
        </Card>
      )}

      <Card tone="a" kicker="Through the week">
        <h2>{WEEKDAYS[favDay]}s were your day</h2>
        <ul className="wrapped-genres">
          {WEEKDAYS.map((name, i) => (
            <li key={name}>
              <span>{name}</span>
              <small>{d.weekdays[i]}</small>
              <i
                style={{
                  width: `${(d.weekdays[i] / d.weekdays[favDay]) * 100}%`,
                }}
              />
            </li>
          ))}
        </ul>
      </Card>

      {d.topGenres.length > 0 && (
        <Card tone="a" kicker="Your taste">
          <h2>Mostly {d.topGenres[0].name}</h2>
          <ul className="wrapped-genres">
            {d.topGenres.map((g) => (
              <li key={g.name}>
                <span>{g.name}</span>
                <small>{Math.round(g.share * 100)}%</small>
                <i style={{ width: `${g.share * 100}%` }} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card tone="b" kicker="Month by month">
        <h2>{MONTHS[peakMonth]} was your biggest</h2>
        <div className="wrapped-months">
          {d.months.map((m, i) => (
            <div key={MONTHS[i]} title={`${MONTHS[i]}: ${hours(m)}h`}>
              <i style={{ height: `${(m / maxMonth) * 100}%` }} />
              <small>{MONTHS[i][0]}</small>
            </div>
          ))}
        </div>
      </Card>

      {d.biggestDay && (
        <Card tone="c" kicker="Biggest day">
          <div className="wrapped-big">{d.biggestDay.count}</div>
          <h2>watched on {day(d.biggestDay.date)}</h2>
          <p>{plural(hours(d.biggestDay.minutes), "hour")} in one day</p>
        </Card>
      )}

      <Card tone="d" kicker="Your habits">
        <div className="wrapped-big">{d.longestStreak}</div>
        <h2>day longest streak</h2>
        <p>
          You watched on {plural(d.activeDays, "day")}, most often on a{" "}
          {WEEKDAYS[favDay]}.
        </p>
        {d.first && d.last && (
          <p>
            First: {d.first.name} ({day(d.first.date)})<br />
            Latest: {d.last.name} ({day(d.last.date)})
          </p>
        )}
        <button className="btn" onClick={share}>
          Share my year
        </button>
      </Card>
    </SwipeDeck>
  );
}

function TitleList({
  items,
  detail,
}: {
  items: WrappedTitle[];
  detail: (t: WrappedTitle) => string;
}) {
  return (
    <ul className="wrapped-list">
      {items.map((t) => (
        <li key={t.ref}>
          <Poster t={t} />
          <span>{t.name}</span>
          <small>{detail(t)}</small>
        </li>
      ))}
    </ul>
  );
}

function Card({
  tone,
  kicker,
  children,
}: {
  tone: "a" | "b" | "c" | "d";
  kicker: string;
  children: ReactNode;
}) {
  return (
    <section className={`wrapped-card tone-${tone}`}>
      <span className="wrapped-kicker">{kicker}</span>
      {children}
    </section>
  );
}

function Poster({ t, large }: { t: WrappedTitle; large?: boolean }) {
  return (
    <Link
      to={`/${t.kind}/${t.ref}`}
      className={`wrapped-poster ${large ? "large" : ""}`}
    >
      {t.poster_path ? (
        <img src={TMDB_IMG(t.poster_path, "w342")} alt={t.name} />
      ) : (
        <span>{t.name}</span>
      )}
    </Link>
  );
}
