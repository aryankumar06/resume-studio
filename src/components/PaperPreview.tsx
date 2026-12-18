import { useEffect, useMemo, useRef, useState } from "react";
import type { ResumeDocument } from "../types/resume";
import { buildResumeBodyHtml, buildResumeCss } from "../utils/renderHtml";

interface PaperPreviewProps {
  doc: ResumeDocument;
  zoom: number;
  onPageCountChange: (pages: number) => void;
  onSelectSection: (sectionId: string) => void;
  onReorderSection: (sourceId: string, targetId: string, pos: "before" | "after") => void;
}

export function PaperPreview({
  doc,
  zoom,
  onPageCountChange,
  onSelectSection,
  onReorderSection,
}: PaperPreviewProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<ShadowRoot | null>(null);

  const pageDims = useMemo(() => {
    const dpi = 96;
    if (doc.settings.paperSize === "a4") {
      return { widthPx: Math.round(8.27 * dpi), heightPx: Math.round(11.69 * dpi) };
    }
    return { widthPx: Math.round(8.5 * dpi), heightPx: Math.round(11 * dpi) };
  }, [doc.settings.paperSize]);

  const [measuredHeight, setMeasuredHeight] = useState<number>(pageDims.heightPx);
  const [pageCount, setLocalPageCount] = useState<number>(1);

  const marginPx = Math.round(doc.settings.marginIn * 96);
  const printablePageHeight = Math.max(200, pageDims.heightPx - marginPx * 2);

  const css = useMemo(() => buildResumeCss(doc), [doc]);
  const bodyHtml = useMemo(() => buildResumeBodyHtml(doc), [doc]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (!shadowRef.current) {
      shadowRef.current = host.attachShadow({ mode: "open" });
    }
    const shadow = shadowRef.current;

    shadow.innerHTML = `
      <style>
        ${css}
        .rs-paper-inner {
          padding: ${doc.settings.marginIn}in;
          background: #ffffff;
        }
        [data-section-id] {
          cursor: pointer;
          border-radius: 3px;
          transition: outline-color 120ms ease, opacity 120ms ease;
          position: relative;
        }
        section[data-section-id] {
          cursor: grab;
        }
        section[data-section-id]:active {
          cursor: grabbing;
        }
        [data-section-id]:hover {
          outline: 1.5px dashed rgba(59, 130, 246, 0.45);
          outline-offset: 4px;
        }
        section[data-section-id].rs-dragging {
          opacity: 0.4;
        }
        section[data-section-id].rs-drop-before {
          box-shadow: 0 -2.5px 0 0 #2563eb;
        }
        section[data-section-id].rs-drop-after {
          box-shadow: 0 2.5px 0 0 #2563eb;
        }
      </style>
      <div class="rs-paper-inner" id="rs-measure">${bodyHtml}</div>
    `;

    const container = shadow.getElementById("rs-measure");
    const sectionEls = container
      ? Array.from(container.querySelectorAll<HTMLElement>("section[data-section-id]"))
      : [];

    let draggedId: string | null = null;
    let startY = 0;
    let isDragging = false;
    let activeTargetId: string | null = null;
    let activePos: "before" | "after" = "before";

    const clearIndicators = () => {
      for (const el of sectionEls) {
        el.classList.remove("rs-drop-before", "rs-drop-after", "rs-dragging");
      }
      activeTargetId = null;
    };

    const handlePointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      const target = ev.target as HTMLElement | null;
      if (target?.closest("a")) return;
      const sectionEl = target?.closest<HTMLElement>("section[data-section-id]");
      if (!sectionEl) return;
      const sid = sectionEl.getAttribute("data-section-id");
      if (!sid) return;
      draggedId = sid;
      startY = ev.clientY;
      isDragging = false;
    };

    const handleWindowMove = (ev: PointerEvent) => {
      if (!draggedId) return;
      if (!isDragging) {
        if (Math.abs(ev.clientY - startY) < 6) return;
        isDragging = true;
        document.body.style.userSelect = "none";
        document.body.style.cursor = "grabbing";
        const srcEl = sectionEls.find((el) => el.getAttribute("data-section-id") === draggedId);
        srcEl?.classList.add("rs-dragging");
      }

      let foundEl: HTMLElement | null = null;
      let foundPos: "before" | "after" = "before";

      for (const el of sectionEls) {
        const sid = el.getAttribute("data-section-id");
        if (!sid || sid === draggedId) continue;
        const rect = el.getBoundingClientRect();
        if (ev.clientY >= rect.top - 8 && ev.clientY <= rect.bottom + 8) {
          foundEl = el;
          foundPos = ev.clientY < rect.top + rect.height / 2 ? "before" : "after";
          break;
        }
      }

      for (const el of sectionEls) {
        el.classList.remove("rs-drop-before", "rs-drop-after");
      }
      if (foundEl) {
        foundEl.classList.add(foundPos === "before" ? "rs-drop-before" : "rs-drop-after");
        activeTargetId = foundEl.getAttribute("data-section-id");
        activePos = foundPos;
      } else {
        activeTargetId = null;
      }
    };

    const handleWindowUp = () => {
      if (!draggedId) return;
      const src = draggedId;
      const tgt = activeTargetId;
      const pos = activePos;
      const wasDragging = isDragging;
      draggedId = null;
      isDragging = false;
      clearIndicators();
      document.body.style.userSelect = "";
      document.body.style.cursor = "";

      if (wasDragging && tgt && tgt !== src) {
        onReorderSection(src, tgt, pos);
      } else if (!wasDragging) {
        onSelectSection(src);
      }
    };

    const handleHeaderClick = (ev: Event) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest("a")) return;
      const headerEl = target?.closest<HTMLElement>("header[data-section-id]");
      const sid = headerEl?.getAttribute("data-section-id");
      if (sid) onSelectSection(sid);
    };

    container?.addEventListener("pointerdown", handlePointerDown);
    container?.addEventListener("click", handleHeaderClick);
    window.addEventListener("pointermove", handleWindowMove);
    window.addEventListener("pointerup", handleWindowUp);
    window.addEventListener("pointercancel", handleWindowUp);

    const measure = () => {
      if (!container) return;
      const rawScrollH = container.scrollHeight;
      const innerContentH = Math.max(0, rawScrollH - marginPx * 2);
      const pages = Math.max(1, Math.ceil((innerContentH - 6) / printablePageHeight));
      setMeasuredHeight(Math.max(pageDims.heightPx, rawScrollH));
      setLocalPageCount(pages);
      onPageCountChange(pages);
    };

    const raf = requestAnimationFrame(measure);
    const ro = new ResizeObserver(measure);
    if (container) ro.observe(container);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      container?.removeEventListener("pointerdown", handlePointerDown);
      container?.removeEventListener("click", handleHeaderClick);
      window.removeEventListener("pointermove", handleWindowMove);
      window.removeEventListener("pointerup", handleWindowUp);
      window.removeEventListener("pointercancel", handleWindowUp);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };
  }, [
    css,
    bodyHtml,
    doc.settings.marginIn,
    pageDims.heightPx,
    marginPx,
    printablePageHeight,
    onPageCountChange,
    onSelectSection,
    onReorderSection,
  ]);

  const pageBreakPositions = useMemo(() => {
    if (!doc.settings.showPageGuides || pageCount <= 1) return [];
    const breaks: number[] = [];
    for (let p = 1; p < pageCount; p++) {
      breaks.push(marginPx + p * printablePageHeight);
    }
    return breaks;
  }, [doc.settings.showPageGuides, pageCount, marginPx, printablePageHeight]);

  return (
    <div
      className="paper-stage"
      style={{
        width: pageDims.widthPx,
        transform: `scale(${zoom})`,
        marginBottom: zoom < 1 ? `-${Math.round((1 - zoom) * measuredHeight)}px` : "0px",
      }}
    >
      <div className="paper-sheet" style={{ width: pageDims.widthPx, minHeight: pageDims.heightPx }}>
        <div ref={hostRef} />
        {pageBreakPositions.map((y, idx) => (
          <div key={y} className="page-break-line" style={{ top: y }}>
            <span className="page-break-label">
              Page {idx + 1} / {idx + 2}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
