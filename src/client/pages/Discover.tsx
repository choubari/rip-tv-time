import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { SearchResult } from "../../worker/tmdb";
import { TMDB_IMG, effectiveStatus, type Status } from "../../../shared/types";
import { StatusBar } from "../components/Poster";
import { api } from "../lib/api";
import { toast } from "../lib/toast";

export function Discover() {
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  type Row = SearchResult & {
    tracked_ref: number | null;
    status: string | null;
    watched: number;
    total_episodes: number | null;
    because?: string;
  };
  const [results, setResults] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState<number | null>(null);
  const nav = useNavigate();
  const [ideas, setIdeas] = useState<Row[]>([]);
  // With nothing searched yet, show suggestions instead of an empty page.
  const searched = !!sp.get("q") && !!q.trim();
  const shown = searched ? results : ideas;

  useEffect(() => {
    api
      .suggestions()
      .then((list) =>
        setIdeas(
          list.map((r) => ({
            ...r,
            tracked_ref: null,
            status: null,
            watched: 0,
            total_episodes: null,
          })),
        ),
      )
      .catch(() => {});
  }, []);

  async function search(query: string) {
    const term = query.trim();
    if (!term) return;
    setBusy(true);
    try {
      setResults(await api.search(term));
    } finally {
      setBusy(false);
    }
  }

  // Restore the last search from the URL (so ?q=… survives reloads / back nav).
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const initial = sp.get("q");
    if (initial) search(initial);
  }, []);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setSp((prev) => {
      const n = new URLSearchParams(prev);
      n.set("q", q.trim());
      return n;
    });
    search(q);
  }

  // Tapping a result opens its show/movie page (creating the title record if
  // needed). You then track it / mark episodes from there — just like TV Time.
  async function open(r: SearchResult & { tracked_ref?: number | null }) {
    if (r.tracked_ref) {
      nav(`/${r.kind}/${r.tracked_ref}`);
      return;
    } // already tracked → go to it
    setOpening(r.tmdb_id);
    try {
      const { ref } = await api.ensure(r.kind, r.tmdb_id);
      if (ref > 0) nav(`/${r.kind}/${ref}`);
      else toast("Couldn't open this title — try again in a moment.");
    } finally {
      setOpening(null);
    }
  }

  return (
    <>
      <div className="topbar">
        <h1>Explore</h1>
      </div>
      <form onSubmit={run} style={{ padding: 16, display: "flex", gap: 8 }}>
        <input
          className="input"
          placeholder="Search shows & movies…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            // Clearing the box brings the suggestions back.
            if (!e.target.value) {
              setResults([]);
              setSp({}, { replace: true });
            }
          }}
          autoFocus
        />
        <button className="btn" disabled={busy}>
          {busy ? "…" : "Go"}
        </button>
      </form>

      {!searched && ideas.length > 0 && (
        <div className="section-head static">
          <h2>Suggested for you</h2>
        </div>
      )}

      <div className="grid">
        {shown.map((r) => (
          <button
            className="poster"
            key={`${r.kind}-${r.tmdb_id}`}
            onClick={() => open(r)}
            style={{
              background: "none",
              border: "none",
              padding: 0,
              textAlign: "left",
            }}
          >
            <div className="art">
              {r.poster_path ? (
                <img
                  src={TMDB_IMG(r.poster_path)}
                  alt={r.name}
                  loading="lazy"
                />
              ) : (
                <div className="placeholder">{r.name}</div>
              )}
              {r.tracked_ref && (
                <span
                  className="badge"
                  style={{ background: "var(--primary)" }}
                >
                  Tracked
                </span>
              )}
              {r.tracked_ref && r.status && (
                <StatusBar
                  status={effectiveStatus({
                    kind: r.kind,
                    status: r.status as Status,
                    episodes_watched: r.watched,
                    total_episodes: r.total_episodes,
                  })}
                  watched={r.watched}
                  total={r.total_episodes}
                />
              )}
              {opening === r.tmdb_id && (
                <div
                  className="placeholder"
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: "rgba(0,0,0,.5)",
                  }}
                >
                  <div className="spinner" />
                </div>
              )}
            </div>
            <div className="title">{r.name}</div>
            <div className="sub">
              {r.because
                ? `Like ${r.because}`
                : [
                    r.kind === "movie" ? "Movie" : "TV",
                    r.release_date?.slice(0, 4),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
            </div>
          </button>
        ))}
      </div>
      {!busy && shown.length === 0 && (
        <div className="empty">
          {searched ? "No results." : "Search to track a new show or movie."}
        </div>
      )}
    </>
  );
}
