import { useState } from "react";
import { AlertTriangle, Bot, CheckCircle2, FileSearch, Target, XCircle } from "lucide-react";
import type { FullResumeAudit } from "../utils/resumeAudit";
import type { PdfParseDiagnostics } from "../utils/pdfParser";

interface ReviewPanelProps {
  audit: FullResumeAudit;
  targetJd: string;
  onTargetJdChange: (jd: string) => void;
  pdfDiagnostics?: PdfParseDiagnostics | null;
}

function scoreTone(score: number): "good" | "mid" | "low" {
  if (score >= 85) return "good";
  if (score >= 68) return "mid";
  return "low";
}

export function ReviewPanel({
  audit,
  targetJd,
  onTargetJdChange,
  pdfDiagnostics,
}: ReviewPanelProps) {
  const [showAgentText, setShowAgentText] = useState(false);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* SCORE CARDS */}
      <div className="score-grid">
        <div className={`score-card ${scoreTone(audit.atsScore)}`}>
          <div className="score-label">ATS Score</div>
          <div className="score-num">
            {audit.atsScore}
            <span>/100</span>
          </div>
          <div className="score-sub">
            {audit.wordCount} words &middot; {Math.round(audit.quantifiedRatio * 100)}% quantified
          </div>
        </div>

        <div className={`score-card ${scoreTone(audit.agentScore)}`}>
          <div className="score-label">AI Agent Parse</div>
          <div className="score-num">
            {audit.agentScore}
            <span>/100</span>
          </div>
          <div className="score-sub">
            Linear DOM &middot; UTF-8 clean &middot; Links
          </div>
        </div>
      </div>

      {/* PDF IMPORT DIAGNOSTICS (if imported from PDF) */}
      {pdfDiagnostics && (
        <div className="card">
          <div className="card-header" style={{ cursor: "default" }}>
            <div className="card-title-row">
              <FileSearch size={14} />
              <span className="card-title">Preserved PDF Typography &amp; Layout</span>
            </div>
            <span className="card-tag">PDF Synced</span>
          </div>
          <div className="card-body" style={{ gap: 6, fontSize: 12, color: "var(--text-secondary)" }}>
            <div>
              Font: <strong style={{ color: "var(--text-primary)" }}>{pdfDiagnostics.mappedFont}</strong> ({pdfDiagnostics.detectedFontRaw}) &middot;{" "}
              <strong style={{ color: "var(--text-primary)" }}>{pdfDiagnostics.detectedFontSizePt}pt</strong> &middot;{" "}
              <strong style={{ color: "var(--text-primary)" }}>{pdfDiagnostics.detectedLineHeight}</strong> leading
            </div>
            <div>
              Margins: <strong style={{ color: "var(--text-primary)" }}>{pdfDiagnostics.detectedMarginIn}in</strong> &middot;{" "}
              Header: <strong style={{ color: "var(--text-primary)" }}>{pdfDiagnostics.headerAlignment}</strong> &middot;{" "}
              Links extracted: <strong style={{ color: "var(--text-primary)" }}>{pdfDiagnostics.linkCount}</strong>
              {pdfDiagnostics.brokenGlyphCount > 0 && (
                <> &middot; Cleaned <strong style={{ color: "#4ade80" }}>{pdfDiagnostics.brokenGlyphCount} broken icon glyphs</strong></>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TARGET JD KEYWORD MATCHER */}
      <div className="card">
        <div className="card-header" style={{ cursor: "default" }}>
          <div className="card-title-row">
            <Target size={14} />
            <span className="card-title">Target Job Description Match</span>
          </div>
          {audit.jdMatch && (
            <span className={`pill-badge ${audit.jdMatch.score < 70 ? "warn" : ""}`}>
              {audit.jdMatch.score}% match
            </span>
          )}
        </div>
        <div className="card-body">
          <textarea
            className="textarea"
            rows={3}
            value={targetJd}
            onChange={(e) => onTargetJdChange(e.target.value)}
            placeholder="Paste a Job Description here to check matched & missing ATS keywords..."
          />
          {audit.jdMatch && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {audit.jdMatch.matched.length > 0 && (
                <div className="chip-wrap">
                  {audit.jdMatch.matched.map((k) => (
                    <span className="kw-chip ok" key={k}>
                      {k}
                    </span>
                  ))}
                </div>
              )}
              {audit.jdMatch.missing.length > 0 && (
                <div className="chip-wrap">
                  {audit.jdMatch.missing.map((k) => (
                    <span className="kw-chip miss" key={k}>
                      + {k}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* SUGGESTIONS */}
      <div className="card">
        <div className="card-header" style={{ cursor: "default" }}>
          <div className="card-title-row">
            <AlertTriangle size={14} />
            <span className="card-title">Suggestions</span>
          </div>
          <span className={`pill-badge ${audit.suggestions.length > 0 ? "warn" : ""}`}>
            {audit.suggestions.length}
          </span>
        </div>
        <div className="card-body" style={{ gap: 7 }}>
          {audit.suggestions.length === 0 ? (
            <div className="audit-clean" style={{ padding: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                <CheckCircle2 size={14} /> Strong ATS, agent parseability, and copy hygiene.
              </div>
            </div>
          ) : (
            audit.suggestions.map((s, idx) => (
              <div className={`audit-item ${s.severity === "tip" ? "info" : ""}`} key={idx}>
                <div className="audit-loc">{s.location}</div>
                <div className="audit-msg">{s.message}</div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* CHECKLIST */}
      <div className="card">
        <div className="card-header" style={{ cursor: "default" }}>
          <div className="card-title-row">
            <Bot size={14} />
            <span className="card-title">ATS &amp; Agent Parseability Checks</span>
          </div>
        </div>
        <div className="card-body" style={{ gap: 6 }}>
          {audit.checks.map((c) => (
            <div className="check-row" key={c.id}>
              {c.passed ? (
                <CheckCircle2 size={14} style={{ color: "#4ade80", flexShrink: 0, marginTop: 1 }} />
              ) : (
                <XCircle size={14} style={{ color: "#fbbf24", flexShrink: 0, marginTop: 1 }} />
              )}
              <div>
                <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text-primary)" }}>
                  {c.label}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{c.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* AGENT EXTRACTED TEXT PREVIEW */}
      <div className="card">
        <div className="card-header" onClick={() => setShowAgentText((v) => !v)}>
          <div className="card-title-row">
            <Bot size={14} />
            <span className="card-title">What AI Agents &amp; Parsers Read</span>
          </div>
          <span className="card-tag">{showAgentText ? "Hide" : "Inspect"}</span>
        </div>
        {showAgentText && (
          <div className="card-body">
            <pre className="agent-pre">{audit.agentMarkdown}</pre>
          </div>
        )}
      </div>
    </div>
  );
}
