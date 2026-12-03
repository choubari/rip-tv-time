import { NavLink, useLocation } from "react-router-dom";
import { TvIcon, FilmIcon, SearchIcon, UserIcon } from "./icons";

const tabs = [
  { to: "/", label: "Shows", Icon: TvIcon, end: true },
  { to: "/movies", label: "Movies", Icon: FilmIcon },
  { to: "/explore", label: "Explore", Icon: SearchIcon },
  { to: "/profile", label: "Profile", Icon: UserIcon },
];

// Pages opened from Profile belong to the Profile tab.
const PROFILE_PAGES = /^\/(profile|all|favorites|list|import|wrapped)(\/|$)/;

function tabFor(path: string): string | null {
  if (PROFILE_PAGES.test(path)) return "/profile";
  if (path === "/upcoming") return "/";
  return tabs.some((t) => t.to === path) ? path : null;
}

// Title and person pages keep whichever tab you opened them from.
let lastTab: string | null = null;

export function BottomNav() {
  const { pathname } = useLocation();
  const own = tabFor(pathname);
  if (own) lastTab = own;
  const active =
    own ?? lastTab ?? (pathname.startsWith("/movie") ? "/movies" : "/");

  return (
    <nav className="bottomnav">
      {tabs.map(({ to, label, Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={() => (active === to ? "active" : "")}
          // Tapping the tab you're on scrolls back to the top.
          onClick={(e) => {
            if (pathname !== to) return;
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <Icon />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
