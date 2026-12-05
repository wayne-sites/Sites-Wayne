export function isSameOriginRequest(
  originHeader: string | null,
  refererHeader: string | null,
  expectedOrigin: string,
) {
  let expected: string;
  try {
    expected = new URL(expectedOrigin).origin;
  } catch {
    return false;
  }

  if (originHeader !== null) {
    try {
      return new URL(originHeader).origin === expected;
    } catch {
      return false;
    }
  }

  if (!refererHeader) return false;
  try {
    return new URL(refererHeader).origin === expected;
  } catch {
    return false;
  }
}
