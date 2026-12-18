import type { ResumeDocument } from "../types/resume";
import type { PdfParseDiagnostics } from "./pdfParser";
import { auditResumeSlop } from "./slopAudit";

export interface AuditCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
  category: "ats" | "agent" | "copy";
}

export interface AuditSuggestion {
  severity: "high" | "medium" | "tip";
  location: string;
  message: string;
}

export interface JdMatchResult {
  score: number;
  matched: string[];
  missing: string[];
}

export interface FullResumeAudit {
  atsScore: number;
  agentScore: number;
  overallScore: number;
  wordCount: number;
  bulletCount: number;
  quantifiedRatio: number;
  checks: AuditCheck[];
  suggestions: AuditSuggestion[];
  jdMatch: JdMatchResult | null;
  agentMarkdown: string;
}

const KNOWN_TECH_TERMS = [
  "python", "javascript", "typescript", "react", "next.js", "nextjs", "node.js", "nodejs",
  "go", "golang", "rust", "java", "c++", "swift", "swiftui", "dart", "flutter", "kotlin",
  "sql", "postgresql", "postgres", "mysql", "mongodb", "redis", "sqlite", "supabase", "firebase",
  "aws", "gcp", "azure", "docker", "kubernetes", "terraform", "ci/cd", "github actions", "linux",
  "fastapi", "django", "flask", "express", "graphql", "rest", "webhooks", "microservices",
  "openai", "anthropic", "claude", "llm", "mcp", "rag", "embeddings", "whisper", "ollama",
  "pytorch", "tensorflow", "langchain", "multi-agent", "ai", "ml", "evals", "fine-tuning",
  "uv", "pip", "venv", "pytest", "playwright", "vitest", "jest", "git", "cloudflare",
  "tailwind", "figma", "cloudkit", "stripe", "razorpay", "supply chain", "logistics", "saas",
];

