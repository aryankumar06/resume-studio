# Resume Studio

A local-first resume editor, PDF parser, and ATS / AI-agent parseability auditor built with React, TypeScript, Vite, and `pdfjs-dist`.

## Features

- **Local Disk Auto-Save (`data/resumes.json`):** Resumes save atomically to a gitignored JSON file on your machine so your edits survive port changes, browser switches, and cache clears.
- **PDF Resume Importer (`resume.pdf`):** Drop any existing PDF to reconstruct editable sections, entries, bullets, and clickable URLs while preserving the document's font family, body font size, page margins, line spacing, alignment, and section headings.
- **ATS & AI-Agent Parseability Audit:** Scores both legacy ATS compatibility and AI-agent readability (single-column linear reading order, UTF-8 glyph hygiene, machine-readable dates and URLs, typography safety), flags buzzwords/filler, and includes a live Job Description keyword matcher plus an extracted-text preview showing what parsers read.
- **Drag-and-Drop Layout:** Reorder sections from either the sidebar grip handles or directly on the live paper preview, and reorder individual entries within sections.
- **Exact Print-Ready PDF Export:** One-click headless Chromium PDF download (`/api/export-pdf`) with selectable text, clickable links, and zero browser headers or footers, plus native print and JSON export.

## Quick Start

```bash
git clone https://github.com/aryankumar06/resume-studio.git
cd resume-studio
npm install
npm run dev
```

Open `http://127.0.0.1:5179` in your browser.

## Privacy

Personal resumes saved locally live inside `data/resumes.json`, which is listed in `.gitignore` so personal information is never tracked or pushed to git.

## License

MIT
