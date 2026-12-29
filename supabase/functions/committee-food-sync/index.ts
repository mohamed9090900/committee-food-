const BUCKET = "committee-food-sync";
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS, GET",
};
function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...CORS, ...JSON_HEADERS } });
}
function b64(bytes: Uint8Array) {
  let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s);
}
function fromB64(value: string) { return Uint8Array.from(atob(value), c => c.charCodeAt(0)); }
function constantEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false; let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]; return diff === 0;
}
async function derive(password: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 250000, hash: "SHA-256" }, key, 256));
}
function getSecret() {
  const packed = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (packed) {
    try { const keys = JSON.parse(packed); if (typeof keys.default === "string") return keys.default; for (const v of Object.values(keys)) if (typeof v === "string") return v; } catch (_) {}
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  throw new Error("Server storage credentials are not configured");
}
const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceKey = getSecret();
if (!supabaseUrl) throw new Error("SUPABASE_URL is not configured");
const headers = { apikey: serviceKey, authorization: "Bearer " + serviceKey };
async function vaultRpc(name: string, args: Record<string, unknown>) {
  const r = await fetch(supabaseUrl + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!r.ok) {
    const detail = await r.text();
    throw new Error("Vault operation failed (" + r.status + "): " + detail.slice(0, 250));
  }
}
async function storeVaultPassword(code: string, password: string) {
  await vaultRpc("committee_vault_store", { p_code: code, p_password: password });
}
async function deleteVaultPassword(code: string) {
  await vaultRpc("committee_vault_delete", { p_code: code });
}
async function storage(path: string, init: RequestInit = {}) {
  return await fetch(supabaseUrl + "/storage/v1/" + path, { ...init, headers: { ...headers, ...(init.headers || {}) } });
}
async function ensureBucket() {
  const list = await storage("bucket");
  if (!list.ok) {
    const detail = await list.text();
    throw new Error("Storage bucket listing failed (" + list.status + "): " + detail.slice(0, 300));
  }
  const buckets = await list.json();
  if (Array.isArray(buckets) && buckets.some((bucket: any) => bucket.id === BUCKET)) return;
  const created = await storage("bucket", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false, file_size_limit: 4194304, allowed_mime_types: ["application/json"] }),
  });
  if (created.ok) return;
  const detail = await created.text();
  if (created.status === 409 || created.status === 400) {
    const retry = await storage("bucket");
    if (retry.ok) {
      const current = await retry.json();
      if (Array.isArray(current) && current.some((bucket: any) => bucket.id === BUCKET)) return;
    }
  }
  throw new Error("Storage bucket creation failed (" + created.status + "): " + detail.slice(0, 300));
}

function objectPath(path: string) { return "object/" + BUCKET + "/" + path; }
async function readObject(path: string) {
  const r = await storage(objectPath(path));
  if (r.status === 404) return null;
  if (!r.ok) {
    const detail = await r.text();
    if (r.status === 400) {
      try {
        const parsed = JSON.parse(detail);
        if (parsed?.code === "NoSuchKey" || parsed?.error === "not_found" || Number(parsed?.statusCode) === 404) return null;
      } catch (_) {}
    }
    throw new Error("Storage read failed (" + r.status + "): " + detail.slice(0, 250));
  }
  return await r.json();
}

