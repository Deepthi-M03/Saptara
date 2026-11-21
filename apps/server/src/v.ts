// Tiny input validators. Every handler validates its input explicitly; unknown keys are ignored.
import { bad } from "./http.ts";

type Errors = Record<string, string>;
export class V {
  errors: Errors = {};
  private src: any;
  constructor(src: any) { this.src = src !== null && typeof src === "object" ? src : {}; }
  private fail(k: string, code: string) { this.errors[k] ??= code; return undefined as any; }

  str(k: string, o: { min?: number; max?: number; optional?: boolean; re?: RegExp; trim?: boolean } = {}): string {
    const v = this.src[k];
    if (v === undefined || v === null || v === "") return o.optional ? (undefined as any) : this.fail(k, "REQUIRED");
    if (typeof v !== "string") return this.fail(k, "INVALID");
    const s = o.trim === false ? v : v.trim();
    if (o.min !== undefined && s.length < o.min) return this.fail(k, "TOO_SHORT");
    if (s.length > (o.max ?? 500)) return this.fail(k, "TOO_LONG");
    if (o.re && !o.re.test(s)) return this.fail(k, "INVALID_FORMAT");
    // strip control characters except newline/tab
    return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  }
  int(k: string, o: { min?: number; max?: number; optional?: boolean } = {}): number {
    const v = this.src[k];
    if (v === undefined || v === null || v === "") return o.optional ? (undefined as any) : this.fail(k, "REQUIRED");
    const n = typeof v === "string" ? Number(v) : v;
    if (!Number.isInteger(n)) return this.fail(k, "INVALID");
    if (o.min !== undefined && n < o.min) return this.fail(k, "TOO_SMALL");
    if (o.max !== undefined && n > o.max) return this.fail(k, "TOO_LARGE");
    return n;
  }
  num(k: string, o: { min?: number; max?: number; optional?: boolean } = {}): number {
    const v = this.src[k];
    if (v === undefined || v === null || v === "") return o.optional ? (undefined as any) : this.fail(k, "REQUIRED");
    const n = Number(v);
    if (!Number.isFinite(n) || (o.min !== undefined && n < o.min) || (o.max !== undefined && n > o.max)) return this.fail(k, "INVALID");
    return n;
  }
  bool(k: string, o: { optional?: boolean } = {}): boolean {
    const v = this.src[k];
    if (v === undefined || v === null) return o.optional ? (undefined as any) : this.fail(k, "REQUIRED");
    if (typeof v !== "boolean") return this.fail(k, "INVALID");
    return v;
  }
  oneOf<T extends string>(k: string, values: readonly T[], o: { optional?: boolean } = {}): T {
    const v = this.src[k];
    if (v === undefined || v === null || v === "") return o.optional ? (undefined as any) : this.fail(k, "REQUIRED");
    if (!values.includes(v)) return this.fail(k, "INVALID_OPTION");
    return v;
  }
  strArr(k: string, o: { max?: number; itemMax?: number; values?: readonly string[] } = {}): string[] {
    const v = this.src[k];
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v) || v.length > (o.max ?? 50) || v.some((x) => typeof x !== "string" || x.length > (o.itemMax ?? 80))) return this.fail(k, "INVALID");
    if (o.values && v.some((x) => !o.values!.includes(x))) return this.fail(k, "INVALID_OPTION");
    return [...new Set(v.map((x: string) => x.trim()).filter(Boolean))];
  }
  date(k: string, o: { optional?: boolean } = {}): string {
    const s = this.str(k, { ...o, re: /^\d{4}-\d{2}-\d{2}$/ });
    if (s && Number.isNaN(Date.parse(s + "T00:00:00Z"))) return this.fail(k, "INVALID_DATE");
    if (s && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) !== s) return this.fail(k, "INVALID_DATE");
    return s;
  }
  done() { if (Object.keys(this.errors).length) throw bad("VALIDATION", "Please check the highlighted fields.", this.errors); }
}

export const MOBILE_RE = /^\+[1-9]\d{7,14}$/;
export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;
/** Normalise Indian mobile input: "98765 43210" / "+91 98765-43210" → +919876543210 */
export function normMobile(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const d = s.replace(/[\s\-()]/g, "");
  if (/^[6-9]\d{9}$/.test(d)) return "+91" + d;
  if (/^0[6-9]\d{9}$/.test(d)) return "+91" + d.slice(1);
  if (/^91[6-9]\d{9}$/.test(d)) return "+" + d;
  return d;
}
