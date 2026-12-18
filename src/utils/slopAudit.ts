import type { ResumeDocument } from "../types/resume";

export interface SlopIssue {
  severity: "warn" | "info";
  location: string;
  message: string;
}

const BANNED_WORDS = [
  "delve", "tapestry", "landscape", "testament", "vibrant", "pivotal", "crucial",
  "intricate", "meticulous", "meticulously", "bolster", "garner", "underscore",
  "interplay", "multifaceted", "foster", "leverage", "utilize", "commence",
  "facilitate", "encompass", "paramount", "groundbreaking", "cutting-edge",
  "game-changing", "transformative", "revolutionize", "seamless", "seamlessly",
  "comprehensive", "endeavor", "harnessing", "spearheading", "showcasing",
  "highlighting", "emphasizing", "enhancing", "unprecedented", "remarkable",
  "synergy", "streamline", "supercharge", "empower", "elevate", "production-ready",
];

export function auditResumeSlop(doc: ResumeDocument): SlopIssue[] {
  const issues: SlopIssue[] = [];
  const allBlocks: { loc: string; text: string }[] = [];

  for (const sec of doc.sections) {
    if (!sec.visible) continue;
    if (sec.kind === "text" && sec.text) {
      allBlocks.push({ loc: sec.title, text: sec.text });
    }
    if (sec.kind === "entries" && sec.entries) {
      for (const e of sec.entries) {
        e.bullets.forEach((b, idx) => {
          if (b.text.trim()) {
            allBlocks.push({ loc: `${e.title || sec.title} #${idx + 1}`, text: b.text });
          }
        });
      }
    }
  }

  let emDashCount = 0;
  let workflowCount = 0;

  for (const block of allBlocks) {
    const lower = block.text.toLowerCase();
    emDashCount += (block.text.match(/—/g) || []).length;
    workflowCount += (lower.match(/\bworkflows?\b/g) || []).length;

    for (const word of BANNED_WORDS) {
      const re = new RegExp(`\\b${word.replace("-", "\\-")}\\b`, "i");
      if (re.test(block.text)) {
        issues.push({
          severity: "warn",
          location: block.loc,
          message: `Banned buzzword "${word}" — replace with a concrete action or result.`,
        });
      }
    }

    if (/\bI\s+(built|made|forked|added|created|worked|finished|implemented)\b/.test(block.text)) {
      issues.push({
        severity: "info",
        location: block.loc,
        message: `First-person "I ..." phrasing — drop "I" and start directly with the action verb.`,
      });
    }

    if (/\bheterogeneous\b|\bgranular\b|\binterconnected\b/i.test(block.text)) {
      issues.push({
        severity: "info",
        location: block.loc,
        message: `Dense jargon ("heterogeneous" / "granular" / "interconnected") — plain English reads sharper.`,
      });
    }
  }

  if (emDashCount > 1) {
    issues.push({
      severity: "warn",
      location: "Document",
      message: `${emDashCount} em dashes found (keep at most 1 per 500 words).`,
    });
  }

  if (workflowCount >= 2) {
    issues.push({
      severity: "info",
      location: "Document",
      message: `"workflow(s)" used ${workflowCount} times — name the concrete system or flow instead.`,
    });
  }

  return issues;
}
