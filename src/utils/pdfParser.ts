import * as pdfjsLib from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import type {
  ContactItem,
  FontFamilyId,
  ResumeDocument,
  ResumeEntry,
  ResumeSection,
} from "../types/resume";
import { uid } from "../types/resume";
import { DEFAULT_SETTINGS } from "../data/presets";

if (typeof window !== "undefined") {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url
  ).toString();
}

export interface PdfParseDiagnostics {
  pageCount: number;
  extractedChars: number;
  detectedFontRaw: string;
  mappedFont: FontFamilyId;
  detectedFontSizePt: number;
  detectedMarginIn: number;
  detectedLineHeight: number;
  headerAlignment: "center" | "left";
  uppercaseHeadings: boolean;
  linkCount: number;
  brokenGlyphCount: number;
  isLikelyScannedImage: boolean;
  hasMultiColumnRisk: boolean;
  rawTextPreview: string;
}

export interface PdfImportResult {
  document: ResumeDocument;
  diagnostics: PdfParseDiagnostics;
}

interface PositionedSpan {
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  fontName: string;
  realFontName: string;
  isBold: boolean;
  isItalic: boolean;
  url?: string;
}

interface VisualLine {
  page: number;
  y: number;
  minX: number;
  maxX: number;
  fontSize: number;
  isBold: boolean;
  isItalic: boolean;
  hasRuleBelow: boolean;
  spans: PositionedSpan[];
  fullText: string;
  leftText: string;
  rightText: string;
  leftUrl?: string;
  rightUrl?: string;
}

const SECTION_HEADING_PATTERNS = [
  /^(summary|professional summary|profile|objective|about|about me|overview)$/i,
  /^(skills|technical skills|core skills|core competencies|tech stack|technologies|skills & tools)$/i,
  /^(experience|work experience|professional experience|employment|consulting experience|internships|industry experience)$/i,
  /^(projects|selected projects|key projects|personal projects|technical projects|products|open source|projects\s*&\s*open\s*source|products\s*&\s*open\s*source|ai\s*systems\s*&\s*open\s*source|open\s*source\s*&\s*projects)$/i,
  /^(education|academic background|academics)$/i,
  /^(publications|research|papers|certifications|certificates|awards|honors|achievements|leadership|volunteering|languages|patents|patents\s*&\s*publications)$/i,
];

function stripSubsetPrefix(rawFont: string): string {
  // Strip PDF 6-letter subset tag like "AAAAAA+Helvetica-Bold" -> "Helvetica-Bold"
  return rawFont.replace(/^[A-Z]{6}\+/, "").trim();
}

