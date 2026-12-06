export type BuilderPublicationCredential = {
  id: string;
  token: string;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const JOB_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function parseBuilderPublicationCredential(raw: string | null): BuilderPublicationCredential | null {
  if (!raw || raw.length > 512) return null;

  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (
      !value ||
      typeof value !== "object" ||
      typeof value.id !== "string" ||
      typeof value.token !== "string" ||
      !UUID_PATTERN.test(value.id) ||
      !JOB_TOKEN_PATTERN.test(value.token)
    ) {
      return null;
    }

    return { id: value.id, token: value.token };
  } catch {
    return null;
  }
}

export function shouldResumeBuilderPublication(
  credential: BuilderPublicationCredential | null,
  status: string | null | undefined,
) {
  return Boolean(credential && status !== "preview_ready" && status !== "failed");
}
