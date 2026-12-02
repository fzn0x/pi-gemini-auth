// Tells the user when a newer pi-gemini-auth is on npm. Google changes the Antigravity
// headers now and then, and a release is how new ones reach every install.
//
// npm is asked at most once a day; the answer is kept in update-check.json, so most runs
// make no request at all. Off in CI, or with PI_GEMINI_AUTH_NO_UPDATE_CHECK=1 or
// NO_UPDATE_NOTIFIER=1.

import { isRecord, readJson, writeJsonAtomic } from "./fsutil.ts";
import { storeFiles } from "./store.ts";
import { SERVER_NAME, VERSION } from "./version.ts";

export const UPDATE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const DEFAULT_REGISTRY = "https://registry.npmjs.org";

export interface Update {
  current: string;
  latest: string;
}

export interface UpdateCheckOptions {
  /** The rotator folder, where update-check.json lives. */
  home: string;
  current?: string;
  /** npm registry origin. Default: PI_GEMINI_AUTH_REGISTRY, then registry.npmjs.org. */
  registry?: string;
  now?: number;
  /** Ask npm again once the saved answer is older than this. */
  maxAgeMs?: number;
  timeoutMs?: number;
}

const isSet = (v: string | undefined) => v !== undefined && v !== "" && v !== "0" && v.toLowerCase() !== "false";

export function updateCheckDisabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return isSet(env.PI_GEMINI_AUTH_NO_UPDATE_CHECK) || isSet(env.NO_UPDATE_NOTIFIER) || isSet(env.CI);
}

function parseVersion(v: string): { nums: number[]; pre: string } | undefined {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(v.trim());
  return m ? { nums: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ?? "" } : undefined;
}

/** True when `candidate` is a later version than `current`. Unparseable versions never are. */
export function isNewer(candidate: string, current: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    const x = a.nums[i]!;
    const y = b.nums[i]!;
    if (x !== y) return x > y;
  }
  // Same x.y.z: the release is newer than its prereleases. Prereleases are not ranked further.
  return a.pre === "" && b.pre !== "";
}

async function fetchLatest(registry: string, timeoutMs: number): Promise<string | undefined> {
  try {
    const res = await fetch(`${registry.replace(/\/+$/, "")}/${SERVER_NAME}/latest`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return undefined;
    const body: unknown = await res.json();
    return isRecord(body) && typeof body.version === "string" ? body.version : undefined;
  } catch {
    return undefined;
  }
}

/** The newer release on npm, or undefined when this one is the latest or npm cannot be reached. Never throws. */
export async function checkForUpdate(o: UpdateCheckOptions): Promise<Update | undefined> {
  const current = o.current ?? VERSION;
  const now = o.now ?? Date.now();
  const file = storeFiles(o.home).update;
  try {
    const saved = (await readJson(file)).data;
    let latest = typeof saved.latest === "string" ? saved.latest : undefined;
    const checkedAt = typeof saved.checkedAt === "string" ? Date.parse(saved.checkedAt) : Number.NaN;
    const age = now - checkedAt;
    if (!(age >= 0 && age < (o.maxAgeMs ?? UPDATE_MAX_AGE_MS))) {
      latest = (await fetchLatest(o.registry ?? process.env.PI_GEMINI_AUTH_REGISTRY ?? DEFAULT_REGISTRY, o.timeoutMs ?? 2000)) ?? latest;
      // A failed check is saved too, so an offline machine does not wait on npm at every command.
      await writeJsonAtomic(file, { checkedAt: new Date(now).toISOString(), ...(latest ? { latest } : {}) });
    }
    return latest && isNewer(latest, current) ? { current, latest } : undefined;
  } catch {
    return undefined;
  }
}

export const UPDATE_COMMAND = `npm install -g ${SERVER_NAME}@latest`;
export const RESTART_HINT = `After updating, restart a running rotator: ${SERVER_NAME} stop, then ${SERVER_NAME} start --detach`;

export const updateMessage = (u: Update) => `${SERVER_NAME} ${u.latest} is out (you have ${u.current}). Update: ${UPDATE_COMMAND}`;
