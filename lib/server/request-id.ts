const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/;

export function normalizeRequestId(candidate: string | null | undefined, createId: () => string) {
  const value = candidate?.trim();
  return value && REQUEST_ID_PATTERN.test(value) ? value : createId();
}
