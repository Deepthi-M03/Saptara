// Minimal, dependency-free e-mail (RFC 5322 / MIME) parsing and composing for the support mailbox.
// Handles folded headers, RFC 2047 encoded words, RFC 2231 file names, multipart (nested),
// base64 / quoted-printable and common charsets (anything the runtime's TextDecoder knows).

export interface Address { name: string; address: string }
export interface Attachment { filename: string; contentType: string; size: number; content: Buffer }
export interface ParsedMail {
  headers: Map<string, string[]>;
  messageId: string | null; inReplyTo: string | null; references: string[];
  from: Address | null; replyTo: Address | null; to: Address[]; cc: Address[];
  subject: string; date: Date | null;
  text: string | null; html: string | null; attachments: Attachment[];
}

function decodeCharset(buf: Buffer, charset: string | undefined): string {
  const cs = (charset ?? "utf-8").trim().toLowerCase().replace(/^"|"$/g, "");
  try { return new TextDecoder(cs === "utf8" ? "utf-8" : cs).decode(buf); } catch { return new TextDecoder("utf-8").decode(buf); }
}
export function decodeQP(s: string, header = false): Buffer {
  if (header) s = s.replace(/_/g, " ");
  s = s.replace(/=\r?\n/g, "");
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch === "=" && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) { out.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; }
    else { const b = Buffer.from(ch, "utf8"); for (const x of b) out.push(x); }
  }
  return Buffer.from(out);
}
/** "=?utf-8?B?...?=" words in headers. Adjacent encoded words are joined without the space between them. */
export function decodeWords(v: string): string {
  return v.replace(/(=\?[^?]+\?[bBqQ]\?[^?]*\?=)\s+(?==\?[^?]+\?[bBqQ]\?)/g, "$1")
    .replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_m, cs: string, enc: string, txt: string) => {
      const buf = enc.toUpperCase() === "B" ? Buffer.from(txt, "base64") : decodeQP(txt, true);
      return decodeCharset(buf, cs.split("*")[0]);
    });
}
function parseHeaders(raw: string): Map<string, string[]> {
  const h = new Map<string, string[]>();
  const unfolded = raw.replace(/\r?\n[ \t]+/g, " ");
  for (const line of unfolded.split(/\r?\n/)) {
    const i = line.indexOf(":"); if (i <= 0) continue;
    const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
    h.set(k, [...(h.get(k) ?? []), v]);
  }
  return h;
}
/** "%E0%AE%9C" → raw bytes (RFC 2231 extended values). */
function pctBytes(s: string): Buffer {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "%" && /^[0-9a-fA-F]{2}$/.test(s.slice(i + 1, i + 3))) { out.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; }
    else for (const b of Buffer.from(s[i]!, "utf8")) out.push(b);
  }
  return Buffer.from(out);
}
/** Content-Type / Content-Disposition value + parameters (incl. RFC 2231 name*=utf-8''...). */
export function parseParams(v: string): { value: string; params: Record<string, string> } {
  const parts: string[] = []; let cur = "", q = false;
  for (const ch of v) { if (ch === '"') q = !q; if (ch === ";" && !q) { parts.push(cur); cur = ""; } else cur += ch; }
  parts.push(cur);
  const params: Record<string, string> = {};
  const cont: Record<string, string[]> = {};
  for (const p of parts.slice(1)) {
    const i = p.indexOf("="); if (i < 0) continue;
    const k = p.slice(0, i).trim().toLowerCase(); let val = p.slice(i + 1).trim().replace(/^"(.*)"$/s, "$1");
    const m = /^(.+?)\*(\d+)?\*?$/.exec(k);
    if (m) {
      if (k.endsWith("*")) { const e = /^([^']*)'[^']*'(.*)$/.exec(val); val = e ? decodeCharset(pctBytes(e[2]!), e[1] || "utf-8") : decodeCharset(pctBytes(val), "utf-8"); }
      (cont[m[1]!] ??= [])[Number(m[2] ?? 0)] = val;
    } else params[k] = decodeWords(val);
  }
  for (const [k, arr] of Object.entries(cont)) params[k] = arr.join("");
  return { value: parts[0]!.trim().toLowerCase(), params };
}
export function parseAddressList(v: string | undefined): Address[] {
  if (!v) return [];
  const out: Address[] = []; let cur = "", q = false, angle = 0;
  const push = () => {
    const s = decodeWords(cur.trim()); cur = ""; if (!s) return;
    const m = /^(.*)<([^>]+)>\s*$/.exec(s);
    if (m) out.push({ name: m[1]!.trim().replace(/^"(.*)"$/, "$1").trim(), address: m[2]!.trim().toLowerCase() });
    else if (s.includes("@")) out.push({ name: "", address: s.replace(/[<>]/g, "").trim().toLowerCase() });
  };
  for (const ch of v) {
    if (ch === '"') q = !q; if (!q && ch === "<") angle++; if (!q && ch === ">") angle--;
    if (ch === "," && !q && angle <= 0) push(); else cur += ch;
  }
  push();
  return out;
}
const msgIds = (v: string | undefined) => (v ?? "").match(/<[^<>\s]+>/g) ?? [];

function decodeBody(raw: Buffer, enc: string | undefined): Buffer {
  const e = (enc ?? "7bit").trim().toLowerCase();
  if (e === "base64") return Buffer.from(raw.toString("latin1").replace(/[^A-Za-z0-9+/=]/g, ""), "base64");
  if (e === "quoted-printable") return decodeQP(raw.toString("latin1"));
  return raw;
}
function splitHead(buf: Buffer): [string, Buffer] {
  let i = buf.indexOf("\r\n\r\n"), skip = 4;
  const j = buf.indexOf("\n\n"); if (i < 0 || (j >= 0 && j < i)) { i = j; skip = 2; }
  if (i < 0) return [buf.toString("latin1"), Buffer.alloc(0)];
  return [buf.subarray(0, i).toString("latin1"), buf.subarray(i + skip)];
}

function walk(buf: Buffer, acc: { text: string[]; html: string[]; attachments: Attachment[] }, depth = 0) {
  const [head, body] = splitHead(buf);
  const h = parseHeaders(head);
  const ct = parseParams(h.get("content-type")?.[0] ?? "text/plain; charset=us-ascii");
  const disp = h.get("content-disposition")?.[0] ? parseParams(h.get("content-disposition")![0]!) : null;
  if (ct.value.startsWith("multipart/") && ct.params.boundary && depth < 10) {
    const b = Buffer.from("--" + ct.params.boundary);
    let pos = body.indexOf(b);
    while (pos >= 0) {
      const start = body.indexOf("\n", pos) + 1; if (start <= 0) break;
      if (body.subarray(pos + b.length, pos + b.length + 2).toString() === "--") break;
      let next = body.indexOf(b, start); if (next < 0) next = body.length;
      let end = next; if (body[end - 1] === 0x0a) end--; if (body[end - 1] === 0x0d) end--;
      walk(body.subarray(start, end), acc, depth + 1);
      pos = next < body.length ? next : -1;
    }
    return;
  }
  const data = decodeBody(body, h.get("content-transfer-encoding")?.[0]);
  const filename = disp?.params.filename ?? ct.params.name;
  const isAttach = disp?.value === "attachment" || (!!filename && !ct.value.startsWith("text/"));
  if (ct.value === "message/rfc822" && !isAttach) { walk(data, acc, depth + 1); return; }
  if (!isAttach && ct.value === "text/plain") acc.text.push(decodeCharset(data, ct.params.charset));
  else if (!isAttach && ct.value === "text/html") acc.html.push(decodeCharset(data, ct.params.charset));
  else acc.attachments.push({ filename: (filename ?? "attachment").replace(/[\r\n"\\/]/g, "_").slice(0, 150), contentType: ct.value, size: data.length, content: data });
}

export function parseMail(raw: Buffer): ParsedMail {
  const [head] = splitHead(raw);
  const h = parseHeaders(head);
  const g = (k: string) => h.get(k)?.[0];
  const acc = { text: [] as string[], html: [] as string[], attachments: [] as Attachment[] };
  walk(raw, acc);
  const date = g("date") ? new Date(g("date")!) : null;
  return {
    headers: h,
    messageId: msgIds(g("message-id"))[0] ?? null,
    inReplyTo: msgIds(g("in-reply-to"))[0] ?? null,
    references: msgIds(g("references")),
    from: parseAddressList(g("from"))[0] ?? null,
    replyTo: parseAddressList(g("reply-to"))[0] ?? null,
    to: parseAddressList(h.get("to")?.join(", ")), cc: parseAddressList(h.get("cc")?.join(", ")),
    subject: decodeWords(g("subject") ?? "").trim(),
    date: date && !isNaN(+date) ? date : null,
    text: acc.text.length ? acc.text.join("\n\n") : null,
    html: acc.html.length ? acc.html.join("<hr>") : null,
    attachments: acc.attachments,
  };
}

/** Plain-text view of an HTML body (for snippets and for mails without a text part). */
export function htmlToText(html: string): string {
  return html.replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

// ───────── composing ─────────
const needsEncoding = (s: string) => /[^\x20-\x7e]/.test(s);
export const encodeWord = (s: string) => needsEncoding(s) ? `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=` : s;
export const formatAddress = (a: Address) => a.name ? `${needsEncoding(a.name) ? encodeWord(a.name) : `"${a.name.replace(/["\\]/g, "")}"`} <${a.address}>` : `<${a.address}>`;
const SAFE_ADDR = /^[^\s<>",;:()\\[\]]+@[^\s<>",;:()\\[\]]+\.[^\s<>",;:()\\[\]]+$/;
export const validAddress = (s: string) => SAFE_ADDR.test(s) && s.length <= 254;

export function composeMail(m: { from: Address; to: Address[]; cc?: Address[]; subject: string; text: string; messageId: string; inReplyTo?: string | null; references?: string[]; date?: Date }): Buffer {
  for (const a of [m.from, ...m.to, ...(m.cc ?? [])]) if (!validAddress(a.address)) throw new Error("invalid address " + a.address);
  const clean = (s: string) => s.replace(/[\r\n]+/g, " ");
  const lines = [
    `From: ${formatAddress(m.from)}`,
    `To: ${m.to.map(formatAddress).join(", ")}`,
    ...(m.cc?.length ? [`Cc: ${m.cc.map(formatAddress).join(", ")}`] : []),
    `Subject: ${encodeWord(clean(m.subject))}`,
    `Date: ${(m.date ?? new Date()).toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: ${m.messageId}`,
    ...(m.inReplyTo ? [`In-Reply-To: ${m.inReplyTo}`] : []),
    ...(m.references?.length ? [`References: ${m.references.join(" ")}`] : []),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
  ];
  const body = (Buffer.from(m.text.replace(/\r?\n/g, "\r\n"), "utf8").toString("base64").match(/.{1,76}/g) ?? []).join("\r\n");
  return Buffer.from(lines.join("\r\n") + "\r\n\r\n" + body + "\r\n", "utf8");
}
