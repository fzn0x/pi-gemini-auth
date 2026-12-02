// Compares the Antigravity IDE version our request headers claim (the default of
// PGA_ANTIGRAVITY_VERSION in src/google/constants.ts) with the newest IDE release on
// Google's changelog. The weekly antigravity workflow runs it.
//
//   node scripts/antigravity-version.ts          prints current=, latest=, newer= lines
//   node scripts/antigravity-version.ts --write  also moves the default when Google is ahead
//
// The lines suit $GITHUB_OUTPUT. It exits 1 when the changelog lists no IDE release, which
// means the page changed shape and this script needs a look.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isNewer } from "../src/update.ts";

export const CHANGELOG_URL = "https://antigravity.google/docs/changelog";
const CONSTANTS = fileURLToPath(new URL("../src/google/constants.ts", import.meta.url));
const DEFAULT = /(env\("PGA_ANTIGRAVITY_VERSION"\) \?\? ")(\d+\.\d+\.\d+)(")/;

/** The newest IDE release on the changelog page. The page also lists the CLI, SDK, Hub and plugins. */
export function latestIdeVersion(html: string): string | undefined {
  let latest: string | undefined;
  for (const m of html.matchAll(/id="rel-ide-(\d+\.\d+\.\d+)"/g)) {
    const v = m[1]!;
    if (!latest || isNewer(v, latest)) latest = v;
  }
  return latest;
}

export function currentDefault(source: string): string | undefined {
  return DEFAULT.exec(source)?.[2];
}

export function withDefault(source: string, version: string): string {
  if (!DEFAULT.test(source)) throw new Error("PGA_ANTIGRAVITY_VERSION default not found in constants.ts");
  return source.replace(DEFAULT, `$1${version}$3`);
}

async function main(argv: string[]): Promise<number> {
  const source = readFileSync(CONSTANTS, "utf8");
  const current = currentDefault(source);
  if (!current) {
    console.error("Could not find the PGA_ANTIGRAVITY_VERSION default in src/google/constants.ts.");
    return 1;
  }
  const url = process.env.ANTIGRAVITY_CHANGELOG_URL || CHANGELOG_URL;
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) {
    console.error(`${url} answered HTTP ${res.status}.`);
    return 1;
  }
  const latest = latestIdeVersion(await res.text());
  if (!latest) {
    console.error(`No IDE release found on ${url}. The page may have changed; update latestIdeVersion().`);
    return 1;
  }
  const newer = isNewer(latest, current);
  console.error(newer ? `Antigravity IDE ${latest} is out; our headers claim ${current}.` : `Our headers claim ${current}; the newest IDE release is ${latest}.`);
  if (newer && argv.includes("--write")) {
    writeFileSync(CONSTANTS, withDefault(source, latest));
    console.error(`Moved the default in src/google/constants.ts to ${latest}.`);
  }
  console.log(`current=${current}`);
  console.log(`latest=${latest}`);
  console.log(`newer=${newer}`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      console.error(err instanceof Error ? err.message : err);
      process.exitCode = 1;
    },
  );
}
