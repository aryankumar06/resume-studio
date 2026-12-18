import { useRef, useState } from "react";
import { FileText, FileUp, Upload, X } from "lucide-react";
import type { ResumeDocument } from "../types/resume";
import { importResumeFromRaw } from "../utils/importer";
import { parseResumePdf, type PdfParseDiagnostics } from "../utils/pdfParser";

interface ImportModalProps {
  onClose: () => void;
  onImport: (doc: ResumeDocument, diagnostics?: PdfParseDiagnostics) => void;
}

export function ImportModal({ onClose, onImport }: ImportModalProps) {
  const [mode, setMode] = useState<"pdf" | "text">("pdf");
  const [raw, setRaw] = useState("");
  const [name, setName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePdfFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setError("Please select a .pdf resume file.");
      return;
    }
    setError(null);
    setParsing(true);
    try {
      const result = await parseResumePdf(file);
      if (name.trim()) result.document.name = name.trim();
      onImport(result.document, result.diagnostics);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not parse PDF file.");
    } finally {
      setParsing(false);
    }
  };

  const handleTextSubmit = () => {
    if (!raw.trim()) return;
    const parsed = importResumeFromRaw(raw, name.trim() || "Imported Resume");
    if (name.trim()) parsed.name = name.trim();
    onImport(parsed);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>Import Resume</h3>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="seg-tabs" style={{ width: "fit-content" }}>
          <button
            type="button"
            className={`seg-tab ${mode === "pdf" ? "active" : ""}`}
            onClick={() => {
              setMode("pdf");
              setError(null);
            }}
          >
            <FileUp size={13} /> Upload resume.pdf
          </button>
          <button
            type="button"
            className={`seg-tab ${mode === "text" ? "active" : ""}`}
            onClick={() => {
              setMode("text");
              setError(null);
            }}
          >
            <FileText size={13} /> Paste JSON / LaTeX / Text
          </button>
        </div>

        <div className="field">
          <label>Resume Name (optional)</label>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Backend Engineer, Stripe"
          />
        </div>

        {mode === "pdf" ? (
          <>
            <div
              className={`dropzone ${dragOver ? "active" : ""}`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handlePdfFile(file);
              }}
            >
              <Upload size={22} style={{ color: "var(--text-secondary)" }} />
              <div style={{ fontWeight: 600, fontSize: 13 }}>
                {parsing ? "Parsing PDF structure, fonts, margins & links..." : "Drop a resume.pdf here or click to browse"}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", maxWidth: 420 }}>
                Extracts sections, bullets, links, font family, font size, margins, and line spacing locally in your browser, then runs an ATS and AI-agent parseability audit.
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handlePdfFile(file);
                }}
              />
            </div>

            {error && <div className="error-banner">{error}</div>}

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="field">
              <label>Paste Resume Content</label>
              <textarea
                className="textarea"
                rows={11}
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
                placeholder="Paste exported Resume Studio JSON, LaTeX (.tex), Markdown, or plain text resume here..."
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" disabled={!raw.trim()} onClick={handleTextSubmit}>
                Import &amp; Open
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