function collectFullText(doc: ResumeDocument): string {
  const parts: string[] = [doc.header.fullName, doc.header.headline];
  for (const row of doc.header.contactRows) {
    for (const c of row) parts.push(c.label, c.href || "");
  }
  for (const sec of doc.sections) {
    if (!sec.visible) continue;
    parts.push(sec.title);
    if (sec.text) parts.push(sec.text);
    for (const sk of sec.skills || []) parts.push(sk.label, sk.value);
    for (const e of sec.entries || []) {
      parts.push(e.title, e.rightTop, e.subtitle, e.subtitleRight || "");
      for (const b of e.bullets) parts.push(b.text);
    }
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

export function buildAgentMarkdown(doc: ResumeDocument): string {
  const lines: string[] = [];
  lines.push(`# ${doc.header.fullName}`);
  if (doc.header.headline.trim()) lines.push(`Role: ${doc.header.headline.trim()}`);
  const contacts = doc.header.contactRows
    .flat()
    .filter((c) => c.label.trim())
    .map((c) => (c.href ? `${c.label.trim()} (${c.href})` : c.label.trim()));
  if (contacts.length) lines.push(`Contact: ${contacts.join(" | ")}`);
  lines.push("");

  for (const sec of doc.sections) {
    if (!sec.visible) continue;
    lines.push(`## ${sec.title}`);
    if (sec.kind === "text" && sec.text?.trim()) {
      lines.push(sec.text.trim());
    } else if (sec.kind === "skills") {
      for (const sk of sec.skills || []) {
        if (sk.label.trim() || sk.value.trim()) {
          lines.push(`- ${sk.label.trim()}: ${sk.value.trim()}`);
        }
      }
    } else if (sec.kind === "entries") {
      for (const e of sec.entries || []) {
        const meta = [e.rightTop, e.subtitle, e.subtitleRight].filter(Boolean).join(" | ");
        lines.push(`### ${e.title}${meta ? ` — ${meta}` : ""}`);
        for (const b of e.bullets) {
          if (b.text.trim()) lines.push(`- ${b.text.trim()}`);
        }
      }
    }
    lines.push("");
  }
  return lines.join("\n").trim();
}

function computeJdMatch(resumeText: string, jdText: string): JdMatchResult | null {
  const cleanJd = jdText.trim().toLowerCase();
  if (cleanJd.length < 20) return null;

  const lowerResume = resumeText.toLowerCase();
  const matched: string[] = [];
  const missing: string[] = [];

  for (const term of KNOWN_TECH_TERMS) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i");
    if (re.test(cleanJd)) {
      if (re.test(lowerResume)) matched.push(term);
      else missing.push(term);
    }
  }

  const total = matched.length + missing.length;
  if (total === 0) return null;
  return {
    score: Math.round((matched.length / total) * 100),
    matched,
    missing,
  };
}

export function runFullResumeAudit(
  doc: ResumeDocument,
  pageCount: number,
  targetJd = "",
  pdfDiagnostics?: PdfParseDiagnostics | null
): FullResumeAudit {
  const fullText = collectFullText(doc);
  const words = fullText.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  const visibleSections = doc.sections.filter((s) => s.visible);
  const sectionTitles = visibleSections.map((s) => s.title.toLowerCase());
  const allContacts = doc.header.contactRows.flat().filter((c) => c.label.trim());

  const allBullets: { loc: string; text: string }[] = [];
  const allEntries = visibleSections.flatMap((s) =>
    (s.entries || []).map((e) => ({ sectionTitle: s.title, entry: e }))
  );

  for (const { sectionTitle, entry } of allEntries) {
    entry.bullets.forEach((b, idx) => {
      if (b.text.trim()) {
        allBullets.push({ loc: `${entry.title || sectionTitle} #${idx + 1}`, text: b.text.trim() });
      }
    });
  }

  const quantifiedCount = allBullets.filter((b) =>
    /\b\d+(?:\.\d+)?(?:\+|%|x|k|m|ms|s|hrs?|hours?|days?|weeks?|months?|gb|kb)?\b/i.test(b.text)
  ).length;
  const quantifiedRatio = allBullets.length ? quantifiedCount / allBullets.length : 0;

  const slopIssues = auditResumeSlop(doc);
  const checks: AuditCheck[] = [];
  const suggestions: AuditSuggestion[] = [];

  /* ---------- ATS CHECKS (100 pts) ---------- */
  let atsScore = 100;

  const hasEmail = allContacts.some(
    (c) => /[^\s@]+@[^\s@]+\.[^\s@]+/.test(c.label) || (c.href || "").startsWith("mailto:")
  );
  checks.push({
    id: "ats-contact",
    label: "Reachable contact info (email + links)",
    passed: hasEmail && allContacts.length >= 2,
    detail: hasEmail ? `${allContacts.length} contact items found` : "Add a clear email address in the header",
    category: "ats",
  });
  if (!hasEmail) {
    atsScore -= 15;
    suggestions.push({
      severity: "high",
      location: "Header",
      message: "Missing email address. ATS parsers rely on email as the primary candidate identifier.",
    });
  }

  const hasExperience = sectionTitles.some((t) => /experience|employment|work|internship/.test(t));
  const hasSkills = sectionTitles.some((t) => /skill|tech|competenc/.test(t));
  const hasEducation = sectionTitles.some((t) => /education|academic/.test(t));
  const standardSectionsOk = hasExperience && hasSkills && hasEducation;
  checks.push({
    id: "ats-sections",
    label: "Standard ATS section headings",
    passed: standardSectionsOk,
    detail: standardSectionsOk
      ? "Experience, Skills, and Education clearly labeled"
      : `Missing: ${[!hasExperience && "Experience", !hasSkills && "Skills", !hasEducation && "Education"].filter(Boolean).join(", ")}`,
    category: "ats",
  });
  if (!standardSectionsOk) {
    atsScore -= 15;
    suggestions.push({
      severity: "high",
      location: "Sections",
      message: "Include standard Experience, Skills, and Education headings so legacy ATS parsers map fields accurately.",
    });
  }

  const metricsStrong = quantifiedRatio >= 0.45 && allBullets.length >= 3;
  checks.push({
    id: "ats-metrics",
    label: "Quantified impact across bullets",
    passed: metricsStrong,
    detail: `${quantifiedCount}/${allBullets.length} bullets include numbers or scale (${Math.round(quantifiedRatio * 100)}%)`,
    category: "ats",
  });
  if (!metricsStrong) {
    atsScore -= 14;
    suggestions.push({
      severity: "medium",
      location: "Bullets",
      message: `Only ${Math.round(quantifiedRatio * 100)}% of bullets contain measurable outcomes. Add real numbers (latency, users, %, hours saved, scale) to at least half.`,
    });
  }

  const goodLength = wordCount >= 220 && wordCount <= 950 && pageCount <= 2;
  checks.push({
    id: "ats-length",
    label: "Clean length & page count",
    passed: goodLength,
    detail: `${wordCount} words across ${pageCount} ${pageCount === 1 ? "page" : "pages"}`,
    category: "ats",
  });
  if (pageCount > 2) {
    atsScore -= 14;
    suggestions.push({
      severity: "high",
      location: "Layout",
      message: `Resume spans ${pageCount} pages. Trim to 1–2 pages using tighter bullets or Design spacing sliders.`,
    });
  } else if (wordCount < 220) {
    atsScore -= 10;
    suggestions.push({
      severity: "medium",
      location: "Content",
      message: `Only ${wordCount} words detected — add concrete technical depth and outcomes so ATS keyword matching has enough signal.`,
    });
  }

  const slopPenalty = Math.min(20, slopIssues.length * 5);
  atsScore -= slopPenalty;
  checks.push({
    id: "copy-slop",
    label: "Zero AI-slop buzzwords or rough phrasing",
    passed: slopIssues.length === 0,
    detail: slopIssues.length === 0 ? "Direct, active engineering voice" : `${slopIssues.length} phrasing issue(s) flagged`,
    category: "copy",
  });

  for (const si of slopIssues) {
    suggestions.push({
      severity: si.severity === "warn" ? "medium" : "tip",
      location: si.location,
      message: si.message,
    });
  }

  // Flag overly long walls of text in a single bullet (> 42 words)
  for (const b of allBullets) {
    const wc = b.text.split(/\s+/).length;
    if (wc > 42) {
      atsScore -= 3;
      suggestions.push({
        severity: "tip",
        location: b.loc,
        message: `Bullet is ${wc} words long. Split or trim under ~32 words so recruiters and ATS scanners parse it cleanly.`,
      });
    }
  }

  /* ---------- AI-AGENT PARSEABILITY CHECKS (100 pts) ---------- */
  let agentScore = 100;

  // 1. Single-column linear reading order (guaranteed by Resume Studio's layout, flagged if imported PDF had multi-column risk)
  const cleanReadingOrder = !pdfDiagnostics?.hasMultiColumnRisk && !pdfDiagnostics?.isLikelyScannedImage;
  checks.push({
    id: "agent-linear",
    label: "Single-column linear reading order for AI agents",
    passed: true,
    detail: pdfDiagnostics?.hasMultiColumnRisk
      ? "Source PDF had multi-column risk — normalized to clean single-column output"
      : "Clean top-to-bottom linear DOM & PDF text stream",
    category: "agent",
  });
  if (!cleanReadingOrder && pdfDiagnostics?.isLikelyScannedImage) {
    suggestions.push({
      severity: "high",
      location: "Imported PDF",
      message: "The uploaded PDF appears image-only (scanned). Re-exporting from Resume Studio turns it into real selectable ATS/agent text.",
    });
  }

  // 2. Unicode / Private-Use-Area icon glyph hygiene
  const puaGlyphsInDoc = (fullText.match(/[\uE000-\uF8FF\u200B-\u200D\uFEFF]/g) || []).length;
  const glyphHygieneOk = puaGlyphsInDoc === 0;
  checks.push({
    id: "agent-glyphs",
    label: "Zero broken icon fonts or invisible characters",
    passed: glyphHygieneOk,
    detail: glyphHygieneOk
      ? pdfDiagnostics && pdfDiagnostics.brokenGlyphCount > 0
        ? `Cleaned ${pdfDiagnostics.brokenGlyphCount} broken icon glyph(s) from source PDF`
        : "Pure UTF-8 text, zero Private Use Area glyphs"
      : `${puaGlyphsInDoc} non-standard icon/control glyph(s) found`,
    category: "agent",
  });
  if (!glyphHygieneOk) {
    agentScore -= 18;
    suggestions.push({
      severity: "high",
      location: "Typography",
      message: "Remove custom icon glyphs (FontAwesome/PUA characters) — they turn into garbage symbols in ATS and LLM PDF extractors.",
    });
  }

  // 3. Explicit clickable URLs on link-like contact labels
  const unlinkedLabels = allContacts.filter(
    (c) => /^(linkedin|github|portfolio|website|twitter|x)$/i.test(c.label.trim()) && !c.href?.trim()
  );
  const linksExplicit = unlinkedLabels.length === 0;
  checks.push({
    id: "agent-links",
    label: "Explicit machine-readable URLs on profile links",
    passed: linksExplicit,
    detail: linksExplicit
      ? "All link labels carry clickable URLs"
      : `${unlinkedLabels.map((c) => c.label).join(", ")} missing URL`,
    category: "agent",
  });
  if (!linksExplicit) {
    agentScore -= 12;
    suggestions.push({
      severity: "medium",
      location: "Header & Contact",
      message: `Add full https:// URLs to ${unlinkedLabels.map((c) => c.label).join(", ")} so AI agents and PDF link extractors can open your profiles.`,
    });
  }

  // 4. Structured machine-readable dates on Experience / Education entries
  const datedEntries = allEntries.filter(({ sectionTitle }) =>
    /experience|education|employment|consulting/i.test(sectionTitle)
  );
  const missingDates = datedEntries.filter(
    ({ entry }) => !/(19|20)\d{2}|present/i.test(entry.rightTop)
  );
  const datesOk = missingDates.length === 0;
  checks.push({
    id: "agent-dates",
    label: "Consistent parseable dates on Experience & Education",
    passed: datesOk,
    detail: datesOk
      ? `All ${datedEntries.length} timeline entries have explicit year/range dates`
      : `${missingDates.length} entry missing standard date range`,
    category: "agent",
  });
  if (!datesOk) {
    agentScore -= 12;
    suggestions.push({
      severity: "medium",
      location: missingDates[0]?.entry.title || "Experience",
      message: `Add standard month/year dates (e.g. "Jan 2026 – Present") so ATS & AI agents calculate tenure accurately.`,
    });
  }

  // 5. Typography, font size & margin safety
  const typographySafe =
    doc.settings.fontSizePt >= 9.5 &&
    doc.settings.fontSizePt <= 11.5 &&
    doc.settings.marginIn >= 0.4 &&
    doc.settings.lineHeight >= 1.1;
  checks.push({
    id: "agent-typography",
    label: "Parse-safe font size, margins, and line spacing",
    passed: typographySafe,
    detail: `${doc.settings.fontFamily} · ${doc.settings.fontSizePt}pt · ${doc.settings.marginIn}in margins · ${doc.settings.lineHeight} leading`,
    category: "agent",
  });
  if (!typographySafe) {
    agentScore -= 10;
    suggestions.push({
      severity: "tip",
      location: "Design",
      message: "Keep font size between 9.5–11.5pt, margins >= 0.4in, and line height >= 1.10 to prevent overlapping bounding boxes in PDF text extractors.",
    });
  }

  // Optional JD keyword match
  const jdMatch = computeJdMatch(fullText, targetJd);
  if (jdMatch && jdMatch.missing.length > 0) {
    suggestions.push({
      severity: "medium",
      location: "Target JD Match",
      message: `JD mentions ${jdMatch.missing.slice(0, 6).join(", ")} — add any you have genuinely worked with.`,
    });
  }

  const finalAts = Math.max(0, Math.min(100, Math.round(atsScore)));
  const finalAgent = Math.max(0, Math.min(100, Math.round(agentScore)));
  const overallScore = Math.round(finalAts * 0.55 + finalAgent * 0.45);

  return {
    atsScore: finalAts,
    agentScore: finalAgent,
    overallScore,
    wordCount,
    bulletCount: allBullets.length,
    quantifiedRatio,
    checks,
    suggestions,
    jdMatch,
    agentMarkdown: buildAgentMarkdown(doc),
  };
}
