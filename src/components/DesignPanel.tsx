import type { FontFamilyId, ResumeDocument, ResumeSettings, ResumeTheme } from "../types/resume";

interface DesignPanelProps {
  doc: ResumeDocument;
  onChange: (next: ResumeDocument) => void;
}

const THEMES: { id: ResumeTheme; name: string; desc: string }[] = [
  { id: "classic-mono", name: "Classic Monochrome", desc: "Pure black ink, centered header" },
  { id: "slate-accent", name: "Slate Accent", desc: "Deep navy links & section rules" },
  { id: "editorial-serif", name: "Editorial Serif", desc: "Georgia serif, executive cadence" },
  { id: "minimal-left", name: "Minimal Left", desc: "Left-aligned header with bottom rule" },
];

export function DesignPanel({ doc, onChange }: DesignPanelProps) {
  const s = doc.settings;
  const update = (patch: Partial<ResumeSettings>) => {
    onChange({ ...doc, settings: { ...s, ...patch } });
  };

  return (
    <>
      <div className="card">
        <div className="card-header" style={{ cursor: "default" }}>
          <span className="card-title">Visual Style</span>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ height: 24, padding: "0 8px", fontSize: 11 }}
            onClick={() =>
              update({
                fontFamily: "helvetica",
                fontSizePt: 10.5,
                marginIn: 0.5,
                lineHeight: 1.24,
                sectionGapPt: 10,
                entryGapPt: 7.5,
                theme: "classic-mono",
                uppercaseSections: false,
              })
            }
          >
            Reset Helvetica 10.5pt / 0.5in
          </button>
        </div>
        <div className="card-body">
          <div className="theme-grid">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`theme-btn ${s.theme === t.id ? "active" : ""}`}
                onClick={() => update({ theme: t.id })}
              >
                <strong>{t.name}</strong>
                <small>{t.desc}</small>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header" style={{ cursor: "default" }}>
          <span className="card-title">Typography</span>
        </div>
        <div className="card-body">
          <div className="field">
            <label>Font Family</label>
            <select
              className="select"
              value={s.fontFamily}
              onChange={(e) => update({ fontFamily: e.target.value as FontFamilyId })}
            >
              <option value="helvetica">Helvetica (ATS Classic)</option>
              <option value="inter">Inter / System Sans</option>
              <option value="georgia">Georgia (Editorial Serif)</option>
              <option value="garamond">Garamond (Academic / Law)</option>
              <option value="mono">Monospace (Technical)</option>
            </select>
          </div>

          <div className="slider-row">
            <div className="slider-meta">
              <span>Body Font Size</span>
              <span>{s.fontSizePt.toFixed(2).replace(/\.00$/, "")} pt</span>
            </div>
            <input
              type="range"
              min={9}
              max={12}
              step={0.25}
              value={s.fontSizePt}
              onChange={(e) => update({ fontSizePt: parseFloat(e.target.value) })}
            />
          </div>

          <div className="slider-row">
            <div className="slider-meta">
              <span>Line Height</span>
              <span>{s.lineHeight.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={1.08}
              max={1.42}
              step={0.02}
              value={s.lineHeight}
              onChange={(e) => update({ lineHeight: parseFloat(e.target.value) })}
            />
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 12 }}>
            <input
              type="checkbox"
              checked={s.uppercaseSections}
              onChange={(e) => update({ uppercaseSections: e.target.checked })}
            />
            Uppercase section headings
          </label>
        </div>
      </div>

      <div className="card">
        <div className="card-header" style={{ cursor: "default" }}>
          <span className="card-title">Page &amp; Spacing</span>
        </div>
        <div className="card-body">
          <div className="field">
            <label>Paper Size</label>
            <div className="seg-tabs" style={{ width: "fit-content" }}>
              <button
                type="button"
                className={`seg-tab ${s.paperSize === "letter" ? "active" : ""}`}
                onClick={() => update({ paperSize: "letter" })}
              >
                US Letter (8.5 × 11 in)
              </button>
              <button
                type="button"
                className={`seg-tab ${s.paperSize === "a4" ? "active" : ""}`}
                onClick={() => update({ paperSize: "a4" })}
              >
                A4 (210 × 297 mm)
              </button>
            </div>
          </div>

          <div className="slider-row">
            <div className="slider-meta">
              <span>Page Margins (all sides)</span>
              <span>{s.marginIn.toFixed(2)} in</span>
            </div>
            <input
              type="range"
              min={0.35}
              max={1.0}
              step={0.05}
              value={s.marginIn}
              onChange={(e) => update({ marginIn: parseFloat(e.target.value) })}
            />
          </div>

          <div className="slider-row">
            <div className="slider-meta">
              <span>Section Spacing</span>
              <span>{s.sectionGapPt} pt</span>
            </div>
            <input
              type="range"
              min={4}
              max={16}
              step={0.5}
              value={s.sectionGapPt}
              onChange={(e) => update({ sectionGapPt: parseFloat(e.target.value) })}
            />
          </div>

          <div className="slider-row">
            <div className="slider-meta">
              <span>Entry Spacing</span>
              <span>{s.entryGapPt} pt</span>
            </div>
            <input
              type="range"
              min={3}
              max={14}
              step={0.5}
              value={s.entryGapPt}
              onChange={(e) => update({ entryGapPt: parseFloat(e.target.value) })}
            />
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 12 }}>
            <input
              type="checkbox"
              checked={s.showPageGuides}
              onChange={(e) => update({ showPageGuides: e.target.checked })}
            />
            Show page-break guide lines in preview
          </label>
        </div>
      </div>
    </>
  );
}
