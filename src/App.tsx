import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Copy,
  Download,
  FileCode2,
  FilePlus2,
  FileText,
  HardDrive,
  Printer,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ResumeDocument } from "./types/resume";
import { uid } from "./types/resume";
import { INITIAL_PRESETS, UNIVERSAL_BLANK_PRESET } from "./data/presets";
import { runFullResumeAudit } from "./utils/resumeAudit";
import type { PdfParseDiagnostics } from "./utils/pdfParser";
import { buildStandaloneResumeHtml } from "./utils/renderHtml";
import { ContentEditor } from "./components/ContentEditor";
import { DesignPanel } from "./components/DesignPanel";
import { ReviewPanel } from "./components/ReviewPanel";
import { PaperPreview } from "./components/PaperPreview";
import { ImportModal } from "./components/ImportModal";

const STORAGE_KEY = "resume_studio_documents_local_v1";
const ACTIVE_ID_KEY = "resume_studio_active_id_local_v1";

function loadFallbackDocs(): ResumeDocument[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ResumeDocument[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Ignore storage read failure
  }
  return structuredClone(INITIAL_PRESETS);
}

export function App() {
  const [docs, setDocs] = useState<ResumeDocument[]>(loadFallbackDocs);
  const [activeId, setActiveId] = useState<string>(() => {
    return localStorage.getItem(ACTIVE_ID_KEY) || INITIAL_PRESETS[0].id;
  });
  const [diskHydrated, setDiskHydrated] = useState<boolean>(false);
  const [diskStatus, setDiskStatus] = useState<"loading" | "disk" | "browser">("loading");

  const [tab, setTab] = useState<"content" | "design" | "review">("content");
  const [openSectionId, setOpenSectionId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(0.84);
  const [pageCount, setPageCount] = useState<number>(1);
  const [exporting, setExporting] = useState<boolean>(false);
  const [showImport, setShowImport] = useState<boolean>(false);
  const [targetJd, setTargetJd] = useState<string>("");
  const [pdfDiagnosticsMap, setPdfDiagnosticsMap] = useState<Record<string, PdfParseDiagnostics>>({});
  const [toast, setToast] = useState<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const activeDoc = useMemo(
    () => docs.find((d) => d.id === activeId) || docs[0],
    [docs, activeId]
  );

  // Hydrate from local disk file (data/resumes.json) so data survives port/browser resets
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/resumes", { cache: "no-store" });
        if (!res.ok) throw new Error("Disk API unavailable");
        const payload = (await res.json()) as {
          exists?: boolean;
          docs?: ResumeDocument[] | null;
          activeId?: string | null;
        };
        if (cancelled) return;
        if (payload.exists && Array.isArray(payload.docs) && payload.docs.length > 0) {
          setDocs(payload.docs);
          const nextActive =
            payload.activeId && payload.docs.some((d) => d.id === payload.activeId)
              ? payload.activeId
              : payload.docs[0].id;
          setActiveId(nextActive);
          const expSec = payload.docs
            .find((d) => d.id === nextActive)
            ?.sections.find((s) => /experience/i.test(s.title));
          if (expSec) setOpenSectionId(expSec.id);
        } else {
          // Seed disk on first run with current workspace docs
          await fetch("/api/resumes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ activeId, docs }),
          }).catch(() => {});
        }
        setDiskStatus("disk");
      } catch {
        if (!cancelled) setDiskStatus("browser");
      } finally {
        if (!cancelled) setDiskHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist to localStorage immediately + debounced atomic save to data/resumes.json on disk
  useEffect(() => {
    if (!diskHydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(docs));
      localStorage.setItem(ACTIVE_ID_KEY, activeDoc.id);
    } catch {
      // Ignore quota errors
    }

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      fetch("/api/resumes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activeId: activeDoc.id, docs }),
      })
        .then((r) => {
          if (r.ok) setDiskStatus("disk");
        })
        .catch(() => {
          setDiskStatus("browser");
        });
    }, 350);

    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [docs, activeDoc.id, diskHydrated]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const updateActiveDoc = useCallback((next: ResumeDocument) => {
    const stamped: ResumeDocument = { ...next, updatedAt: new Date().toISOString() };
    setDocs((prev) => prev.map((d) => (d.id === stamped.id ? stamped : d)));
  }, []);

  const audit = useMemo(
    () => runFullResumeAudit(activeDoc, pageCount, targetJd, pdfDiagnosticsMap[activeDoc.id]),
    [activeDoc, pageCount, targetJd, pdfDiagnosticsMap]
  );

  const handleDuplicate = () => {
    const copy: ResumeDocument = {
      ...structuredClone(activeDoc),
      id: uid("doc"),
      name: `${activeDoc.name} (Copy)`,
      updatedAt: new Date().toISOString(),
    };
    setDocs((prev) => [copy, ...prev]);
    setActiveId(copy.id);
    showToast("Duplicated resume");
  };

  const handleNewBlank = () => {
    const blank: ResumeDocument = {
      ...structuredClone(UNIVERSAL_BLANK_PRESET),
      id: uid("doc"),
      name: `New Resume ${docs.length + 1}`,
      updatedAt: new Date().toISOString(),
    };
    setDocs((prev) => [blank, ...prev]);
    setActiveId(blank.id);
    setTab("content");
    setOpenSectionId("__header__");
    showToast("Created blank resume");
  };

  const handleDeleteActive = () => {
    if (docs.length <= 1) {
      showToast("Keep at least one resume in your workspace");
      return;
    }
    const remaining = docs.filter((d) => d.id !== activeDoc.id);
    setDocs(remaining);
    setActiveId(remaining[0].id);
    showToast("Deleted resume");
  };

  const handleImport = (imported: ResumeDocument, diagnostics?: PdfParseDiagnostics) => {
    setDocs((prev) => [imported, ...prev]);
    setActiveId(imported.id);
    if (diagnostics) {
      setPdfDiagnosticsMap((prev) => ({ ...prev, [imported.id]: diagnostics }));
      setTab("review");
      showToast(`Parsed PDF & preserved ${diagnostics.mappedFont} ${diagnostics.detectedFontSizePt}pt layout`);
    } else {
      setTab("content");
      setOpenSectionId("__header__");
      showToast(`Imported "${imported.name}"`);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(activeDoc, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(activeDoc.header.fullName || activeDoc.name).replace(/\s+/g, "_")}.resume.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Exported JSON backup");
  };

  const handlePrint = () => {
    const html = buildStandaloneResumeHtml(activeDoc);
    const win = window.open("", "_blank", "width=900,height=1100");
    if (!win) {
      showToast("Pop-up blocked. Allow pop-ups or use Export PDF.");
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    window.setTimeout(() => win.print(), 250);
  };

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      const html = buildStandaloneResumeHtml(activeDoc);
      const filename = `${activeDoc.header.fullName || "Resume"}_${activeDoc.header.headline || "CV"}`
        .replace(/\s+/g, "_")
        .replace(/[^a-zA-Z0-9._-]+/g, "");

      const res = await fetch("/api/export-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html, filename }),
      });

      if (!res.ok) {
        handlePrint();
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${filename}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Downloaded ${filename}.pdf`);
    } catch {
      handlePrint();
    } finally {
      setExporting(false);
    }
  };

  const handleSelectSectionFromPreview = useCallback((sectionId: string) => {
    setTab("content");
    setOpenSectionId(sectionId);
  }, []);

  const handleReorderSectionFromPreview = useCallback(
    (sourceId: string, targetId: string, pos: "before" | "after") => {
      if (sourceId === targetId) return;
      setDocs((prev) =>
        prev.map((d) => {
          if (d.id !== activeDoc.id) return d;
          const fromIdx = d.sections.findIndex((s) => s.id === sourceId);
          if (fromIdx === -1) return d;
          const copy = [...d.sections];
          const [moved] = copy.splice(fromIdx, 1);
          let toIdx = copy.findIndex((s) => s.id === targetId);
          if (toIdx === -1) return d;
          if (pos === "after") toIdx += 1;
          copy.splice(toIdx, 0, moved);
          return { ...d, sections: copy, updatedAt: new Date().toISOString() };
        })
      );
    },
    [activeDoc.id]
  );

  return (
    <div className="studio-shell">
      {/* TOP TOOLBAR */}
      <header className="topbar">
        <div className="topbar-group">
          <div className="brand-mark">Resume Studio</div>

          <select
            aria-label="Select resume"
            className="doc-select"
            value={activeDoc.id}
            onChange={(e) => setActiveId(e.target.value)}
          >
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <button type="button" className="btn btn-icon" title="New blank resume" onClick={handleNewBlank}>
            <FilePlus2 size={14} />
          </button>
          <button type="button" className="btn btn-icon" title="Duplicate current resume" onClick={handleDuplicate}>
            <Copy size={14} />
          </button>
          <button type="button" className="btn" title="Import resume.pdf, JSON, LaTeX, or text" onClick={() => setShowImport(true)}>
            <Upload size={13} /> Import PDF
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-danger"
            title="Delete current resume"
            disabled={docs.length <= 1}
            onClick={handleDeleteActive}
          >
            <Trash2 size={14} />
          </button>
        </div>

        {/* CENTER MODE TABS */}
        <div className="seg-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "content"}
            className={`seg-tab ${tab === "content" ? "active" : ""}`}
            onClick={() => setTab("content")}
          >
            <FileText size={13} /> Content
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "design"}
            className={`seg-tab ${tab === "design" ? "active" : ""}`}
            onClick={() => setTab("design")}
          >
            <SlidersHorizontal size={13} /> Design
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "review"}
            className={`seg-tab ${tab === "review" ? "active" : ""}`}
            onClick={() => setTab("review")}
          >
            <ShieldCheck size={13} /> ATS &amp; Agent
            <span className={`pill-badge ${audit.overallScore < 80 ? "warn" : ""}`}>
              {audit.overallScore}
            </span>
          </button>
        </div>

        {/* RIGHT EXPORT ACTIONS */}
        <div className="topbar-group">
          <div
            className="page-pill"
            title={
              diskStatus === "disk"
                ? "Auto-saved to local data/resumes.json (gitignored)"
                : "Saved in browser storage"
            }
          >
            <HardDrive size={12} style={{ color: diskStatus === "disk" ? "#4ade80" : "var(--text-muted)" }} />
            {diskStatus === "disk" ? "Disk" : "Local"}
          </div>
          <div className="page-pill">
            {pageCount} {pageCount === 1 ? "Page" : "Pages"}
          </div>
          <button type="button" className="btn" title="Export JSON backup" onClick={handleExportJson}>
            <FileCode2 size={13} /> JSON
          </button>
          <button type="button" className="btn" title="Print dialog" onClick={handlePrint}>
            <Printer size={13} /> Print
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={exporting}
            onClick={handleExportPdf}
          >
            <Download size={13} /> {exporting ? "Exporting..." : "Export PDF"}
          </button>
        </div>
      </header>

      {/* MAIN SPLIT WORKSPACE */}
      <main className="workspace">
        {/* LEFT EDITOR PANEL */}
        <aside className="editor-pane">
          <div className="field" style={{ marginBottom: 2 }}>
            <label>Workspace Resume Name</label>
            <input
              className="input"
              value={activeDoc.name}
              onChange={(e) => updateActiveDoc({ ...activeDoc, name: e.target.value })}
              placeholder="Resume label (e.g. AI Engineer, Startup)"
            />
          </div>

          {tab === "content" && (
            <ContentEditor
              doc={activeDoc}
              openSectionId={openSectionId}
              onToggleSection={(id) => setOpenSectionId((prev) => (prev === id ? null : id))}
              onChange={updateActiveDoc}
            />
          )}

          {tab === "design" && <DesignPanel doc={activeDoc} onChange={updateActiveDoc} />}

          {tab === "review" && (
            <ReviewPanel
              audit={audit}
              targetJd={targetJd}
              onTargetJdChange={setTargetJd}
              pdfDiagnostics={pdfDiagnosticsMap[activeDoc.id]}
            />
          )}
        </aside>

        {/* RIGHT LIVE PREVIEW */}
        <section className="preview-pane">
          <div className="preview-bar">
            <span>
              {activeDoc.settings.fontFamily.toUpperCase()} &middot; {activeDoc.settings.fontSizePt}pt &middot;{" "}
              {activeDoc.settings.marginIn}in margins &middot;{" "}
              {activeDoc.settings.paperSize === "a4" ? "A4" : "US Letter"} &middot; Click or drag sections
            </span>
            <div className="topbar-group">
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                title="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.08).toFixed(2)))}
              >
                <ZoomOut size={13} />
              </button>
              <span style={{ minWidth: 38, textAlign: "center", fontVariantNumeric: "tabular-nums" }}>
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                title="Zoom in"
                onClick={() => setZoom((z) => Math.min(1.25, +(z + 0.08).toFixed(2)))}
              >
                <ZoomIn size={13} />
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ height: 24, padding: "0 7px", fontSize: 11 }}
                onClick={() => setZoom(0.84)}
              >
                Reset
              </button>
            </div>
          </div>

          <div className="preview-scroll">
            <PaperPreview
              doc={activeDoc}
              zoom={zoom}
              onPageCountChange={setPageCount}
              onSelectSection={handleSelectSectionFromPreview}
              onReorderSection={handleReorderSectionFromPreview}
            />
          </div>
        </section>
      </main>

      {showImport && <ImportModal onClose={() => setShowImport(false)} onImport={handleImport} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
