// Minimal PostgreSQL client (wire protocol v3) with SCRAM-SHA-256 / MD5 auth, extended-query
// protocol (all parameters bound server-side → no SQL injection via values), a connection pool
// and transactions. Written because this build environment cannot install `pg`; it can be swapped
// for `pg` or Prisma behind the same `Db` interface without touching the modules.

import net from "node:net";
import tls from "node:tls";
import { createHash, createHmac, pbkdf2Sync, randomBytes, timingSafeEqual } from "node:crypto";

export type Row = Record<string, any>;
export interface Queryable { query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]> }
export interface Db extends Queryable {
  one<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T | null>;
  tx<T>(fn: (c: Queryable & { one: Db["one"] }) => Promise<T>): Promise<T>;
  end(): Promise<void>;
}

export class PgError extends Error {
  code: string; detail?: string; constraint?: string;
  constructor(fields: Record<string, string>) {
    super(fields.M ?? "PostgreSQL error");
    this.code = fields.C ?? "XX000";
    this.detail = fields.D;
    this.constraint = fields.n;
  }
}

interface ConnOpts { host: string; port: number; user: string; password: string; database: string; ssl: boolean }

export function parseUrl(url: string): ConnOpts {
  const u = new URL(url);
  const sslmode = u.searchParams.get("sslmode");
  return {
    host: u.hostname || "localhost", port: Number(u.port || 5432),
    user: decodeURIComponent(u.username), password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.slice(1)) || decodeURIComponent(u.username),
    ssl: sslmode === "require" || sslmode === "verify-full",
  };
}

