import assert from "node:assert/strict";
import test from "node:test";
import {
  parseBuilderPublicationCredential,
  shouldResumeBuilderPublication,
} from "../lib/builder/publication-session.ts";

const id = "9eca93d7-5998-4bc3-aa01-32c667aaae77";
const token = "A".repeat(43);

test("restores only a valid Builder publication capability", () => {
  assert.deepEqual(parseBuilderPublicationCredential(JSON.stringify({ id, token })), { id, token });
});

test("rejects malformed, oversized, or incomplete stored credentials", () => {
  assert.equal(parseBuilderPublicationCredential(null), null);
  assert.equal(parseBuilderPublicationCredential("{"), null);
  assert.equal(parseBuilderPublicationCredential(JSON.stringify({ id, token: "short" })), null);
  assert.equal(parseBuilderPublicationCredential(JSON.stringify({ id: "not-a-uuid", token })), null);
  assert.equal(parseBuilderPublicationCredential("x".repeat(513)), null);
});

test("resumes non-terminal jobs and does not resume completed or failed jobs", () => {
  const credential = { id, token };
  assert.equal(shouldResumeBuilderPublication(credential, "queued"), true);
  assert.equal(shouldResumeBuilderPublication(credential, "running"), true);
  assert.equal(shouldResumeBuilderPublication(credential, "ci_passed"), true);
  assert.equal(shouldResumeBuilderPublication(credential, "preview_ready"), false);
  assert.equal(shouldResumeBuilderPublication(credential, "failed"), false);
  assert.equal(shouldResumeBuilderPublication(null, "queued"), false);
});
