import type { ResumeDocument, ResumeEntry, ResumeSection } from "../types/resume";
import { uid } from "../types/resume";
import { DEFAULT_SETTINGS } from "../data/presets";

function stripLatex(input: string): string {
  return input
    .replace(/\\href\{([^}]*)\}\{([^}]*)\}/g, "$2")
    .replace(/\\textbf\{([^}]*)\}/g, "$1")
    .replace(/\\textit\{([^}]*)\}/g, "$1")
    .replace(/\\emph\{([^}]*)\}/g, "$1")
    .replace(/\\texttt\{([^}]*)\}/g, "$1")
    .replace(/\\small\{([^}]*)\}/g, "$1")
    .replace(/\\%/g, "%")
    .replace(/\\&/g, "&")
    .replace(/\\_/g, "_")
    .replace(/--/g, "–")
    .replace(/\\fa[A-Za-z*]+/g, "")
    .replace(/\\hspace\{[^}]*\}/g, " ")
    .replace(/\\vspace\{[^}]*\}/g, "")
    .replace(/\$\\|\$/g, "|")
    .replace(/\$\|\$/g, "|")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parses pasted JSON, LaTeX, Markdown, or plain text resume into an editable ResumeDocument.
 */
export function importResumeFromRaw(raw: string, fallbackName = "Imported Resume"): ResumeDocument {
  const trimmed = raw.trim();

  // 1. Direct JSON import
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<ResumeDocument>;
      if (parsed.header && Array.isArray(parsed.sections)) {
        return {
          id: uid("doc"),
          name: parsed.name || fallbackName,
          updatedAt: new Date().toISOString(),
          header: parsed.header,
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
          sections: parsed.sections,
        };
      }
    } catch {
      // Fall through to text/LaTeX parser
    }
  }

  // 2. LaTeX resume parser
  if (trimmed.includes("\\documentclass") || trimmed.includes("\\section{")) {
    const nameMatch = trimmed.match(/\\fontsize\{2[0-9.]+pt\}[^}]*\}\\selectfont\s*([^}]+)\}/);
    const fullName = nameMatch ? stripLatex(nameMatch[1]) : "Imported Resume";
    const emailMatch = trimmed.match(/mailto:([^\s}]+)/);
    const githubMatch = trimmed.match(/https?:\/\/github\.com\/[^\s}]+/);
    const linkedinMatch = trimmed.match(/https?:\/\/(?:www\.)?linkedin\.com\/[^\s}]+/);

    const contactRow = [];
    if (emailMatch) contactRow.push({ id: uid("c"), label: emailMatch[1], href: `mailto:${emailMatch[1]}` });
    if (githubMatch) contactRow.push({ id: uid("c"), label: githubMatch[0].replace(/^https?:\/\//, ""), href: githubMatch[0] });
    if (linkedinMatch) contactRow.push({ id: uid("c"), label: "LinkedIn", href: linkedinMatch[0] });

    const sections: ResumeSection[] = [];
    const parts = trimmed.split(/\\section\{([^}]+)\}/g);
    for (let i = 1; i < parts.length; i += 2) {
      const secTitle = stripLatex(parts[i]);
      const body = parts[i + 1] || "";

      if (/skill/i.test(secTitle)) {
        const skills = [];
        const skillRe = /\\textbf\{([^}]+)\}\s*([^\n\\]+)/g;
        let m: RegExpExecArray | null;
        while ((m = skillRe.exec(body)) !== null) {
          skills.push({
            id: uid("sk"),
            label: stripLatex(m[1]).replace(/:$/, ""),
            value: stripLatex(m[2]),
          });
        }
        sections.push({
          id: uid("sec"),
          title: secTitle,
          kind: "skills",
          visible: true,
          skills: skills.length ? skills : [{ id: uid("sk"), label: "Skills", value: stripLatex(body).slice(0, 200) }],
        });
        continue;
      }

      const entries: ResumeEntry[] = [];
      const subRe = /\\resumeSubheading\s*\{([^}]*)\}\s*\{([^}]*)\}\s*\{([^}]*)\}\s*\{([^}]*)\}([\s\S]*?)(?=\\resumeSubheading|\\resumeSubHeadingListEnd|$)/g;
      let sm: RegExpExecArray | null;
      while ((sm = subRe.exec(body)) !== null) {
        const bullets = [];
        const bRe = /\\resumeItem\{([\s\S]*?)\}/g;
        let bm: RegExpExecArray | null;
        while ((bm = bRe.exec(sm[5])) !== null) {
          const t = stripLatex(bm[1]);
          if (t) bullets.push({ id: uid("b"), text: t });
        }
        entries.push({
          id: uid("e"),
          title: stripLatex(sm[1]),
          rightTop: stripLatex(sm[2]),
          subtitle: stripLatex(sm[3]),
          subtitleRight: stripLatex(sm[4]) || undefined,
          bullets,
        });
      }

      if (entries.length === 0) {
        const projRe = /\\resumeProjectHeading\{([\s\S]*?)\}([\s\S]*?)(?=\\resumeProjectHeading|\\resumeSubHeadingListEnd|$)/g;
        let pm: RegExpExecArray | null;
        while ((pm = projRe.exec(body)) !== null) {
          const headingText = stripLatex(pm[1]);
          const [pTitle, ...rest] = headingText.split("|");
          const bullets = [];
          const bRe = /\\resumeItem\{([\s\S]*?)\}/g;
          let bm: RegExpExecArray | null;
          while ((bm = bRe.exec(pm[2])) !== null) {
            const t = stripLatex(bm[1]);
            if (t) bullets.push({ id: uid("b"), text: t });
          }
          entries.push({
            id: uid("p"),
            title: (pTitle || "Project").trim(),
            rightTop: "",
            subtitle: rest.join(" | ").trim(),
            bullets,
          });
        }
      }

      sections.push({
        id: uid("sec"),
        title: secTitle,
        kind: entries.length ? "entries" : "text",
        visible: true,
        entries: entries.length ? entries : undefined,
        text: entries.length ? undefined : stripLatex(body),
      });
    }

    return {
      id: uid("doc"),
      name: `${fullName} (Imported LaTeX)`,
      updatedAt: new Date().toISOString(),
      settings: { ...DEFAULT_SETTINGS },
      header: {
        fullName,
        headline: "",
        alignment: "center",
        contactRows: contactRow.length ? [contactRow] : [[{ id: uid("c"), label: "email@example.com" }]],
      },
      sections: sections.length
        ? sections
        : [{ id: uid("sec"), title: "Summary", kind: "text", visible: true, text: stripLatex(trimmed) }],
    };
  }

  // 3. Markdown / Plain-text parser
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const fullName = (lines[0] || "Your Name").replace(/^#+\s*/, "");
  const sections: ResumeSection[] = [];
  let current: ResumeSection | null = null;

  const headingKeywords = /^(summary|profile|about|skills|technical skills|experience|work experience|projects|products|education|publications|awards|certifications)$/i;

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const cleanHeading = line.replace(/^#+\s*/, "").replace(/:$/, "");
    if (line.startsWith("##") || headingKeywords.test(cleanHeading)) {
      const isSkills = /skill/i.test(cleanHeading);
      const isSummary = /summary|profile|about/i.test(cleanHeading);
      current = {
        id: uid("sec"),
        title: cleanHeading,
        kind: isSummary ? "text" : isSkills ? "skills" : "entries",
        visible: true,
        text: isSummary ? "" : undefined,
        skills: isSkills ? [] : undefined,
        entries: !isSummary && !isSkills ? [] : undefined,
      };
      sections.push(current);
      continue;
    }

    if (!current) {
      current = { id: uid("sec"), title: "Summary", kind: "text", visible: true, text: line };
      sections.push(current);
      continue;
    }

    if (current.kind === "text") {
      current.text = current.text ? `${current.text} ${line}` : line;
    } else if (current.kind === "skills") {
      const [label, ...rest] = line.replace(/^[-•*]\s*/, "").split(":");
      current.skills!.push({
        id: uid("sk"),
        label: rest.length ? label.trim() : "Skills",
        value: rest.length ? rest.join(":").trim() : label.trim(),
      });
    } else {
      const isBullet = /^[-•*]\s+/.test(line);
      if (isBullet && current.entries!.length > 0) {
        current.entries![current.entries!.length - 1].bullets.push({
          id: uid("b"),
          text: line.replace(/^[-•*]\s+/, ""),
        });
      } else {
        const parts = line.replace(/^###\s*/, "").split(/\s+[|–—]\s+/);
        current.entries!.push({
          id: uid("e"),
          title: parts[0] || line,
          rightTop: parts[1] || "",
          subtitle: parts[2] || "",
          bullets: [],
        });
      }
    }
  }

  return {
    id: uid("doc"),
    name: `${fullName} (Imported)`,
    updatedAt: new Date().toISOString(),
    settings: { ...DEFAULT_SETTINGS },
    header: {
      fullName,
      headline: "",
      alignment: "center",
      contactRows: [[{ id: uid("c"), label: "email@example.com", href: "mailto:email@example.com" }]],
    },
    sections: sections.length
      ? sections
      : [{ id: uid("sec"), title: "Summary", kind: "text", visible: true, text: trimmed }],
  };
}