function mapFontFamily(rawFonts: string[]): { mapped: FontFamilyId; primary: string } {
  const cleaned = rawFonts.map(stripSubsetPrefix).filter(Boolean);
  const primaryBase = (cleaned[0] || "Helvetica").replace(/[-,](Bold|Oblique|Italic|Regular|Medium|Light|SemiBold|MT|PS).*$/i, "").trim() || "Helvetica";
  const joined = cleaned.join(" ").toLowerCase();

  if (/mono|courier|menlo|consolas|fira\s*code|jetbrains/.test(joined)) {
    return { mapped: "mono", primary: primaryBase };
  }
  if (/garamond|palatino|baskerville|ebgaramond/.test(joined)) {
    return { mapped: "garamond", primary: primaryBase };
  }
  if (/georgia|times|cambria|serif|cmr|lmroman/.test(joined) && !/sans/.test(joined)) {
    return { mapped: "georgia", primary: primaryBase };
  }
  if (/inter|lato|roboto|segoe|sfpro|open\s*sans|calibri|source\s*sans/.test(joined)) {
    return { mapped: "inter", primary: primaryBase };
  }
  return { mapped: "helvetica", primary: primaryBase };
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function roundStep(val: number, step: number): number {
  return Number((Math.round(val / step) * step).toFixed(2));
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function cleanBrokenIconArtifacts(text: string): { cleaned: string; removedCount: number } {
  const puaMatches = text.match(/[\uE000-\uF8FF\u200B-\u200D\uFEFF]/g) || [];
  let cleaned = text.replace(/[\uE000-\uF8FF\u200B-\u200D\uFEFF]/g, "").trim();
  const faArtifacts = cleaned.match(/(?:^|\s)[ƒï§€](?=\s)/g) || [];
  cleaned = cleaned.replace(/(^|\s)[ƒï§€](?=\s)/g, "$1").replace(/\s+/g, " ").trim();
  return { cleaned, removedCount: puaMatches.length + faArtifacts.length };
}

function isBulletLine(text: string): boolean {
  return /^[•◦▪▫–—\-*●○‣]\s+/.test(text.trim());
}

function stripBulletPrefix(text: string): string {
  return text.trim().replace(/^[•◦▪▫–—\-*●○‣]\s+/, "").trim();
}

function looksLikeContactLine(text: string): boolean {
  return /@|https?:\/\/|github\.com|linkedin\.com|\+\d|\|\s*.*\||·/i.test(text);
}

function looksLikeDateOrLink(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  return (
    /(19|20)\d{2}|present|current|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec/i.test(t) ||
    /github\.com|linkedin\.com|\.com|\.dev|\.io|\.in|https?:\/\//i.test(t) ||
    /remote|on-site|hybrid|india|usa|uk|canada|germany|singapore|san francisco|new york|london|berlin/i.test(t)
  );
}

function isSectionHeading(line: VisualLine, bodySize: number): boolean {
  const txt = line.fullText.trim().replace(/:$/, "");
  if (!txt || txt.length > 52 || isBulletLine(txt)) return false;
  if (line.rightText.trim().length > 0) return false;
  if (looksLikeContactLine(txt)) return false;

  // 1. Direct known heading match
  if (SECTION_HEADING_PATTERNS.some((re) => re.test(txt))) return true;

  // 2. Full-width horizontal divider rule directly below a short standalone heading!
  if (line.hasRuleBelow && txt.split(/\s+/).length <= 5 && !/[.?!]$/.test(txt)) {
    return true;
  }

  // 3. Bold uppercase short heading >= body font size
  const isAllCaps = txt === txt.toUpperCase() && /[A-Z]{3,}/.test(txt);
  if (line.isBold && isAllCaps && txt.split(/\s+/).length <= 4 && line.fontSize >= bodySize - 0.3) {
    return true;
  }

  // 4. Bold heading noticeably larger than body text (e.g. >= bodySize + 0.5pt) with <= 6 words
  if (
    line.isBold &&
    !line.isItalic &&
    line.fontSize >= bodySize + 0.5 &&
    txt.split(/\s+/).length <= 6 &&
    !/[.,;!?]$/.test(txt)
  ) {
    return true;
  }

  return false;
}

function extractHorizontalRules(
  opList: { fnArray: number[]; argsArray: unknown[] },
  pageWidth: number
): number[] {
  const OPS = pdfjsLib.OPS;
  let m = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  const mult = (a: number[], b: number[]) => [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
  const pt = (t: number[], x: number, y: number): [number, number] => [
    t[0] * x + t[2] * y + t[4],
    t[1] * x + t[3] * y + t[5],
  ];

  const ruleYs: number[] = [];
  const minRuleWidth = pageWidth * 0.5;

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i] as unknown[];
    if (fn === OPS.save) {
      stack.push([...m]);
    } else if (fn === OPS.restore) {
      m = stack.pop() || [1, 0, 0, 1, 0, 0];
    } else if (fn === OPS.transform && Array.isArray(args) && args.length === 6) {
      m = mult(m, args as number[]);
    } else if (fn === OPS.constructPath && Array.isArray(args)) {
      const bbox = args[2] as ArrayLike<number> | undefined;
      if (bbox && bbox.length === 4) {
        const p1 = pt(m, bbox[0], bbox[1]);
        const p2 = pt(m, bbox[2], bbox[3]);
        const w = Math.abs(p2[0] - p1[0]);
        const h = Math.abs(p2[1] - p1[1]);
        if (w >= minRuleWidth && h <= 3.5) {
          ruleYs.push((p1[1] + p2[1]) / 2);
        }
      }
    }
  }
  return ruleYs;
}

function parseContactLine(line: VisualLine): ContactItem[] {
  const items: ContactItem[] = [];
  const rawParts = line.fullText
    .split(/\s*[|·•]\s*/)
    .map((s) => cleanBrokenIconArtifacts(s).cleaned)
    .filter(Boolean);

  for (const part of rawParts) {
    const lowerPart = part.toLowerCase();
    const matchedSpan = line.spans.find(
      (sp) =>
        sp.url &&
        (lowerPart.includes(sp.text.trim().toLowerCase()) ||
          sp.text.trim().toLowerCase().includes(lowerPart))
    );
    let href = matchedSpan?.url;
    if (!href) {
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(part)) {
        href = `mailto:${part}`;
      } else if (
        /^(?:https?:\/\/)?(?:www\.)?(?:github\.com|linkedin\.com|x\.com|twitter\.com|[a-z0-9-]+\.(?:com|dev|io|work|in|org|ai))/i.test(
          part
        )
      ) {
        href = /^https?:\/\//i.test(part) ? part : `https://${part}`;
      }
    }
    items.push({ id: uid("c"), label: part, href });
  }
  return items;
}

