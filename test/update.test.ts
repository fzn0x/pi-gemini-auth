import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { storeFiles } from "../src/store.ts";
import { checkForUpdate, isNewer, UPDATE_MAX_AGE_MS, updateCheckDisabled } from "../src/update.ts";

test("isNewer compares x.y.z and ranks a release above its prereleases", () => {
  assert.equal(isNewer("0.0.2", "0.0.1"), true);
  assert.equal(isNewer("0.1.0", "0.0.9"), true);
  assert.equal(isNewer("1.0.0", "0.99.99"), true);
  assert.equal(isNewer("0.10.0", "0.9.0"), true);
  assert.equal(isNewer("0.0.1", "0.0.1"), false);
  assert.equal(isNewer("0.0.1", "0.0.2"), false);
  assert.equal(isNewer("0.1.0", "0.1.0-beta.1"), true);
  assert.equal(isNewer("0.1.0-beta.2", "0.1.0-beta.1"), false);
  assert.equal(isNewer("v1.2.3", "1.2.2"), true);
  assert.equal(isNewer("garbage", "0.0.1"), false);
  assert.equal(isNewer("0.0.2", "?"), false);
});

test("updateCheckDisabled honours the opt-outs and CI", () => {
  assert.equal(updateCheckDisabled({}), false);
  assert.equal(updateCheckDisabled({ PI_GEMINI_AUTH_NO_UPDATE_CHECK: "1" }), true);
  assert.equal(updateCheckDisabled({ PI_GEMINI_AUTH_NO_UPDATE_CHECK: "0" }), false);
  assert.equal(updateCheckDisabled({ NO_UPDATE_NOTIFIER: "true" }), true);
  assert.equal(updateCheckDisabled({ CI: "true" }), true);
  assert.equal(updateCheckDisabled({ CI: "false" }), false);
});

async function registry(answer: () => { status: number; body: unknown }) {
  let hits = 0;
  const srv = http.createServer((_req, res) => {
    hits++;
    const a = answer();
    res.writeHead(a.status, { "Content-Type": "application/json" }).end(JSON.stringify(a.body));
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
  return {
    url: `http://127.0.0.1:${(srv.address() as { port: number }).port}/`,
    hits: () => hits,
    close: () => new Promise((r) => srv.close(r)),
  };
}

test("checkForUpdate asks npm once a day and remembers the answer", async () => {
  let latest = "0.2.0";
  const reg = await registry(() => ({ status: 200, body: { version: latest } }));
  const home = await mkdtemp(join(tmpdir(), "pga-upd-"));
  const t0 = Date.parse("2026-12-01T00:00:00Z");
  try {
    const opts = { home, current: "0.1.0", registry: reg.url };
    assert.deepEqual(await checkForUpdate({ ...opts, now: t0 }), { current: "0.1.0", latest: "0.2.0" });
    const saved = JSON.parse(readFileSync(storeFiles(home).update, "utf8"));
    assert.deepEqual(saved, { checkedAt: "2026-12-01T00:00:00.000Z", latest: "0.2.0" });

    latest = "0.3.0";
    assert.equal((await checkForUpdate({ ...opts, now: t0 + UPDATE_MAX_AGE_MS - 1 }))?.latest, "0.2.0");
    assert.equal(reg.hits(), 1);

    assert.equal((await checkForUpdate({ ...opts, now: t0 + UPDATE_MAX_AGE_MS }))?.latest, "0.3.0");
    assert.equal(reg.hits(), 2);

    assert.equal(await checkForUpdate({ ...opts, current: "0.3.0", now: t0 + UPDATE_MAX_AGE_MS }), undefined);
  } finally {
    await reg.close();
  }
});

test("checkForUpdate keeps the last answer when npm fails, and does not retry right away", async () => {
  const reg = await registry(() => ({ status: 503, body: {} }));
  const home = await mkdtemp(join(tmpdir(), "pga-upd-"));
  const t0 = Date.parse("2026-12-01T00:00:00Z");
  try {
    await writeFile(storeFiles(home).update, JSON.stringify({ checkedAt: "2026-11-01T00:00:00.000Z", latest: "0.5.0" }));
    const opts = { home, current: "0.1.0", registry: reg.url };
    assert.equal((await checkForUpdate({ ...opts, now: t0 }))?.latest, "0.5.0");
    assert.equal(reg.hits(), 1);
    assert.equal((await checkForUpdate({ ...opts, now: t0 + 1000 }))?.latest, "0.5.0");
    assert.equal(reg.hits(), 1);
  } finally {
    await reg.close();
  }
});

test("checkForUpdate never throws: npm unreachable, a broken file, a clock that went back", async () => {
  const home = await mkdtemp(join(tmpdir(), "pga-upd-"));
  const gone = await registry(() => ({ status: 200, body: {} }));
  await gone.close();
  assert.equal(await checkForUpdate({ home, current: "0.1.0", registry: gone.url, timeoutMs: 500 }), undefined);

  await writeFile(storeFiles(home).update, "{not json");
  const reg = await registry(() => ({ status: 200, body: { version: "0.2.0" } }));
  try {
    assert.equal((await checkForUpdate({ home, current: "0.1.0", registry: reg.url }))?.latest, "0.2.0");
    // A checkedAt in the future means the clock moved back: ask again rather than trust it.
    await writeFile(storeFiles(home).update, JSON.stringify({ checkedAt: "2099-01-01T00:00:00.000Z", latest: "0.1.5" }));
    assert.equal((await checkForUpdate({ home, current: "0.1.0", registry: reg.url }))?.latest, "0.2.0");
    assert.equal(reg.hits(), 2);
  } finally {
    await reg.close();
  }
});