async function writeObject(path: string, value: unknown, upsert = true) {
  const r = await storage(objectPath(path), {
    method: "POST",
    headers: { "content-type": "application/json", "x-upsert": upsert ? "true" : "false" },
    body: JSON.stringify(value),
  });
  if (!r.ok) throw new Error("Storage write failed (" + r.status + "): " + (await r.text()).slice(0, 250));
}
async function removeObject(path: string) {
  const r = await storage("object/" + BUCKET, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ prefixes: [path] }) });
  if (!r.ok && r.status !== 404) console.error("Storage lock cleanup failed", r.status);
}
async function acquireLock(code: string) {
  const path = "locks/" + code + ".json", now = Date.now();
  const payload = { expiresAt: now + 45000, token: crypto.randomUUID() };
  const attempt = async () => await storage(objectPath(path), {
    method: "POST", headers: { "content-type": "application/json", "x-upsert": "false" }, body: JSON.stringify(payload),
  });
  let r = await attempt();
  if (r.ok) return { path, token: payload.token };
  if (r.status !== 409 && r.status !== 400) throw new Error("Sync lock failed (" + r.status + ")");
  const old = await readObject(path);
  if (old && Number(old.expiresAt) < now) {
    await removeObject(path); r = await attempt();
    if (r.ok) return { path, token: payload.token };
  }
  throw new Error("SYNC_BUSY");
}
async function releaseLock(lock: { path: string; token: string } | null) {
  if (!lock) return;
  try { const current = await readObject(lock.path); if (current?.token === lock.token) await removeObject(lock.path); }
  catch (e) { console.error("Could not release sync lock", e); }
}
function validCode(code: unknown) { return typeof code === "string" && /^[A-HJ-NP-Z2-9]{16}$/.test(code); }
function validPassword(password: unknown) { return typeof password === "string" && password.length >= 1 && password.length <= 128; }
function validPayload(payload: any, code: string) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
  if (!payload.id || typeof payload.id !== "string" || payload.syncCode !== code || typeof payload.name !== "string") return false;
  if (!Array.isArray(payload.officers) || !Array.isArray(payload.items) || !Array.isArray(payload.purchases) || !Array.isArray(payload.cashMovements) || !payload.days || typeof payload.days !== "object") return false;
  return JSON.stringify(payload).length <= 3500000;
}
async function verifyPassword(record: any, password: string) {
  if (!record?.password?.salt || !record?.password?.hash) return false;
  return constantEqual(await derive(password, fromB64(record.password.salt)), fromB64(record.password.hash));
}
async function register(code: string, password: string, payload: any) {
  if (!validPassword(password) || !validPayload(payload, code)) return response({ error: "INVALID_SETUP" }, 400);
  const lock = await acquireLock(code);
  try {
    const path = "committees/" + code + ".json", existing = await readObject(path);
    if (existing) return response({ error: "ALREADY_REGISTERED" }, 409);
    const salt = crypto.getRandomValues(new Uint8Array(16)), hash = await derive(password, salt);
    const record = { schemaVersion: 1, code, password: { algorithm: "PBKDF2-SHA256", iterations: 250000, salt: b64(salt), hash: b64(hash) }, failedAttempts: 0, lockedUntil: 0, revision: 1, updatedAt: new Date().toISOString(), payload };
    await storeVaultPassword(code, password);
    try { await writeObject(path, record, false); }
    catch (error) { try { await deleteVaultPassword(code); } catch (cleanupError) { console.error("Vault rollback failed", cleanupError); } throw error; }
    return response({ ok: true, revision: 1, updatedAt: record.updatedAt, passwordStoredInVault: true });
  } finally { await releaseLock(lock); }
}
async function join(code: string, password: string) {
  if (!validPassword(password)) return response({ error: "INVALID_PASSWORD" }, 400);
  const lock = await acquireLock(code);
  try {
    const path = "committees/" + code + ".json", record = await readObject(path);
    if (!record) return response({ error: "COMMITTEE_NOT_FOUND" }, 404);
    if (Number(record.lockedUntil) > Date.now()) return response({ error: "TOO_MANY_ATTEMPTS" }, 429);
    if (!(await verifyPassword(record, password))) {
      record.failedAttempts = Number(record.failedAttempts || 0) + 1;
      if (record.failedAttempts >= 8) record.lockedUntil = Date.now() + 10 * 60 * 1000;
      await writeObject(path, record);
      return response({ error: "WRONG_PASSWORD", attemptsRemaining: Math.max(0, 8 - record.failedAttempts) }, 401);
    }
    await storeVaultPassword(code, password);
    if (record.failedAttempts || record.lockedUntil) { record.failedAttempts = 0; record.lockedUntil = 0; await writeObject(path, record); }
    return response({ ok: true, revision: record.revision, updatedAt: record.updatedAt, payload: record.payload, passwordStoredInVault: true });
  } finally { await releaseLock(lock); }
}
async function sync(code: string, password: string, payload: any, baseRevision: number) {
  if (!validPassword(password) || !validPayload(payload, code) || !Number.isInteger(baseRevision) || baseRevision < 1) return response({ error: "INVALID_SYNC" }, 400);
  const lock = await acquireLock(code);
  try {
    const path = "committees/" + code + ".json", record = await readObject(path);
    if (!record) return response({ error: "COMMITTEE_NOT_FOUND" }, 404);
    if (Number(record.lockedUntil) > Date.now()) return response({ error: "TOO_MANY_ATTEMPTS" }, 429);
    if (!(await verifyPassword(record, password))) {
      record.failedAttempts = Number(record.failedAttempts || 0) + 1;
      if (record.failedAttempts >= 8) record.lockedUntil = Date.now() + 10 * 60 * 1000;
      await writeObject(path, record);
      return response({ error: "WRONG_PASSWORD" }, 401);
    }
    await storeVaultPassword(code, password);
    record.failedAttempts = 0; record.lockedUntil = 0;
    if (Number(record.revision) !== baseRevision) {
      await writeObject(path, record);
      return response({ error: "REVISION_CONFLICT", revision: record.revision, updatedAt: record.updatedAt, payload: record.payload }, 409);
    }
    record.payload = payload; record.revision = Number(record.revision) + 1; record.updatedAt = new Date().toISOString();
    await writeObject(path, record);
    return response({ ok: true, revision: record.revision, updatedAt: record.updatedAt, passwordStoredInVault: true });
  } finally { await releaseLock(lock); }
}

async function destroy(code: string, password: string, confirm: string) {
  if (!validPassword(password) || confirm !== code) return response({ error: "DELETE_NOT_CONFIRMED" }, 400);
  const lock = await acquireLock(code);
  try {
    const path = "committees/" + code + ".json", record = await readObject(path);
    if (!record) return response({ error: "COMMITTEE_NOT_FOUND" }, 404);
    if (!(await verifyPassword(record, password))) return response({ error: "WRONG_PASSWORD" }, 401);
    await deleteVaultPassword(code);
    await removeObject(path);
    return response({ ok: true, deleted: true });
  } finally { await releaseLock(lock); }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method === "GET") {
    try { await ensureBucket(); return response({ ok: true, service: "committee-food-sync", storage: "private" }); }
    catch (e) { console.error(e); return response({ error: "SYNC_BACKEND_UNAVAILABLE" }, 503); }
  }
  if (req.method !== "POST") return response({ error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    await ensureBucket();
    const body = await req.json(), op = body?.op, code = body?.code, password = body?.password;
    if (op !== "create" && op !== "join" && op !== "sync" && op !== "delete") return response({ error: "INVALID_OPERATION" }, 400);
    if (!validCode(code)) return response({ error: "INVALID_CODE" }, 400);
    if (op === "create") return await register(code, password, body.payload);
    if (op === "join") return await join(code, password);
    if (op === "delete") return await destroy(code, password, body.confirm);
    return await sync(code, password, body.payload, Number(body.baseRevision));
  } catch (e) {
    if (String(e?.message || e) === "SYNC_BUSY") return response({ error: "SYNC_BUSY" }, 409);
    console.error("committee-food-sync request failed", e);
    return response({ error: "SYNC_BACKEND_ERROR" }, 500);
  }
});
