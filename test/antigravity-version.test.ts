import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { currentDefault, latestIdeVersion, withDefault } from "../scripts/antigravity-version.ts";

test("latestIdeVersion picks the newest IDE release and ignores the other products", () => {
  const html = [
    '<article id="rel-hub-2.37.0">',
    '<article id="rel-ide-2.9.0">',
    '<article id="rel-cli-1.5.16">',
    '<article id="rel-ide-2.10.1">',
    '<article id="rel-ide-2.8.0">',
    '<a href="#rel-ide-9.9.9">',
  ].join("\n");
  assert.equal(latestIdeVersion(html), "2.10.1");
  assert.equal(latestIdeVersion("<html>nothing here</html>"), undefined);
});

test("the default in constants.ts is found and can be moved", () => {
  const source = readFileSync(new URL("../src/google/constants.ts", import.meta.url), "utf8");
  const current = currentDefault(source);
  assert.match(current ?? "", /^\d+\.\d+\.\d+$/);
  const moved = withDefault(source, "9.8.7");
  assert.equal(currentDefault(moved), "9.8.7");
  assert.equal(moved.replace("9.8.7", current!), source, "only the version changes");
  assert.throws(() => withDefault("no default here", "1.2.3"));
});
