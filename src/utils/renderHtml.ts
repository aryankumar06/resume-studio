import type { FontFamilyId, ResumeDocument } from "../types/resume";

const FONT_STACKS: Record<FontFamilyId, string> = {
  helvetica: '"Helvetica", "Helvetica Neue", Arial, sans-serif',
  inter: '-apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif',
  georgia: 'Georgia, "Times New Roman", serif',
  garamond: '"EB Garamond", Garamond, "Palatino Linotype", Georgia, serif',
  mono: '"SF Mono", ui-monospace, Menlo, Monaco, Consolas, monospace',
};

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderLinkOrText(label: string, href?: string): string {
  const safeLabel = esc(label);
  if (!href || !href.trim()) return safeLabel;
  const trimmed = href.trim();
  const safeHref = /^(https?:|mailto:|tel:)/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return `<a href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer">${safeLabel}</a>`;
}

export function buildResumeCss(doc: ResumeDocument): string {
  const s = doc.settings;
  const fontStack = FONT_STACKS[s.fontFamily] || FONT_STACKS.helvetica;
  const isSlate = s.theme === "slate-accent";
  const isEditorial = s.theme === "editorial-serif";
  const isLeft = doc.header.alignment === "left" || s.theme === "minimal-left";

  const ink = "#0b0b0b";
  const muted = isSlate ? "#3f4c5c" : "#1f1f1f";
  const accent = isSlate ? "#1a4b7c" : "#000000";
  const linkColor = isSlate ? "#1a4b7c" : "#000000";
  const ruleColor = isSlate ? "#1a4b7c" : "#000000";
  const effectiveFont = isEditorial ? FONT_STACKS.georgia : fontStack;

  return `
    @page {
      size: ${s.paperSize === "a4" ? "A4" : "letter"};
      margin: ${s.marginIn}in;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      font-family: ${effectiveFont};
      font-size: ${s.fontSizePt}pt;
      line-height: ${s.lineHeight};
      color: ${ink};
      background: #ffffff;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
    }
    a { color: ${linkColor}; text-decoration: none; }
    .rs-header {
      text-align: ${isLeft ? "left" : "center"};
      margin-bottom: ${Math.max(6, s.sectionGapPt)}pt;
      ${isLeft ? `border-bottom: 1.2pt solid ${ruleColor}; padding-bottom: 6pt;` : ""}
    }
    .rs-name {
      font-size: ${Math.round(s.fontSizePt * 2.2)}pt;
      font-weight: 700;
      letter-spacing: -0.015em;
      line-height: 1.06;
      color: ${ink};
      margin-bottom: 2.2pt;
    }
    .rs-headline {
      font-size: ${+(s.fontSizePt - 0.3).toFixed(1)}pt;
      font-weight: ${isSlate ? 700 : 400};
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: ${accent};
      margin-bottom: 3pt;
    }
    .rs-contact-row {
      font-size: ${Math.max(8.5, +(s.fontSizePt - 1.1).toFixed(1))}pt;
      line-height: 1.26;
      color: ${muted};
    }
    .rs-sep { margin: 0 4pt; color: #666666; }
    .rs-section {
      margin-bottom: ${s.sectionGapPt}pt;
    }
    .rs-section:last-child { margin-bottom: 0; }
    .rs-section-title {
      font-size: ${+(s.fontSizePt + 0.5).toFixed(1)}pt;
      font-weight: 700;
      color: ${accent};
      text-transform: ${s.uppercaseSections ? "uppercase" : "none"};
      letter-spacing: ${s.uppercaseSections ? "0.07em" : "0"};
      border-bottom: 0.75pt solid ${ruleColor};
      padding-bottom: 1.5pt;
      margin-bottom: ${Math.max(3.5, +(s.entryGapPt * 0.65).toFixed(1))}pt;
      break-after: avoid;
      page-break-after: avoid;
    }
    .rs-summary {
      font-size: ${s.fontSizePt}pt;
      line-height: ${s.lineHeight};
      color: ${ink};
    }
    .rs-skills {
      display: flex;
      flex-direction: column;
      gap: 1.6pt;
    }
    .rs-skill-row {
      font-size: ${s.fontSizePt}pt;
      line-height: ${s.lineHeight};
      color: ${ink};
    }
    .rs-skill-label { font-weight: 700; }
    .rs-entry {
      margin-bottom: ${s.entryGapPt}pt;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .rs-entry:last-child { margin-bottom: 0; }
    .rs-row-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8pt;
    }
    .rs-entry-title {
      font-size: ${s.fontSizePt}pt;
      font-weight: 700;
      color: ${ink};
    }
    .rs-entry-right {
      font-size: ${+(s.fontSizePt - 0.3).toFixed(1)}pt;
      font-weight: 700;
      color: ${ink};
      white-space: nowrap;
      flex-shrink: 0;
    }
    .rs-row-sub {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8pt;
      margin-top: 0.5pt;
      margin-bottom: 2pt;
    }
    .rs-entry-sub {
      font-size: ${+(s.fontSizePt - 0.3).toFixed(1)}pt;
      font-style: italic;
      color: ${muted};
    }
    .rs-entry-sub-right {
      font-size: ${+(s.fontSizePt - 0.7).toFixed(1)}pt;
      font-style: italic;
      color: ${muted};
      white-space: nowrap;
      flex-shrink: 0;
    }
    ul.rs-bullets {
      list-style: none;
      padding-left: 12pt;
    }
    ul.rs-bullets li {
      position: relative;
      font-size: ${s.fontSizePt}pt;
      line-height: ${s.lineHeight};
      margin-bottom: ${Math.max(1.3, +(s.entryGapPt * 0.28).toFixed(1))}pt;
      color: ${ink};
    }
    ul.rs-bullets li:last-child { margin-bottom: 0; }
    ul.rs-bullets li::before {
      content: "•";
      position: absolute;
      left: -10pt;
      top: 0;
      color: ${ink};
      font-weight: 700;
    }
  `;
}

