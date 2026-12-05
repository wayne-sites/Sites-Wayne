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
