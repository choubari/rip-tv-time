import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type {
  LibraryItem,
  ListSummary,
  Stats,
  UserProfile,
} from "../../../shared/types";
import { TMDB_IMG } from "../../../shared/types";
import type { Wrapped } from "../../../shared/wrapped";
import { api } from "../lib/api";
import { stopNotifications } from "../components/NotifyToggle";
import { localDate } from "../lib/date";
import type { Memory } from "../../../shared/memories";
import { RelinkHint, RelinkControls } from "../components/RelinkForm";
import { PosterRow } from "../components/Poster";
import { StarIcon } from "../components/icons";

function hours(mins: number) {
  const h = Math.round(mins / 60);
  if (h < 48) return `${h}h`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}

export function Profile({
  user,
  onChange,
}: {
  user: UserProfile;
  onChange: () => void;
}) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [lib, setLib] = useState<LibraryItem[]>([]);
  const [lists, setLists] = useState<ListSummary[]>([]);
  const [unmatched, setUnmatched] = useState<
    { ref: number; name: string; kind: string }[]
  >([]);
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [broken, setBroken] = useState<string[]>([]);

  useEffect(() => {
    api
      .stats()
      .then(setStats)
      .catch(() => {});
    api
      .library()
      .then(setLib)
      .catch(() => {});
    api
      .lists()
      .then(setLists)
      .catch(() => {});
    api
      .unmatched()
      .then(setUnmatched)
      .catch(() => {});
  }, []);

  async function logout() {
    await stopNotifications().catch(() => {});
    await api.logout();
    onChange();
    nav("/");
  }

  // Keep the server's order (COALESCE(last_watched, added) DESC) — same as /all.
  const shows = lib.filter((i) => i.kind === "show");
  const movies = lib.filter((i) => i.kind === "movie");
  const favShows = shows.filter((i) => i.is_favorite);
  const favMovies = movies.filter((i) => i.is_favorite);

  // Artwork you can use as a cover: favorites first, then recent.
  const artwork = [...favShows, ...shows, ...movies].filter(
    (i, n, all) => i.backdrop_path && all.findIndex((x) => x.id === i.id) === n,
  );
  const fallback = artwork[0]?.backdrop_path
    ? TMDB_IMG(artwork[0].backdrop_path, "w500")
    : null;
  // Old export cover links can be dead, so skip any image that fails to load.
  const cover = [user.cover_url, fallback].find(
    (u) => u && !broken.includes(u),
  );
  const picking = sp.get("sheet") === "cover";

  async function pickCover(ref: number) {
    await api.setCover(ref);
    setBroken([]);
    onChange();
    nav(-1);
  }

  return (
    <>
      <div className="profile-cover">
        {cover && (
          <img
            src={cover}
            alt=""
            onError={() => setBroken((b) => [...b, cover])}
          />
        )}
        {!user.is_demo && artwork.length > 0 && (
          <button
            className="cover-edit"
            onClick={() => setSp({ sheet: "cover" })}
          >
            Change cover
          </button>
        )}
        <div className="profile-id">
          <div className="avatar">
            {user.avatar_url ? (
              <img src={user.avatar_url} alt="" />
            ) : (
              <span>{(user.name || user.email)[0]?.toUpperCase()}</span>
            )}
          </div>
          <div style={{ minWidth: 0 }}>
            <h1>{user.name || user.email.split("@")[0]}</h1>
            {user.bio && <p className="muted">{user.bio}</p>}
          </div>
        </div>
      </div>

      <div className="stat-strip">
        <Stat num={stats?.episodes_watched} label="Episodes" accent />
        <Stat num={stats?.shows} label="TV shows" />
        <Stat num={stats?.movies_watched} label="Movies seen" />
        <Stat
          text={stats ? hours(stats.tv_minutes) : undefined}
          label="Watching TV"
        />
        <Stat
          text={stats ? hours(stats.movie_minutes) : undefined}
          label="In movies"
        />
        <Stat num={stats?.movies} label="Movies saved" />
      </div>

      <OnThisDay />
      <WrappedBanner />

      {shows.length > 0 && (
        <Showcase title="Shows" to="/all/show" items={shows} />
      )}
      {favShows.length > 0 && (
        <Showcase
          title="Favorite shows"
          to="/favorites/show"
          items={favShows}
          heart
        />
      )}
      {movies.length > 0 && (
        <Showcase title="Movies" to="/all/movie" items={movies} />
      )}
      {favMovies.length > 0 && (
        <Showcase
          title="Favorite movies"
          to="/favorites/movie"
          items={favMovies}
          heart
        />
      )}
      {lists.length > 0 && (
        <section>
          <div className="section-head static">
            <h2>Lists</h2>
            <span className="count">{lists.length}</span>
          </div>
          <div className="row">
            {lists.map((l) => (
              <ListCard key={l.id} list={l} />
            ))}
          </div>
        </section>
      )}

      <details className="settings">
        <summary>
          Settings
          {unmatched.length > 0 && (
            <span className="count">{unmatched.length} missing posters</span>
          )}
        </summary>
        <TmdbKeySettings />

        {user.is_admin && <AdminPanel />}

        {unmatched.length > 0 && (
          <div style={{ padding: 16 }}>
            <h2 style={{ fontSize: 16 }}>
              Fix missing posters{" "}
              <span className="count">{unmatched.length}</span>
            </h2>
            <RelinkHint />
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {unmatched.map((u) => (
                <RelinkRow
                  key={u.ref}
                  item={u}
                  onDone={() =>
                    setUnmatched((cur) => cur.filter((x) => x.ref !== u.ref))
                  }
                />
              ))}
            </div>
          </div>
        )}

        <div className="settings-actions">
          <Link className="btn ghost" to="/import">
            Re-import data
          </Link>
          <button className="btn ghost" onClick={logout}>
            Log out
          </button>
        </div>
      </details>

      {picking && (
        <div className="modal-backdrop" onClick={() => nav(-1)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="section-head static">
              <h2>Choose a cover</h2>
              <button className="chip" onClick={() => nav(-1)}>
                Close
              </button>
            </div>
            <div className="cover-grid">
              {artwork.slice(0, 40).map((i) => (
                <button key={i.id} onClick={() => pickCover(i.ref)}>
                  <img
                    src={TMDB_IMG(i.backdrop_path!, "w342")}
                    alt={i.name}
                    loading="lazy"
                  />
                  <span>{i.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// What you were watching on this date in earlier years.
function OnThisDay() {
  const [items, setItems] = useState<Memory[]>([]);
  useEffect(() => {
    api
      .memories(localDate())
      .then(setItems)
      .catch(() => {});
  }, []);
  if (items.length === 0) return null;

  return (
    <section className="agenda">
      <h2>On this day</h2>
      {items.slice(0, 5).map((m) => (
        <Link
          key={`${m.ref}-${m.yearsAgo}`}
          to={`/${m.kind}/${m.ref}`}
          className="agenda-row"
        >
          {m.poster_path ? (
            <img src={TMDB_IMG(m.poster_path, "w185")} alt="" />
          ) : (
            <div className="agenda-noart" />
          )}
          <div>
            <strong>{m.name}</strong>
            <span className="muted">
              {m.yearsAgo === 1 ? "1 year ago" : `${m.yearsAgo} years ago`}
              {m.kind === "show" &&
                ` · ${m.count} episode${m.count > 1 ? "s" : ""}`}
            </span>
          </div>
        </Link>
      ))}
    </section>
  );
}

// This year's headline numbers, linking to the full wrap.
function WrappedBanner() {
  const year = new Date().getFullYear();
  const [d, setD] = useState<Wrapped | null>(null);
  useEffect(() => {
    api
      .wrapped(year)
      .then(setD)
      .catch(() => {});
  }, [year]);

  return (
    <Link to="/wrapped" className="wrapped-banner">
      <strong>Your {year} wrapped</strong>
      {d && d.episodes + d.movies > 0 && (
        <div className="wrapped-banner-stats">
          <span>
            <b>{Math.round(d.minutes / 60).toLocaleString()}</b> hours
          </span>
          <span>
            <b>{d.episodes.toLocaleString()}</b> episodes
          </span>
          <span>
            <b>{d.movies.toLocaleString()}</b> movies
          </span>
        </div>
      )}
      {d?.topShows[0] && <span>Top show: {d.topShows[0].name}</span>}
      <span>See your full year ›</span>
    </Link>
  );
}

function Showcase({
  title,
  to,
  items,
  heart,
}: {
  title: string;
  to: string;
  items: LibraryItem[];
  heart?: boolean;
}) {
  return (
    <section>
      <Link to={to} className="section-head link">
        <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {heart && (
            <span className="heart">
              <StarIcon size={18} filled />
            </span>
          )}
          {title}
        </h2>
        <span className="chev">›</span>
      </Link>
      <PosterRow items={items.slice(0, 20)} />
    </section>
  );
}

// A list rendered as a wide collage banner (like TV Time), with the name overlaid.
function ListCard({ list }: { list: ListSummary }) {
  const posters = list.items.filter((i) => i.poster_path).slice(0, 4);
  return (
    <Link className="list-card" to={`/list/${list.id}`}>
      <div className="list-collage">
        {posters.length ? (
          posters.map((i) => (
            <img key={i.id} src={TMDB_IMG(i.poster_path!, "w342")} alt="" />
          ))
        ) : (
          <div className="placeholder">{list.name}</div>
        )}
      </div>
      <div className="list-overlay" />
      <div className="list-name">
        {list.name} <span className="muted">· {list.count}</span>
      </div>
    </Link>
  );
}

// Admin-only: invite allowlist management.
function AdminPanel() {
  const [emails, setEmails] = useState<string[]>([]);
  const [email, setEmail] = useState("");
  useEffect(() => {
    api
      .allowed()
      .then(setEmails)
      .catch(() => {});
  }, []);
  async function add() {
    const e = email.trim().toLowerCase();
    if (!e) return;
    await api.allow(e);
    setEmails((c) => [...new Set([...c, e])].sort());
    setEmail("");
  }
  async function remove(e: string) {
    await api.disallow(e);
    setEmails((c) => c.filter((x) => x !== e));
  }
  return (
    <div style={{ padding: 16 }}>
      <h2 style={{ fontSize: 16 }}>
        Invited users <span className="count">{emails.length}</span>
      </h2>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        Only these emails (plus you) can sign in when invite-only mode is on.
      </p>
      <div style={{ display: "flex", gap: 8 }}>
        <input
          className="input"
          type="email"
          placeholder="friend@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button className="btn" disabled={!email.trim()} onClick={add}>
          Invite
        </button>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 2,
          marginTop: 8,
        }}
      >
        {emails.map((e) => (
          <div
            key={e}
            style={{
              display: "flex",
              justifyContent: "space-between",
              padding: "8px 0",
              borderBottom: "1px solid var(--border)",
              fontSize: 14,
            }}
          >
            <span>{e}</span>
            <button className="chip" onClick={() => remove(e)}>
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function RelinkRow({
  item,
  onDone,
}: {
  item: { ref: number; name: string; kind: string };
  onDone: () => void;
}) {
  return (
    <div
      style={{
        display: "flex",
        gap: 8,
        alignItems: "center",
        padding: "6px 0",
        borderBottom: "1px solid var(--border)",
        flexWrap: "wrap",
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <Link to={`/${item.kind}/${item.ref}`} style={{ fontSize: 14 }}>
          {item.name}
        </Link>
      </div>
      <RelinkControls refId={item.ref} onDone={onDone} />
    </div>
  );
}

function Stat({
  num,
  text,
  label,
  accent,
}: {
  num?: number;
  text?: string;
  label: string;
  accent?: boolean;
}) {
  const display = text ?? num;
  return (
    <div className="stat">
      <div className={`num ${accent ? "accent" : ""}`}>
        {display === undefined
          ? "—"
          : typeof display === "number"
            ? display.toLocaleString()
            : display}
      </div>
      <div className="label">{label}</div>
    </div>
  );
}

function TmdbKeySettings() {
  const [has, setHas] = useState<boolean | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => {
        setHas(s.has_tmdb_key);
        setCanEdit(s.can_edit);
      })
      .catch(() => setHas(false));
  }, []);

  // Fetch posters/artwork for everything still unresolved (no re-import needed).
  async function fetchArtwork() {
    setProgress(0);
    let total = 0,
      remaining = Infinity;
    while (remaining > 0) {
      const r = await api.resolve(40);
      if (total === 0) total = r.resolved + r.remaining || 1;
      remaining = r.remaining;
      setProgress(Math.round(((total - remaining) / total) * 100));
    }
    setProgress(100);
  }

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.setTmdbKey(key);
      setHas(r.valid);
      setKey("");
      if (r.valid) {
        setMsg("Key saved ✓ Fetching posters…");
        await fetchArtwork();
        setMsg("Posters fetched ✓ Your library is up to date.");
      } else {
        setMsg(
          "Saved, but TMDB rejected this key. Check you copied the v3 API key (or v4 token).",
        );
      }
    } catch {
      setMsg("Could not save key.");
    } finally {
      setBusy(false);
    }
  }

  // The TMDB key is platform-wide and managed by the admin only.
  if (!canEdit) return null;

  return (
    <div style={{ padding: 16 }}>
      <h2 style={{ fontSize: 16 }}>
        TMDB API key{" "}
        {has === true && (
          <span style={{ color: "var(--primary)" }}>· connected</span>
        )}
      </h2>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        Platform-wide key (admin). Needed for posters, artwork, episode lists
        and search. Get a free key at{" "}
        <a
          style={{ color: "var(--primary)" }}
          href="https://www.themoviedb.org/settings/api"
          target="_blank"
          rel="noreferrer"
        >
          themoviedb.org
        </a>
        .
      </p>
      <div style={{ display: "flex", gap: 8 }}>
        <input
          className="input"
          placeholder={has ? "Replace key…" : "Paste TMDB key…"}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <button className="btn" disabled={busy || !key.trim()} onClick={save}>
          {busy ? "…" : "Save"}
        </button>
      </div>
      {has && !key && (
        <button
          className="btn ghost"
          style={{ marginTop: 8 }}
          disabled={busy}
          onClick={() => {
            setBusy(true);
            // Re-attempt previously-failed matches too (matcher may have improved).
            api
              .retryResolve()
              .catch(() => {})
              .then(fetchArtwork)
              .finally(() => setBusy(false));
          }}
        >
          {busy ? "Fetching…" : "Fetch missing posters"}
        </button>
      )}
      {progress !== null && progress < 100 && (
        <div className="progress-line" style={{ marginTop: 10 }}>
          <span style={{ width: `${progress}%` }} />
        </div>
      )}
      {msg && <p style={{ fontSize: 13, marginTop: 8 }}>{msg}</p>}
    </div>
  );
}