export function buildResumeBodyHtml(doc: ResumeDocument): string {
  const contactHtml = doc.header.contactRows
    .filter((row) => row.some((c) => c.label.trim()))
    .map((row) => {
      const items = row
        .filter((c) => c.label.trim())
        .map((c) => renderLinkOrText(c.label.trim(), c.href))
        .join('<span class="rs-sep">|</span>');
      return `<div class="rs-contact-row">${items}</div>`;
    })
    .join("");

  const headerHtml = `
    <header class="rs-header" data-section-id="__header__">
      <div class="rs-name">${esc(doc.header.fullName)}</div>
      ${doc.header.headline.trim() ? `<div class="rs-headline">${esc(doc.header.headline)}</div>` : ""}
      ${contactHtml}
    </header>
  `;

  const sectionsHtml = doc.sections
    .filter((sec) => sec.visible)
    .map((sec) => {
      let inner = "";
      if (sec.kind === "text") {
        inner = `<p class="rs-summary">${esc(sec.text || "")}</p>`;
      } else if (sec.kind === "skills") {
        const rows = (sec.skills || [])
          .filter((r) => r.label.trim() || r.value.trim())
          .map(
            (r) =>
              `<div class="rs-skill-row">${
                r.label.trim() ? `<span class="rs-skill-label">${esc(r.label.trim())}:</span> ` : ""
              }${esc(r.value)}</div>`
          )
          .join("");
        inner = `<div class="rs-skills">${rows}</div>`;
      } else if (sec.kind === "entries") {
        inner = (sec.entries || [])
          .map((e) => {
            const hasSub = Boolean(e.subtitle.trim() || e.subtitleRight?.trim());
            const bulletsHtml = e.bullets.filter((b) => b.text.trim()).length
              ? `<ul class="rs-bullets">${e.bullets
                  .filter((b) => b.text.trim())
                  .map((b) => `<li>${esc(b.text)}</li>`)
                  .join("")}</ul>`
              : "";
            return `
              <div class="rs-entry">
                <div class="rs-row-top">
                  <div class="rs-entry-title">${renderLinkOrText(e.title, e.titleUrl)}</div>
                  ${e.rightTop.trim() ? `<div class="rs-entry-right">${renderLinkOrText(e.rightTop, e.rightTopUrl)}</div>` : ""}
                </div>
                ${
                  hasSub
                    ? `<div class="rs-row-sub"${bulletsHtml ? "" : ' style="margin-bottom:0;"'}>
                        <div class="rs-entry-sub">${esc(e.subtitle)}</div>
                        ${
                          e.subtitleRight?.trim()
                            ? `<div class="rs-entry-sub-right">${renderLinkOrText(e.subtitleRight, e.subtitleRightUrl)}</div>`
                            : ""
                        }
                      </div>`
                    : ""
                }
                ${bulletsHtml}
              </div>
            `;
          })
          .join("");
      }

      return `
        <section class="rs-section" data-section-id="${esc(sec.id)}">
          <h2 class="rs-section-title">${esc(sec.title)}</h2>
          ${inner}
        </section>
      `;
    })
    .join("");

  return `${headerHtml}${sectionsHtml}`;
}

export function buildStandaloneResumeHtml(doc: ResumeDocument): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${esc(doc.header.fullName || doc.name)} — Resume</title>
  <style>${buildResumeCss(doc)}</style>
</head>
<body>
  ${buildResumeBodyHtml(doc)}
</body>
</html>`;
}
