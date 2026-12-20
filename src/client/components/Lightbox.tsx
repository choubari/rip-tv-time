import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { TMDB_IMG } from "../../../shared/types";

// Full-screen image viewer. Only use it where tapping an image should enlarge
// it (detail page artwork, person photo) — NOT on posters that link elsewhere.
export function Lightbox({
  src,
  alt,
  onClose,
}: {
  src: string;
  alt: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return createPortal(
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={alt || "Image"}
      onClick={onClose}
    >
      <button className="lightbox-close" onClick={onClose} aria-label="Close">
        ✕
      </button>
      <img src={src} alt={alt} onClick={(e) => e.stopPropagation()} />
    </div>,
    document.body,
  );
}

// An <img> that opens full screen (original resolution) when clicked.
export function ZoomableImage({
  path,
  size,
  alt,
  className,
}: {
  path: string;
  size?: "w185" | "w342" | "w500" | "original";
  alt: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <img
        className={`${className ?? ""} zoomable`}
        src={TMDB_IMG(path, size)}
        alt={alt}
        tabIndex={0}
        role="button"
        onClick={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen(true);
          }
        }}
      />
      {open && (
        <Lightbox
          src={TMDB_IMG(path, "original")}
          alt={alt}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
