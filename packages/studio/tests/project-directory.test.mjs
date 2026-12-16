import { strict as assert } from "node:assert";
import { test } from "node:test";
import { resolveProjectDirectory, templateLanguageSuffix } from "../src/lib/project-directory.ts";

test("preserves an edited directory, including an empty value", () => {
  const unexpected = () => { throw new Error("Unexpected default lookup"); };
  assert.equal(resolveProjectDirectory("App", "/custom", true, unexpected), "/custom");
  assert.equal(resolveProjectDirectory("App", "", true, unexpected), "");
});

test("derives a directory only for a non-blank name", () => {
  const derive = (name) => "/projects/" + name;
  assert.equal(resolveProjectDirectory("  ", "/old", false, derive), "");
  assert.equal(resolveProjectDirectory("App", "/old", false, derive), "/projects/App");
});

test("maps template languages to the existing project suffixes", () => {
  assert.equal(templateLanguageSuffix("TypeScript"), "ts");
  assert.equal(templateLanguageSuffix("Python"), "py");
  assert.equal(templateLanguageSuffix("JavaScript"), "js");
  assert.equal(templateLanguageSuffix("other"), "js");
});
