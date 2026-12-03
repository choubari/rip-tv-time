import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { TMDB_IMG, type Upcoming } from "../../../shared/types";
import { api } from "../lib/api";
import { localDate } from "../lib/date";
import { useBack } from "../lib/navigation";
import { NotifyToggle } from "../components/NotifyToggle";
import { Loading } from "../components/Loading";

function dayLabel(date: string) {
  if (date === localDate()) return "Today";
  if (date === localDate(1)) return "Tomorrow";
  return new Date(`${date}T12:00:00`).toLocaleDateString("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: date.slice(0, 4) === localDate().slice(0, 4) ? undefined : "numeric",
  });
}

export function UpcomingPage() {
  const back = useBack();
  const [items, setItems] = useState<Upcoming[] | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let stop = false;
    (async () => {
      try {
        // Schedules are refreshed a few shows at a time.
        for (let i = 0; i < 40 && !stop; i++) {
          const r = await api.upcoming(localDate());
          if (stop) return;
          setItems(r.items);
          if (!r.pending || !r.refreshed) break;
        }
      } catch {
        if (!stop) setItems((cur) => cur ?? []);
      }
      if (!stop) setChecking(false);
    })();
    return () => {
      stop = true;
    };
  }, []);

  const days = new Map<string, Upcoming[]>();
  for (const item of items ?? [])
    days.set(item.date, [...(days.get(item.date) ?? []), item]);

  return (
    <>
      <div className="topbar">
        <button className="back-btn" onClick={back} aria-label="Back">
          ‹
        </button>
        <h1>Upcoming</h1>
        <div className="spacer" />
        {checking && <span className="muted">Checking…</span>}
      </div>
      <NotifyToggle />
      {!items ? (
        <Loading />
      ) : items.length === 0 ? (
        <div className="empty">
          {checking ? "Looking for new episodes…" : "Nothing scheduled yet."}
        </div>
      ) : (
        [...days].map(([date, list]) => (
          <section key={date} className="agenda">
            <h2>{dayLabel(date)}</h2>
            {list.map((u) => (
              <Link
                key={`${u.ref}-${u.season}-${u.episode}`}
                to={`/${u.kind}/${u.ref}`}
                className="agenda-row"
              >
                {u.poster_path ? (
                  <img
                    src={TMDB_IMG(u.poster_path, "w185")}
                    alt=""
                    loading="lazy"
                  />
                ) : (
                  <div className="agenda-noart" />
                )}
                <div>
                  <strong>{u.name}</strong>
                  <span className="muted">
                    {u.kind === "movie"
                      ? "Movie release"
                      : `S${u.season} E${u.episode}${u.episode_name ? ` · ${u.episode_name}` : ""}`}
                  </span>
                </div>
              </Link>
            ))}
          </section>
        ))
      )}
    </>
  );
}
