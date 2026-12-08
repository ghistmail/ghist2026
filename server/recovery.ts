/**
 * recovery.ts — durable store for inbox recovery tokens.
 *
 * Tokens live in memory for speed and are written through to Upstash Redis
 * (REST API, same env vars as stats.ts) with a TTL matching the inbox expiry,
 * so reopen links survive redeploys and restarts. Without Redis configured it
 * falls back to memory only.
 */

const URL_ = process.env.UPSTASH_REDIS_REST_URL;
const TOKEN_ = process.env.UPSTASH_REDIS_REST_TOKEN;
const DURABLE = Boolean(URL_ && TOKEN_);
const PREFIX = "ghist:recover:";

export interface RecoveryEntry { address: string; expiresAt: string }

const memory = new Map<string, RecoveryEntry>();

async function redis(command: (string | number)[]): Promise<any> {
  const res = await fetch(URL_!, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN_}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  if (!res.ok) throw new Error(`Upstash ${res.status}`);
  return (await res.json()).result;
}

export async function saveRecovery(token: string, entry: RecoveryEntry): Promise<void> {
  memory.set(token, entry);
  if (!DURABLE) return;
  const ttl = Math.max(1, Math.ceil((new Date(entry.expiresAt).getTime() - Date.now()) / 1000));
  try {
    await redis(["SET", PREFIX + token, JSON.stringify(entry), "EX", ttl]);
  } catch (err) {
    console.error("Recovery persist failed:", err);
  }
}

export async function getRecovery(token: string): Promise<RecoveryEntry | null> {
  let entry = memory.get(token) ?? null;
  if (!entry && DURABLE) {
    try {
      const raw = await redis(["GET", PREFIX + token]);
      if (raw) {
        entry = JSON.parse(raw) as RecoveryEntry;
        memory.set(token, entry);
      }
    } catch (err) {
      console.error("Recovery lookup failed:", err);
    }
  }
  if (!entry) return null;
  if (new Date(entry.expiresAt).getTime() <= Date.now()) {
    await deleteRecovery(token);
    return null;
  }
  return entry;
}

export async function deleteRecovery(token: string): Promise<void> {
  memory.delete(token);
  if (!DURABLE) return;
  try { await redis(["DEL", PREFIX + token]); } catch (err) { console.error("Recovery delete failed:", err); }
}

export function hasRecoveryInMemory(token: string): boolean { return memory.has(token); }

export function sweepExpiredRecovery(now: number): void {
  for (const [token, entry] of memory) {
    if (now > new Date(entry.expiresAt).getTime()) memory.delete(token);
  }
}
