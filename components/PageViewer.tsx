"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { renderPreviews } from "@/lib/pdf-preview";

/** Opens the viewer on `pages` (scan page indices), starting at `at`. */
export type OpenViewer = (pages: number[], at: number) => void;
export const ViewerContext = createContext<OpenViewer>(() => {});
export const useOpenViewer = () => useContext(ViewerContext);

const WIDTH_PX = 1400;

/**
 * Full-size view of scanned pages, rendered on demand from the scan in this
 * browser (thumbnails are too small to read handwriting).
 */
export function PageViewer(props: { scan: ArrayBuffer; pages: number[]; at: number; caption: (p: number) => string; onClose: () => void }) {
  const { scan, pages, caption, onClose } = props;
  const [at, setAt] = useState(props.at);
  const [rotated, setRotated] = useState(false);
  const [images, setImages] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const loading = useRef(new Set<number>());
  const page = pages[at];

  useEffect(() => {
    for (const p of [page, pages[at + 1]]) {
      if (p === undefined || loading.current.has(p)) continue;
      loading.current.add(p);
      renderPreviews(new Uint8Array(scan), [p], WIDTH_PX)
        .then(([src]) => setImages((m) => ({ ...m, [p]: src })))
        .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    }
  }, [scan, page, pages, at]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setAt((a) => Math.min(pages.length - 1, a + 1));
      if (e.key === "ArrowLeft") setAt((a) => Math.max(0, a - 1));
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose, pages.length]);

  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-label="면 크게 보기" onClick={onClose}>
      <div className="viewer-bar" onClick={(e) => e.stopPropagation()}>
        <b>{caption(page)}</b>
        <span className="note" style={{ color: "#d9d5cc" }}>{at + 1} / {pages.length}</span>
        <span className="spacer" />
        <button type="button" className="btn" onClick={() => setAt(at - 1)} disabled={at === 0}>이전</button>
        <button type="button" className="btn" onClick={() => setAt(at + 1)} disabled={at === pages.length - 1}>다음</button>
        <button type="button" className="btn" onClick={() => setRotated(!rotated)}>180° 돌리기</button>
        <button type="button" className="btn" onClick={onClose} autoFocus>닫기 (Esc)</button>
      </div>
      <div className="viewer-stage">
        {images[page] ? (
          // eslint-disable-next-line @next/next/no-img-element -- local data URL render
          <img
            src={images[page]}
            alt={caption(page)}
            onClick={(e) => e.stopPropagation()}
            style={{ transform: rotated ? "rotate(180deg)" : undefined }}
          />
        ) : (
          <p style={{ color: "white" }}>{error ? `열 수 없어요: ${error}` : "불러오는 중…"}</p>
        )}
      </div>
    </div>
  );
}
