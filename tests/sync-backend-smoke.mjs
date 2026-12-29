import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const endpoint = "https://foqysttszgnecdzpkhql.supabase.co/functions/v1/committee-food-sync";
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const bytes = randomBytes(16);
const code = Array.from(bytes, b => alphabet[b & 31]).join("");
const password = "A";
const request = async body => {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  let data = {};
  try { data = await response.json(); } catch (_) {}
  return { status: response.status, data };
};
let created = false;
try {
  const health = await fetch(endpoint);
  assert.equal(health.status, 200, "sync service and private bucket must be available");
  const payload = {
    id: "qa-" + code,
    syncCode: code,
    name: "QA Committee " + code,
    status: "active",
    officers: [],
    units: ["كيلو"],
    items: [],
    purchases: [],
    cashMovements: [],
    days: {},
    shiftOfficerIds: [],
    closingOfficerIds: []
  };
  const registration = await request({ op: "create", code, password, payload });
  assert.equal(registration.status, 200, JSON.stringify(registration.data));
  assert.equal(registration.data.revision, 1);
  assert.equal(registration.data.passwordStoredInVault, true, "new committee password must be stored in Vault");
  created = true;

  const wrong = await request({ op: "join", code, password: "Wrong-password-000" });
  assert.equal(wrong.status, 401, "wrong password must fail");

  const joinA = await request({ op: "join", code, password });
  assert.equal(joinA.status, 200, JSON.stringify(joinA.data));
  assert.equal(joinA.data.payload.name, payload.name);
  assert.equal(joinA.data.passwordStoredInVault, true, "successful join must keep the Vault password in sync");

  const fromDeviceA = { ...payload, name: "Updated on device A" };
  const saveA = await request({ op: "sync", code, password, baseRevision: 1, payload: fromDeviceA });
  assert.equal(saveA.status, 200, JSON.stringify(saveA.data));
  assert.equal(saveA.data.revision, 2);
  assert.equal(saveA.data.passwordStoredInVault, true, "successful sync must confirm Vault persistence");

  const stale = { ...payload, name: "Stale write from device B" };
  const conflict = await request({ op: "sync", code, password, baseRevision: 1, payload: stale });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.data.error, "REVISION_CONFLICT");
  assert.equal(conflict.data.payload.name, "Updated on device A");

  const joinB = await request({ op: "join", code, password });
  assert.equal(joinB.status, 200);
  assert.equal(joinB.data.payload.name, "Updated on device A");

  const saveB = await request({ op: "sync", code, password, baseRevision: 2, payload: { ...joinB.data.payload, name: "Updated on device B" } });
  assert.equal(saveB.status, 200);
  assert.equal(saveB.data.revision, 3);

  const deleted = await request({ op: "delete", code, password, confirm: code });
  assert.equal(deleted.status, 200, JSON.stringify(deleted.data));
  assert.equal(deleted.data.deleted, true);
  created = false;
  console.log("Live sync checks passed: health, create, wrong password, join, upload, stale-write conflict, second-device download, version increment and cleanup.");
} finally {
  if (created) await request({ op: "delete", code, password, confirm: code });
}
