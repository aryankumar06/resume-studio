import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const CHROMIUM_CANDIDATES = [
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Arc.app/Contents/MacOS/Arc",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];

function findBrowserBinary(): string | null {
  for (const bin of CHROMIUM_CANDIDATES) {
    if (existsSync(bin)) return bin;
  }
  return null;
}

function readRequestBody(req: NodeJS.ReadableStream, maxBytes = 15 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolveBuf, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Request payload too large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolveBuf(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function resumeStudioApiPlugin(): Plugin {
  const dataFile = resolve(process.cwd(), "data/resumes.json");

  return {
    name: "resume-studio-local-api",
    configureServer(server) {
      /* ---------- LOCAL DISK PERSISTENCE (/api/resumes) ---------- */
      server.middlewares.use("/api/resumes", async (req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");

        if (req.method === "GET") {
          try {
            if (!existsSync(dataFile)) {
              res.statusCode = 200;
              res.end(JSON.stringify({ exists: false, docs: null, activeId: null }));
              return;
            }
            const raw = await readFile(dataFile, "utf-8");
            const parsed = JSON.parse(raw);
            res.statusCode = 200;
            res.end(JSON.stringify({ exists: true, ...parsed }));
          } catch (err) {
            res.statusCode = 500;
            res.end(
              JSON.stringify({
                error: err instanceof Error ? err.message : "Failed to read local resumes",
              })
            );
          }
          return;
        }

        if (req.method === "POST") {
          try {
            const buf = await readRequestBody(req);
            const payload = JSON.parse(buf.toString("utf-8")) as {
              docs?: unknown[];
              activeId?: string;
            };
            if (!Array.isArray(payload.docs)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: "Expected docs array" }));
              return;
            }
            await mkdir(dirname(dataFile), { recursive: true });
            const tmpPath = `${dataFile}.${Date.now()}.tmp`;
            await writeFile(
              tmpPath,
              JSON.stringify({ activeId: payload.activeId || null, docs: payload.docs }, null, 2),
              "utf-8"
            );
            await rename(tmpPath, dataFile);
            res.statusCode = 200;
            res.end(JSON.stringify({ ok: true, savedAt: new Date().toISOString(), path: "data/resumes.json" }));
          } catch (err) {
            res.statusCode = 500;
            res.end(
              JSON.stringify({
                error: err instanceof Error ? err.message : "Failed to save local resumes",
              })
            );
          }
          return;
        }

        res.statusCode = 405;
        res.end(JSON.stringify({ error: "Method Not Allowed" }));
      });

      /* ---------- HEADLESS VECTOR PDF EXPORT (/api/export-pdf) ---------- */
      server.middlewares.use("/api/export-pdf", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("Method Not Allowed");
          return;
        }

        const browserBin = findBrowserBinary();
        if (!browserBin) {
          res.statusCode = 501;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              error: "No local Chromium browser found for headless export. Use Print to PDF instead.",
            })
          );
          return;
        }

        let workDir = "";
        try {
          const buf = await readRequestBody(req);
          const payload = JSON.parse(buf.toString("utf-8")) as {
            html?: string;
            filename?: string;
          };
          if (!payload.html || typeof payload.html !== "string") {
            res.statusCode = 400;
            res.end("Missing html payload");
            return;
          }

          workDir = await mkdtemp(join(tmpdir(), "resume-studio-"));
          const htmlPath = join(workDir, "resume.html");
          const pdfPath = join(workDir, "resume.pdf");
          await writeFile(htmlPath, payload.html, "utf-8");

          await new Promise<void>((resolveExec, rejectExec) => {
            execFile(
              browserBin,
              [
                "--headless=new",
                "--disable-gpu",
                "--no-pdf-header-footer",
                `--print-to-pdf=${pdfPath}`,
                `file://${htmlPath}`,
              ],
              { timeout: 20000 },
              (err) => {
                if (err) rejectExec(err);
                else resolveExec();
              }
            );
          });

          const pdfBuffer = await readFile(pdfPath);
          const safeName =
            (payload.filename || "resume")
              .replace(/[^a-zA-Z0-9._-]+/g, "_")
              .replace(/^_+|_+$/g, "") || "resume";

          res.statusCode = 200;
          res.setHeader("Content-Type", "application/pdf");
          res.setHeader("Content-Disposition", `attachment; filename="${safeName}.pdf"`);
          res.end(pdfBuffer);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : "PDF export failed",
            })
          );
        } finally {
          if (workDir) {
            await rm(workDir, { recursive: true, force: true }).catch(() => {});
          }
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), resumeStudioApiPlugin()],
  server: {
    host: "127.0.0.1",
    port: 5179,
    strictPort: false,
  },
});
