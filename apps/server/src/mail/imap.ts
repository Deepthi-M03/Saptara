// A small IMAP4rev1 client: just what the support mailbox needs (LOGIN, SELECT, UID SEARCH,
// UID FETCH of whole messages, UID STORE \Seen, LOGOUT). Works with Gmail (imap.gmail.com:993,
// TLS, an App Password) and any standard IMAP server.
import net from "node:net";
import tls from "node:tls";

export interface ImapOpts { host: string; port: number; tls: boolean; user: string; password: string; timeoutMs?: number }
type Part = string | Buffer;
/** One server response line; literals ({n}) appear as Buffers between the string pieces. */
export interface ImapLine { parts: Part[]; text: string }

export class ImapClient {
  private sock!: net.Socket;
  private buf = Buffer.alloc(0);
  private waiters: (() => void)[] = [];
  private closed: Error | null = null;
  private tagN = 0;
  private o: ImapOpts;
  constructor(o: ImapOpts) { this.o = o; }

  async connect() {
    const timeout = this.o.timeoutMs ?? 20_000;
    this.sock = await new Promise<net.Socket>((res, rej) => {
      const s = this.o.tls ? tls.connect({ host: this.o.host, port: this.o.port, servername: this.o.host }) : net.connect({ host: this.o.host, port: this.o.port });
      s.once(this.o.tls ? "secureConnect" : "connect", () => res(s));
      s.once("error", rej);
    });
    this.sock.setTimeout(timeout, () => this.sock.destroy(new Error("IMAP timeout")));
    this.sock.on("data", (d: Buffer) => { this.buf = Buffer.concat([this.buf, d]); this.wake(); });
    this.sock.on("error", (e) => { this.closed = e; this.wake(); });
    this.sock.on("close", () => { this.closed ??= new Error("IMAP connection closed"); this.wake(); });
    const greet = await this.readLine();
    if (!/^\* (OK|PREAUTH)/i.test(greet.text)) throw new Error("IMAP greeting: " + greet.text);
    await this.cmd(`LOGIN ${quote(this.o.user)} ${quote(this.o.password)}`).catch((e) => { throw new Error("IMAP login failed: " + String(e.message).replace(this.o.password, "***")); });
  }
  private wake() { const w = this.waiters; this.waiters = []; w.forEach((f) => f()); }
  private async need(n: number) {
    while (this.buf.length < n) { if (this.closed) throw this.closed; await new Promise<void>((r) => this.waiters.push(r)); }
  }
  private async crlf(): Promise<number> {
    for (;;) { const i = this.buf.indexOf("\r\n"); if (i >= 0) return i; if (this.closed) throw this.closed; await new Promise<void>((r) => this.waiters.push(r)); }
  }
  /** Reads one logical response line, pulling in any literals it announces. */
  async readLine(): Promise<ImapLine> {
    const parts: Part[] = []; let text = "";
    for (;;) {
      const i = await this.crlf();
      const line = this.buf.subarray(0, i).toString("utf8"); this.buf = this.buf.subarray(i + 2);
      parts.push(line); text += line;
      const m = /\{(\d+)\+?\}$/.exec(line);
      if (!m) return { parts, text };
      const n = Number(m[1]); await this.need(n);
      parts.push(Buffer.from(this.buf.subarray(0, n))); this.buf = this.buf.subarray(n);
    }
  }
  /** Sends a tagged command; returns the untagged lines. Throws on NO/BAD. */
  async cmd(command: string): Promise<ImapLine[]> {
    const tag = "A" + (++this.tagN).toString().padStart(4, "0");
    this.sock.write(`${tag} ${command}\r\n`);
    const out: ImapLine[] = [];
    for (;;) {
      const l = await this.readLine();
      if (l.text.startsWith(tag + " ")) {
        if (!/^\S+ OK/i.test(l.text)) throw new Error(`IMAP ${command.split(" ")[0]} failed: ${l.text.slice(tag.length + 1)}`);
        return out;
      }
      out.push(l);
    }
  }
  async select(mailbox = "INBOX"): Promise<{ uidValidity: number; exists: number }> {
    const lines = await this.cmd(`SELECT ${quote(mailbox)}`);
    let uidValidity = 0, exists = 0;
    for (const l of lines) {
      const v = /UIDVALIDITY (\d+)/i.exec(l.text); if (v) uidValidity = Number(v[1]);
      const e = /^\* (\d+) EXISTS/i.exec(l.text); if (e) exists = Number(e[1]);
    }
    return { uidValidity, exists };
  }
  async search(criteria: string): Promise<number[]> {
    const lines = await this.cmd(`UID SEARCH ${criteria}`);
    const uids: number[] = [];
    for (const l of lines) { const m = /^\* SEARCH ?(.*)$/i.exec(l.text); if (m) for (const n of m[1]!.trim().split(/\s+/)) if (n) uids.push(Number(n)); }
    return uids;
  }
  /** Whole raw messages (RFC 822) with flags, without marking them read. */
  async fetch(uids: number[]): Promise<{ uid: number; flags: string[]; raw: Buffer }[]> {
    if (!uids.length) return [];
    const lines = await this.cmd(`UID FETCH ${uids.join(",")} (UID FLAGS BODY.PEEK[])`);
    const out: { uid: number; flags: string[]; raw: Buffer }[] = [];
    for (const l of lines) {
      if (!/^\* \d+ FETCH/i.test(l.text)) continue;
      const uid = Number(/UID (\d+)/i.exec(l.text)?.[1] ?? 0);
      const flags = (/FLAGS \(([^)]*)\)/i.exec(l.text)?.[1] ?? "").split(/\s+/).filter(Boolean);
      const raw = l.parts.find((p): p is Buffer => Buffer.isBuffer(p));
      if (uid && raw) out.push({ uid, flags, raw });
    }
    return out;
  }
  async markSeen(uid: number) { await this.cmd(`UID STORE ${uid} +FLAGS.SILENT (\\Seen)`); }
  async logout() { try { await this.cmd("LOGOUT"); } catch { /* server closes */ } this.sock.end(); }
}
export const quote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
/** IMAP date for SEARCH SINCE, e.g. 17-Nov-2026 */
export const imapDate = (d: Date) => `${d.getUTCDate()}-${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}-${d.getUTCFullYear()}`;