export async function parseResumePdfBuffer(
  data: Uint8Array,
  filename = "resume.pdf"
): Promise<PdfImportResult> {
  const loadingTask = pdfjsLib.getDocument({ data, fontExtraProperties: true });
  const pdf = await loadingTask.promise;

  const allLines: VisualLine[] = [];
  const fontFamilyVotes: string[] = [];
  const bodyFontSizes: number[] = [];
  const bodyMinXs: number[] = [];
  let pageWidth = 612;
  let pageHeight = 792;
  let totalLinks = 0;
  let brokenGlyphCount = 0;
  let extractedChars = 0;
  let multiColumnSignalCount = 0;

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.0 });
    if (p === 1) {
      pageWidth = viewport.width;
      pageHeight = viewport.height;
    }

    // Load operator list first so commonObjs resolves true embedded font names AND we extract horizontal rules
    const [opList, textContent, annotations] = await Promise.all([
      page.getOperatorList(),
      page.getTextContent(),
      page.getAnnotations(),
    ]);

    const ruleYs = extractHorizontalRules(
      opList as unknown as { fnArray: number[]; argsArray: unknown[] },
      viewport.width
    );

    const linkRects: { rect: number[]; url: string }[] = [];
    for (const ann of annotations as Array<{ subtype?: string; url?: string; rect?: number[] }>) {
      if (ann.subtype === "Link" && ann.url && Array.isArray(ann.rect) && ann.rect.length === 4) {
        linkRects.push({ rect: ann.rect, url: ann.url });
        totalLinks += 1;
      }
    }

    const styles = (textContent.styles || {}) as Record<string, { fontFamily?: string }>;
    const resolvedFontCache = new Map<string, string>();
    const getRealFontName = (fontName: string): string => {
      if (resolvedFontCache.has(fontName)) return resolvedFontCache.get(fontName)!;
      let real = "";
      try {
        if (page.commonObjs.has(fontName)) {
          const fontObj = page.commonObjs.get(fontName) as { name?: string } | null;
          if (fontObj?.name) real = fontObj.name;
        }
      } catch {
        // Ignore font obj lookup failure
      }
      if (!real) real = styles[fontName]?.fontFamily || fontName;
      resolvedFontCache.set(fontName, real);
      return real;
    };

    const spans: PositionedSpan[] = [];

    for (const rawItem of textContent.items) {
      if (!("str" in rawItem)) continue;
      const item = rawItem as TextItem;
      if (!item.str || !item.str.trim()) continue;

      const { cleaned, removedCount } = cleanBrokenIconArtifacts(item.str);
      brokenGlyphCount += removedCount;
      if (!cleaned) continue;

      extractedChars += cleaned.length;
      const x = item.transform[4];
      const y = item.transform[5];
      const fontSize = Math.hypot(item.transform[0], item.transform[1]) || item.height || 10.5;
      const fontName = item.fontName || "";
      const realFontName = getRealFontName(fontName);
      const fontMeta = `${realFontName} ${fontName} ${styles[fontName]?.fontFamily || ""}`.toLowerCase();

      const isBold = /bold|semibold|demi|heavy|black|medi|\bbx\b/i.test(fontMeta);
      const isItalic = /italic|oblique|slant|\bit\b/i.test(fontMeta);

      if (realFontName) fontFamilyVotes.push(realFontName);

      const midX = x + (item.width || 0) / 2;
      const midY = y + fontSize * 0.4;
      const hitLink = linkRects.find(
        (lr) =>
          midX >= lr.rect[0] - 2 &&
          midX <= lr.rect[2] + 2 &&
          midY >= lr.rect[1] - 2 &&
          midY <= lr.rect[3] + 2
      );

      spans.push({
        text: cleaned,
        x,
        y,
        width: item.width || cleaned.length * fontSize * 0.5,
        fontSize,
        fontName,
        realFontName,
        isBold,
        isItalic,
        url: hitLink?.url,
      });
    }

    // Group spans into visual lines (within ±2.6pt Y tolerance)
    spans.sort((a, b) => b.y - a.y || a.x - b.x);
    const groups: PositionedSpan[][] = [];
    for (const sp of spans) {
      const existing = groups.find((g) => Math.abs(g[0].y - sp.y) <= 2.6);
      if (existing) existing.push(sp);
      else groups.push([sp]);
    }

    for (const group of groups) {
      group.sort((a, b) => a.x - b.x);

      let splitIdx = -1;
      let maxGap = 0;
      for (let i = 0; i < group.length - 1; i++) {
        const gap = group[i + 1].x - (group[i].x + group[i].width);
        if (gap > maxGap) {
          maxGap = gap;
          if (gap >= 42) splitIdx = i + 1;
        }
      }

      const joinSpans = (arr: PositionedSpan[]) => {
        let out = "";
        for (let i = 0; i < arr.length; i++) {
          if (i > 0) {
            const gap = arr[i].x - (arr[i - 1].x + arr[i - 1].width);
            if (gap > arr[i].fontSize * 0.16 && !out.endsWith(" ")) out += " ";
          }
          out += arr[i].text;
        }
        return out.replace(/\s+/g, " ").trim();
      };

      const leftSpans = splitIdx > 0 ? group.slice(0, splitIdx) : group;
      const rightSpans = splitIdx > 0 ? group.slice(splitIdx) : [];

      const leftText = joinSpans(leftSpans);
      const rightText = joinSpans(rightSpans);
      const fullText = rightText ? `${leftText}  ${rightText}` : leftText;

      if (
        rightText.length > 28 &&
        leftText.length > 28 &&
        !looksLikeDateOrLink(rightText) &&
        !fullText.includes("|")
      ) {
        multiColumnSignalCount += 1;
      }

      const minX = group[0].x;
      const last = group[group.length - 1];
      const maxX = last.x + last.width;
      const lineY = group[0].y;
      const lineFontSize = median(group.map((s) => s.fontSize));
      const boldChars = group.filter((s) => s.isBold).reduce((a, s) => a + s.text.length, 0);
      const italicChars = group.filter((s) => s.isItalic).reduce((a, s) => a + s.text.length, 0);
      const totalChars = Math.max(1, fullText.length);
      const hasRuleBelow = ruleYs.some((ry) => lineY - ry >= 0.5 && lineY - ry <= 12);

      allLines.push({
        page: p,
        y: lineY,
        minX,
        maxX,
        fontSize: lineFontSize,
        isBold: boldChars / totalChars >= 0.55,
        isItalic: italicChars / totalChars >= 0.55,
        hasRuleBelow,
        spans: group,
        fullText,
        leftText,
        rightText,
        leftUrl: leftSpans.find((s) => s.url)?.url,
        rightUrl: rightSpans.find((s) => s.url)?.url,
      });

      if (lineFontSize >= 8 && lineFontSize <= 13 && fullText.length >= 25) {
        bodyFontSizes.push(lineFontSize);
        if (!isBulletLine(fullText)) {
          bodyMinXs.push(minX);
        }
      }
    }
  }

  const isLikelyScannedImage = extractedChars < 60;
  const detectedBodySize = bodyFontSizes.length
    ? roundStep(clamp(median(bodyFontSizes), 9.0, 12.0), 0.25)
    : 10.5;
  const validMinXs = bodyMinXs.filter((x) => x >= 18 && x <= 90);
  const detectedMarginPt = validMinXs.length ? Math.min(...validMinXs) : 36;
  const detectedMarginIn = Number.isFinite(detectedMarginPt)
    ? roundStep(clamp(detectedMarginPt / 72, 0.35, 1.0), 0.05)
    : 0.5;

  // Estimate true line-height from wrapped body lines (excluding inter-bullet/entry gaps)
  const wrappedDeltas: number[] = [];
  const allCloseDeltas: number[] = [];
  for (let i = 1; i < allLines.length; i++) {
    const prev = allLines[i - 1];
    const cur = allLines[i];
    if (cur.page !== prev.page) continue;
    const dy = prev.y - cur.y;
    if (dy >= detectedBodySize * 1.0 && dy <= detectedBodySize * 1.55) {
      allCloseDeltas.push(dy);
      if (
        !cur.isBold &&
        !prev.isBold &&
        !isBulletLine(cur.fullText) &&
        Math.abs(cur.minX - prev.minX) <= 14
      ) {
        wrappedDeltas.push(dy);
      }
    }
  }
  const deltaSource = wrappedDeltas.length >= 3 ? wrappedDeltas : allCloseDeltas;
  const detectedLineHeight = deltaSource.length
    ? roundStep(clamp(median(deltaSource) / detectedBodySize, 1.08, 1.4), 0.02)
    : 1.22;

  const { mapped: mappedFont, primary: detectedFontRaw } = mapFontFamily(fontFamilyVotes);
  const paperSize = pageHeight / pageWidth > 1.35 ? "a4" : "letter";

  /* ---------- STRUCTURE EXTRACTION ---------- */
  let firstSectionIdx = allLines.findIndex(
    (line, idx) => idx > 0 && isSectionHeading(line, detectedBodySize)
  );
  if (firstSectionIdx === -1) {
    firstSectionIdx = Math.min(4, allLines.length);
  }

  const headerLines = allLines.slice(0, firstSectionIdx);
  const nameLine = headerLines[0];
  const fullName = nameLine ? nameLine.fullText : filename.replace(/\.pdf$/i, "");
  const nameCenter = nameLine ? (nameLine.minX + nameLine.maxX) / 2 : pageWidth / 2;
  const headerAlignment: "center" | "left" =
    Math.abs(nameCenter - pageWidth / 2) <= 48 ? "center" : "left";

  let headline = "";
  const contactRows: ContactItem[][] = [];

  for (let i = 1; i < headerLines.length; i++) {
    const hl = headerLines[i];
    const hasContactSignal =
      looksLikeContactLine(hl.fullText) || hl.spans.some((s) => Boolean(s.url));

    if (!hasContactSignal && !headline && hl.fullText.length <= 60) {
      headline = hl.fullText;
    } else {
      const rowItems = parseContactLine(hl);
      if (rowItems.length > 0) contactRows.push(rowItems);
    }
  }

  // Split remaining lines into sections preserving the user's exact heading text
  const sectionBlocks: { headingLine: VisualLine; lines: VisualLine[] }[] = [];
  for (let i = firstSectionIdx; i < allLines.length; i++) {
    const line = allLines[i];
    if (isSectionHeading(line, detectedBodySize)) {
      sectionBlocks.push({ headingLine: line, lines: [] });
    } else if (sectionBlocks.length > 0) {
      sectionBlocks[sectionBlocks.length - 1].lines.push(line);
    }
  }

  const uppercaseHeadingVotes = sectionBlocks.filter((b) => {
    const t = b.headingLine.fullText.trim();
    return t === t.toUpperCase() && /[A-Z]/.test(t);
  }).length;
  const uppercaseHeadings =
    sectionBlocks.length > 0 && uppercaseHeadingVotes >= sectionBlocks.length / 2;

  const sections: ResumeSection[] = sectionBlocks.map((block) => {
    const title = block.headingLine.fullText.trim().replace(/:$/, "");
    const lines = block.lines;

    // 1. Summary / Prose section
    if (/^(summary|professional summary|profile|objective|about|overview)/i.test(title)) {
      return {
        id: uid("sec"),
        title,
        kind: "text",
        visible: true,
        text: lines.map((l) => l.fullText).join(" ").replace(/\s+/g, " ").trim(),
      };
    }

    // 2. Skills section
    if (/skill|competenc|tech stack|technologies/i.test(title)) {
      const skills: { id: string; label: string; value: string }[] = [];
      for (const l of lines) {
        const clean = stripBulletPrefix(l.fullText);
        const colonIdx = clean.indexOf(":");
        if (colonIdx > 0 && colonIdx <= 34) {
          skills.push({
            id: uid("sk"),
            label: clean.slice(0, colonIdx).trim(),
            value: clean.slice(colonIdx + 1).trim(),
          });
        } else if (skills.length > 0) {
          skills[skills.length - 1].value = `${skills[skills.length - 1].value} ${clean}`.trim();
        } else {
          skills.push({ id: uid("sk"), label: "Skills", value: clean });
        }
      }
      return {
        id: uid("sec"),
        title,
        kind: "skills",
        visible: true,
        skills: skills.length ? skills : [{ id: uid("sk"), label: "Skills", value: "" }],
      };
    }

    // 3. Entries section (Experience, Projects & Open Source, Education, Awards, etc.)
    const entries: ResumeEntry[] = [];
    let currentEntry: ResumeEntry | null = null;

    for (let idx = 0; idx < lines.length; idx++) {
      const l = lines[idx];
      const txt = l.fullText.trim();

      if (isBulletLine(txt)) {
        if (!currentEntry) {
          currentEntry = { id: uid("e"), title, rightTop: "", subtitle: "", bullets: [] };
          entries.push(currentEntry);
        }
        currentEntry.bullets.push({ id: uid("b"), text: stripBulletPrefix(txt) });
        continue;
      }

      const prevLine = idx > 0 ? lines[idx - 1] : null;
      const dyFromPrev =
        prevLine && prevLine.page === l.page ? prevLine.y - l.y : detectedBodySize * 2;

      // Continuation of previous bullet line (must NOT be bold or italic header/subtitle)
      const isTightBulletContinuation =
        currentEntry &&
        currentEntry.bullets.length > 0 &&
        !l.isBold &&
        !l.isItalic &&
        !l.rightText &&
        dyFromPrev <= detectedBodySize * 1.55;

      if (isTightBulletContinuation && currentEntry) {
        const lastBullet = currentEntry.bullets[currentEntry.bullets.length - 1];
        lastBullet.text = `${lastBullet.text} ${txt}`.replace(/\s+/g, " ").trim();
        continue;
      }

      // Subtitle row immediately below a bold entry title: italic OR non-bold (never bold!)
      const isSubtitleRow =
        currentEntry &&
        currentEntry.bullets.length === 0 &&
        !currentEntry.subtitle &&
        !l.isBold &&
        (l.isItalic || dyFromPrev <= detectedBodySize * 1.75);

      if (isSubtitleRow && currentEntry) {
        currentEntry.subtitle = l.leftText;
        if (l.rightText) {
          currentEntry.subtitleRight = l.rightText;
          currentEntry.subtitleRightUrl = l.rightUrl;
        }
        continue;
      }

      // Inline "Title | Tech Stack" project heading pattern
      if (!l.rightText && txt.includes("|") && l.leftText.split("|").length === 2) {
        const [pTitle, pStack] = txt.split("|").map((s) => s.trim());
        currentEntry = {
          id: uid("e"),
          title: pTitle,
          titleUrl: l.leftUrl,
          rightTop: "",
          subtitle: pStack,
          bullets: [],
        };
        entries.push(currentEntry);
        continue;
      }

      // New entry title row
      currentEntry = {
        id: uid("e"),
        title: l.leftText,
        titleUrl: l.leftUrl,
        rightTop: l.rightText,
        rightTopUrl: l.rightUrl,
        subtitle: "",
        bullets: [],
      };
      entries.push(currentEntry);
    }

    if (entries.length === 0 && lines.length > 0) {
      return {
        id: uid("sec"),
        title,
        kind: "text",
        visible: true,
        text: lines.map((l) => l.fullText).join(" ").trim(),
      };
    }

    return {
      id: uid("sec"),
      title,
      kind: "entries",
      visible: true,
      entries,
    };
  });

  const doc: ResumeDocument = {
    id: uid("doc"),
    name: `${fullName} (Parsed PDF)`,
    updatedAt: new Date().toISOString(),
    header: {
      fullName,
      headline,
      alignment: headerAlignment,
      contactRows: contactRows.length
        ? contactRows
        : [[{ id: uid("c"), label: "email@example.com", href: "mailto:email@example.com" }]],
    },
    settings: {
      ...DEFAULT_SETTINGS,
      fontFamily: mappedFont,
      fontSizePt: detectedBodySize,
      lineHeight: detectedLineHeight,
      marginIn: detectedMarginIn,
      paperSize,
      uppercaseSections: uppercaseHeadings,
      theme: headerAlignment === "left" ? "minimal-left" : "classic-mono",
    },
    sections: sections.length
      ? sections
      : [
          {
            id: uid("sec"),
            title: "Imported Content",
            kind: "text",
            visible: true,
            text: allLines.map((l) => l.fullText).join("\n"),
          },
        ],
  };

  return {
    document: doc,
    diagnostics: {
      pageCount: pdf.numPages,
      extractedChars,
      detectedFontRaw,
      mappedFont,
      detectedFontSizePt: detectedBodySize,
      detectedMarginIn,
      detectedLineHeight,
      headerAlignment,
      uppercaseHeadings,
      linkCount: totalLinks,
      brokenGlyphCount,
      isLikelyScannedImage,
      hasMultiColumnRisk: multiColumnSignalCount >= 2,
      rawTextPreview: allLines
        .slice(0, 45)
        .map((l) => l.fullText)
        .join("\n"),
    },
  };
}

export async function parseResumePdf(file: File): Promise<PdfImportResult> {
  const arrayBuffer = await file.arrayBuffer();
  return parseResumePdfBuffer(new Uint8Array(arrayBuffer), file.name);
}