// ───── value encoding ─────
function encodeParam(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return "{" + v.map((x) => x === null ? "NULL" : '"' + String(x).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"').join(",") + "}";
  if (Buffer.isBuffer(v)) return "\\x" + v.toString("hex");
  if (typeof v === "object") return JSON.stringify(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  return String(v);
}

function parseArray(s: string): (string | null)[] {
  // text[] literal: {a,"b c",NULL}
  const out: (string | null)[] = [];
  if (s === "{}") return out;
  let i = 1, cur = "", quoted = false, wasQuoted = false;
  while (i < s.length) {
    const ch = s[i]!;
    if (quoted) {
      if (ch === "\\") { cur += s[++i]; } else if (ch === '"') { quoted = false; } else cur += ch;
    } else if (ch === '"') { quoted = true; wasQuoted = true; }
    else if (ch === "," || ch === "}") { out.push(!wasQuoted && cur === "NULL" ? null : cur); cur = ""; wasQuoted = false; }
    else cur += ch;
    i++;
  }
  return out;
}

const INT_ARRAYS = new Set([1005, 1007, 1016]);
function decode(oid: number, s: string): unknown {
  switch (oid) {
    case 16: return s === "t";
    case 20: { const n = Number(s); return Number.isSafeInteger(n) ? n : s; }
    case 21: case 23: case 26: return Number(s);
    case 700: case 701: case 1700: return Number(s);
    case 114: case 3802: return JSON.parse(s);
    case 1114: return new Date(s.replace(" ", "T") + "Z"); // timestamp without tz, stored as UTC
    case 1184: return new Date(s.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
    case 1009: case 1015: return parseArray(s);
    default:
      if (INT_ARRAYS.has(oid)) return parseArray(s).map(Number);
      return s; // uuid, text, varchar, date (YYYY-MM-DD), time, enums
  }
}

// ───── connection ─────
class Connection {
  private sock!: net.Socket | tls.TLSSocket;
  private buf: Buffer = Buffer.alloc(0);
  private waiters: ((msg: { type: string; body: Buffer }) => void)[] = [];
  private queue: { type: string; body: Buffer }[] = [];
  dead = false;

  static async open(o: ConnOpts): Promise<Connection> {
    const c = new Connection();
    await c.connect(o);
    return c;
  }

  private async connect(o: ConnOpts) {
    let sock: net.Socket | tls.TLSSocket = net.connect(o.port, o.host);
    await new Promise<void>((res, rej) => { sock.once("connect", res); sock.once("error", rej); });
    if (o.ssl) {
      const req = Buffer.alloc(8); req.writeInt32BE(8, 0); req.writeInt32BE(80877103, 4);
      sock.write(req);
      const answer = await new Promise<Buffer>((res) => sock.once("data", res));
      if (answer.toString() !== "S") throw new Error("server refused SSL");
      sock = tls.connect({ socket: sock as net.Socket, servername: o.host });
      await new Promise<void>((res, rej) => { sock.once("secureConnect", res); sock.once("error", rej); });
    }
    this.sock = sock;
    sock.on("data", (d) => this.onData(d));
    sock.on("error", () => { this.dead = true; });
    sock.on("close", () => { this.dead = true; for (const w of this.waiters.splice(0)) w({ type: "E", body: Buffer.from("SFATAL\0C08006\0Mconnection closed\0\0") }); });

    const params = Buffer.from(`user\0${o.user}\0database\0${o.database}\0TimeZone\0UTC\0client_encoding\0UTF8\0application_name\0saptara\0\0`);
    const start = Buffer.alloc(8); start.writeInt32BE(8 + params.length, 0); start.writeInt32BE(196608, 4);
    this.sock.write(Buffer.concat([start, params]));
    await this.authenticate(o);
    for (;;) {
      const m = await this.next();
      if (m.type === "Z") break;
      if (m.type === "E") throw new PgError(fields(m.body));
    }
  }

  private async authenticate(o: ConnOpts) {
    let scram: { nonce: string; bare: string; serverSig?: Buffer } | null = null;
    for (;;) {
      const m = await this.next();
      if (m.type === "E") throw new PgError(fields(m.body));
      if (m.type !== "R") continue;
      const kind = m.body.readInt32BE(0);
      if (kind === 0) return;
      if (kind === 3) this.send("p", Buffer.from(o.password + "\0"));
      else if (kind === 5) {
        const salt = m.body.subarray(4, 8);
        const inner = createHash("md5").update(o.password + o.user).digest("hex");
        const outer = "md5" + createHash("md5").update(Buffer.concat([Buffer.from(inner), salt])).digest("hex");
        this.send("p", Buffer.from(outer + "\0"));
      } else if (kind === 10) {
        const nonce = randomBytes(18).toString("base64");
        const bare = `n=*,r=${nonce}`;
        const first = Buffer.from("n,," + bare);
        const mech = Buffer.from("SCRAM-SHA-256\0");
        const len = Buffer.alloc(4); len.writeInt32BE(first.length);
        this.send("p", Buffer.concat([mech, len, first]));
        scram = { nonce, bare };
      } else if (kind === 11 && scram) {
        const sf = m.body.subarray(4).toString();
        const attrs = Object.fromEntries(sf.split(",").map((kv) => [kv[0], kv.slice(2)]));
        if (!attrs.r!.startsWith(scram.nonce)) throw new Error("SCRAM nonce mismatch");
        const salted = pbkdf2Sync(o.password.normalize("NFKC"), Buffer.from(attrs.s!, "base64"), Number(attrs.i), 32, "sha256");
        const clientKey = createHmac("sha256", salted).update("Client Key").digest();
        const storedKey = createHash("sha256").update(clientKey).digest();
        const finalNoProof = `c=biws,r=${attrs.r}`;
        const authMsg = `${scram.bare},${sf},${finalNoProof}`;
        const sig = createHmac("sha256", storedKey).update(authMsg).digest();
        const proof = Buffer.from(clientKey.map((b, i) => b ^ sig[i]!));
        const serverKey = createHmac("sha256", salted).update("Server Key").digest();
        scram.serverSig = createHmac("sha256", serverKey).update(authMsg).digest();
        this.send("p", Buffer.from(`${finalNoProof},p=${proof.toString("base64")}`));
      } else if (kind === 12 && scram?.serverSig) {
        const v = Buffer.from(m.body.subarray(4).toString().slice(2), "base64");
        if (v.length !== scram.serverSig.length || !timingSafeEqual(v, scram.serverSig)) throw new Error("SCRAM server signature mismatch");
      } else throw new Error("unsupported auth method " + kind);
    }
  }

  private onData(d: Buffer) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    while (this.buf.length >= 5) {
      const len = this.buf.readInt32BE(1);
      if (this.buf.length < 1 + len) break;
      const msg = { type: String.fromCharCode(this.buf[0]!), body: this.buf.subarray(5, 1 + len) };
      this.buf = this.buf.subarray(1 + len);
      if (msg.type === "N" || msg.type === "S" || msg.type === "K" || msg.type === "A") continue; // notices, params, key, notify
      const w = this.waiters.shift();
      if (w) w(msg); else this.queue.push(msg);
    }
  }

  private next(): Promise<{ type: string; body: Buffer }> {
    const q = this.queue.shift();
    if (q) return Promise.resolve(q);
    return new Promise((r) => this.waiters.push(r));
  }

  private send(type: string, body: Buffer) {
    const h = Buffer.alloc(5); h.write(type, 0); h.writeInt32BE(body.length + 4, 1);
    this.sock.write(Buffer.concat([h, body]));
  }

  async query(sql: string, params: unknown[] = []): Promise<Row[]> {
    const cstr = (s: string) => Buffer.from(s + "\0");
    const i16 = (n: number) => { const b = Buffer.alloc(2); b.writeInt16BE(n); return b; };
    const i32 = (n: number) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
    this.send("P", Buffer.concat([cstr(""), cstr(sql), i16(0)]));
    const vals = params.map(encodeParam);
    const parts: Buffer[] = [cstr(""), cstr(""), i16(0), i16(vals.length)];
    for (const v of vals) {
      if (v === null) parts.push(i32(-1));
      else { const b = Buffer.from(v); parts.push(i32(b.length), b); }
    }
    parts.push(i16(0));
    this.send("B", Buffer.concat(parts));
    this.send("D", Buffer.concat([Buffer.from("P"), cstr("")]));
    this.send("E", Buffer.concat([cstr(""), i32(0)]));
    this.send("S", Buffer.alloc(0));

    let cols: { name: string; oid: number }[] = [];
    const rows: Row[] = [];
    let err: PgError | null = null;
    for (;;) {
      const m = await this.next();
      switch (m.type) {
        case "T": {
          const n = m.body.readInt16BE(0); let off = 2; cols = [];
          for (let i = 0; i < n; i++) {
            const end = m.body.indexOf(0, off);
            const name = m.body.toString("utf8", off, end); off = end + 1;
            const oid = m.body.readInt32BE(off + 6); off += 18;
            cols.push({ name, oid });
          }
          break;
        }
        case "D": {
          const n = m.body.readInt16BE(0); let off = 2; const row: Row = {};
          for (let i = 0; i < n; i++) {
            const len = m.body.readInt32BE(off); off += 4;
            const c = cols[i]!;
            if (len === -1) row[c.name] = null;
            else { row[c.name] = decode(c.oid, m.body.toString("utf8", off, off + len)); off += len; }
          }
          rows.push(row);
          break;
        }
        case "E": err = new PgError(fields(m.body)); break;
        case "Z": if (err) throw err; return rows;
        default: break; // 1 ParseComplete, 2 BindComplete, n NoData, C CommandComplete, I EmptyQuery
      }
    }
  }

  close() { try { this.send("X", Buffer.alloc(0)); this.sock.end(); } catch { /* already closed */ } }
}

function fields(body: Buffer): Record<string, string> {
  const f: Record<string, string> = {}; let off = 0;
  while (off < body.length && body[off] !== 0) {
    const code = String.fromCharCode(body[off]!); const end = body.indexOf(0, off + 1);
    f[code] = body.toString("utf8", off + 1, end); off = end + 1;
  }
  return f;
}

// ───── pool ─────
export function createPool(url: string, size = 10): Db {
  const opts = parseUrl(url);
  const idle: Connection[] = [];
  const waiting: ((c: Connection) => void)[] = [];
  let open = 0;

  async function acquire(): Promise<Connection> {
    while (idle.length) { const c = idle.pop()!; if (!c.dead) return c; open--; }
    if (open < size) { open++; try { return await Connection.open(opts); } catch (e) { open--; throw e; } }
    return new Promise((r) => waiting.push(r));
  }
  function release(c: Connection) {
    if (c.dead) { open--; return; }
    const w = waiting.shift();
    if (w) w(c); else idle.push(c);
  }
  // serialise use of a single connection (one in-flight query per connection)
  async function run<T>(fn: (c: Connection) => Promise<T>): Promise<T> {
    const c = await acquire();
    try { return await fn(c); } finally { release(c); }
  }

  const db: Db = {
    query: (sql, params) => run((c) => c.query(sql, params)) as any,
    one: async (sql, params) => ((await db.query(sql, params))[0] as any) ?? null,
    async tx(fn) {
      return run(async (c) => {
        await c.query("BEGIN");
        const q = { query: (s: string, p?: unknown[]) => c.query(s, p) as any, one: async (s: string, p?: unknown[]) => ((await c.query(s, p))[0] as any) ?? null };
        try { const r = await fn(q); await c.query("COMMIT"); return r; }
        catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; }
      });
    },
    async end() { for (const c of idle.splice(0)) c.close(); open = 0; },
  };
  return db;
}
