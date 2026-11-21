// A small SMTP submission client (implicit TLS on 465, or STARTTLS on 587, or plain for tests)
// with AUTH PLAIN — enough to send replies from the shared Gmail mailbox (smtp.gmail.com:465 + App Password).
import net from "node:net";
import tls from "node:tls";

export interface SmtpOpts { host: string; port: number; tls: boolean; user: string; password: string; timeoutMs?: number }

export async function sendMail(o: SmtpOpts, envelope: { from: string; to: string[] }, data: Buffer): Promise<string> {
  let sock: net.Socket = await new Promise((res, rej) => {
    const implicit = o.tls && o.port !== 587;
    const s = implicit ? tls.connect({ host: o.host, port: o.port, servername: o.host }) : net.connect({ host: o.host, port: o.port });
    s.once(implicit ? "secureConnect" : "connect", () => res(s)); s.once("error", rej);
  });
  let buf = ""; let waiters: (() => void)[] = []; let err: Error | null = null;
  const attach = (s: net.Socket) => {
    s.setTimeout(o.timeoutMs ?? 20_000, () => s.destroy(new Error("SMTP timeout")));
    s.on("data", (d: Buffer) => { buf += d.toString("utf8"); const w = waiters; waiters = []; w.forEach((f) => f()); });
    s.on("error", (e) => { err = e; const w = waiters; waiters = []; w.forEach((f) => f()); });
  };
  attach(sock);
  /** Reads a full (possibly multi-line) reply: "250-..." lines then "250 ...". */
  const reply = async (): Promise<{ code: number; text: string }> => {
    for (;;) {
      const lines = buf.split("\r\n");
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3} /.test(lines[i]!) || /^\d{3}$/.test(lines[i]!)) {
          const text = lines.slice(0, i + 1).join("\n"); buf = lines.slice(i + 1).join("\r\n");
          return { code: Number(lines[i]!.slice(0, 3)), text };
        }
      }
      if (err) throw err;
      await new Promise<void>((r) => waiters.push(r));
    }
  };
  const expect = async (codes: number[], what: string) => { const r = await reply(); if (!codes.includes(r.code)) throw new Error(`SMTP ${what} failed: ${r.text.replace(o.password, "***").slice(0, 200)}`); return r; };
  const send = (line: string) => sock.write(line + "\r\n");

  await expect([220], "greeting");
  send("EHLO saptara"); let ehlo = await expect([250], "EHLO");
  if (o.tls && o.port === 587) {
    if (!/STARTTLS/i.test(ehlo.text)) throw new Error("SMTP server does not offer STARTTLS");
    send("STARTTLS"); await expect([220], "STARTTLS");
    sock = await new Promise((res, rej) => { const s = tls.connect({ socket: sock, servername: o.host }); s.once("secureConnect", () => res(s)); s.once("error", rej); });
    attach(sock); send("EHLO saptara"); ehlo = await expect([250], "EHLO");
  }
  send("AUTH PLAIN " + Buffer.from(`\0${o.user}\0${o.password}`).toString("base64")); await expect([235], "login");
  send(`MAIL FROM:<${envelope.from}>`); await expect([250], "MAIL FROM");
  for (const r of envelope.to) { send(`RCPT TO:<${r}>`); await expect([250, 251], "RCPT TO " + r); }
  send("DATA"); await expect([354], "DATA");
  // dot-stuffing: a line starting with "." gets an extra "."
  const body = data.toString("utf8").replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
  sock.write(body.endsWith("\r\n") ? body : body + "\r\n"); send(".");
  const done = await expect([250], "send");
  send("QUIT"); sock.end();
  return done.text;
}
