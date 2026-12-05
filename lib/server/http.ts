import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";

export class HttpTimeoutError extends Error {
  constructor() { super("upstream_timeout"); }
}

const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/;

export function requestId(request: NextRequest) {
  const candidate = request.headers.get("x-request-id")?.trim();
  return candidate && REQUEST_ID_PATTERN.test(candidate) ? candidate : crypto.randomUUID();
}

export function clientIp(request: NextRequest) {
  return request.headers.get("cf-connecting-ip") || request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anonymous";
}

export function isSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).host === request.nextUrl.host; } catch { return false; }
}

/**
 * Header-only preflight retained for legacy callers. New body-handling routes
 * should use readJsonBody(), which enforces the limit against streamed bytes.
 */
export function bodyWithinLimit(request: NextRequest, bytes: number) {
  const rawLength = request.headers.get("content-length");
  if (rawLength === null) return true;
  if (!/^\d+$/.test(rawLength)) return false;
  const length = Number(rawLength);
  return Number.isSafeInteger(length) && length <= bytes;
}

export type JsonBodyResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: "too_large" | "invalid_json" };

/**
 * Reads and parses a JSON request body while enforcing the byte limit even if
 * Content-Length is absent or dishonest. The request body is consumed exactly
 * once; callers must use the returned value instead of request.json().
 */
export async function readJsonBody<T = unknown>(request: Request, maxBytes: number): Promise<JsonBodyResult<T>> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new RangeError("invalid_body_limit");

  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    if (!/^\d+$/.test(declaredLength)) return { ok: false, reason: "invalid_json" };
    const parsedLength = Number(declaredLength);
    if (!Number.isSafeInteger(parsedLength)) return { ok: false, reason: "invalid_json" };
    if (parsedLength > maxBytes) return { ok: false, reason: "too_large" };
  }

  if (!request.body) return { ok: false, reason: "invalid_json" };

  let reader: ReadableStreamDefaultReader<Uint8Array>;
  try {
    reader = request.body.getReader();
  } catch {
    return { ok: false, reason: "invalid_json" };
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: "invalid_json" };
  } finally {
    try { reader.releaseLock(); } catch { /* reader may have been canceled */ }
  }

  const payload = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    payload.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const source = new TextDecoder("utf-8", { fatal: true }).decode(payload);
    return { ok: true, value: JSON.parse(source) as T };
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
}

export function secureCompare(left: string | null, right: string) {
  if (!left) return false;
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function apiError(message: string, status: number, id: string, code: string) {
  return NextResponse.json({ error: message, code, requestId: id }, { status, headers: { "x-request-id": id, "cache-control": "no-store" } });
}

export async function fetchWithTimeout(input: string | URL, init: RequestInit = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(input, { ...init, signal: controller.signal }); }
  catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new HttpTimeoutError();
    throw error;
  } finally { clearTimeout(timer); }
}

export async function fetchSafeGet(input: string | URL, init: RequestInit = {}, attempts = 3) {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetchWithTimeout(input, { ...init, method: "GET" });
      if (response.status < 500 || attempt === attempts - 1) return response;
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
  }
  throw lastError instanceof Error ? lastError : new Error("upstream_unavailable");
}
