import { NavLink, useLocation } from "react-router-dom";
import { TvIcon, FilmIcon, SearchIcon, UserIcon } from "./icons";

const tabs = [
  { to: "/", label: "Shows", Icon: TvIcon, end: true },
  { to: "/movies", label: "Movies", Icon: FilmIcon },
  { to: "/explore", label: "Explore", Icon: SearchIcon },
  { to: "/profile", label: "Profile", Icon: UserIcon },
];

// Pages opened from Profile keep the Profile tab selected.
const PROFILE_PAGES = /^\/(all|favorites|list|import|wrapped)(\/|$)/;

export function BottomNav() {
  const inProfile = PROFILE_PAGES.test(useLocation().pathname);
  return (
    <nav className="bottomnav">
      {tabs.map(({ to, label, Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            isActive || (to === "/profile" && inProfile) ? "active" : ""
          }
        >
          <Icon />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
