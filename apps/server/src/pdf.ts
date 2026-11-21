// HTML → PDF using headless Chromium (via Playwright). Chromium shapes Tamil and Malayalam
// correctly, which simple PDF libraries do not. If Chromium is unavailable the caller serves
// the printable HTML instead (the browser's "Save as PDF" gives the same result).
let browserP: Promise<any> | null = null;

async function browser() {
  if (!browserP) {
    browserP = (async () => {
      const mod: any = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright").catch(() => null);
      if (!mod) return null;
      return mod.chromium.launch({ args: ["--no-sandbox", "--font-render-hinting=none"] }).catch(() => null);
    })();
  }
  return browserP;
}

export async function htmlToPdf(html: string): Promise<Buffer | null> {
  const b = await browser();
  if (!b) return null;
  const page = await b.newPage();
  try {
    await page.route("**/*", (r: any) => (r.request().url().startsWith("data:") ? r.continue() : r.abort())); // no network from reports
    await page.setContent(html, { waitUntil: "load" });
    return Buffer.from(await page.pdf({ format: "A4", printBackground: true, margin: { top: "16mm", bottom: "16mm", left: "14mm", right: "14mm" } }));
  } finally { await page.close(); }
}

export async function closePdf() { const b = await browserP; await b?.close(); browserP = null; }

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const REPORT_CSS = `
  *{box-sizing:border-box} body{font-family:"Noto Sans Tamil","Noto Sans Malayalam",Inter,"FreeSerif",Arial,sans-serif;color:#0E1126;margin:0;font-size:12px;line-height:1.5}
  h1{font-family:Lora,Georgia,serif;font-size:22px;margin:0} h2{font-family:Lora,Georgia,serif;font-size:15px;margin:18px 0 6px;color:#5B2C83}
  .brand{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #C8A15A;padding-bottom:8px;margin-bottom:12px}
  .muted{color:#5b6080} table{width:100%;border-collapse:collapse;margin:6px 0} th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #e6e1d3;vertical-align:top}
  th{background:#FBF7EE;font-weight:600} .ok{color:#1F7A55;font-weight:600} .mid{color:#B26A00;font-weight:600} .no{color:#B3261E;font-weight:600}
  .box{border:1px solid #e6e1d3;border-radius:8px;padding:10px 12px;margin:8px 0;background:#fffdf8} .score{font-size:28px;font-family:Lora,serif;color:#5B2C83}
  .disclaimer{font-size:10px;color:#5b6080;border-top:1px solid #e6e1d3;margin-top:16px;padding-top:8px}`;
