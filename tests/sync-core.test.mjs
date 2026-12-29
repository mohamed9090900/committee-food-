import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const sync = require("../sync-core.js");

test("generates 16-character codes accepted by the server format", () => {
  const code = sync.randomCode();
  assert.match(code, /^[A-HJ-NP-Z2-9]{16}$/);
});

test("merges independent records from two devices", () => {
  const base = {
    officers: [{ id: "o1", name: "Ali" }],
    items: [{ id: "i1", name: "Rice", price: 10 }],
    days: { "2026-12-29": { date: "2026-12-29", meals: { breakfast: { entries: [] } } } }
  };
  const local = structuredClone(base);
  const remote = structuredClone(base);
  local.officers.push({ id: "o2", name: "Hassan" });
  remote.items[0].price = 12;
  remote.days["2026-12-29"].meals.breakfast.entries.push({ id: "e1", officerId: "o1", qty: 1 });
  const result = sync.mergeThreeWay(base, local, remote);
  assert.deepEqual(result.conflicts, []);
  assert.equal(result.merged.officers.length, 2);
  assert.equal(result.merged.items[0].price, 12);
  assert.equal(result.merged.days["2026-12-29"].meals.breakfast.entries.length, 1);
});

test("keeps a local deletion when remote did not modify the same record", () => {
  const base = { officers: [{ id: "o1", name: "Ali" }, { id: "o2", name: "Mona" }] };
  const local = { officers: [{ id: "o2", name: "Mona" }] };
  const remote = structuredClone(base);
  const result = sync.mergeThreeWay(base, local, remote);
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(result.merged.officers, [{ id: "o2", name: "Mona" }]);
});

test("flags edits to the same record instead of silently replacing either side", () => {
  const base = { items: [{ id: "i1", name: "Rice", price: 10 }] };
  const local = { items: [{ id: "i1", name: "Rice", price: 11 }] };
  const remote = { items: [{ id: "i1", name: "Rice", price: 12 }] };
  const result = sync.mergeThreeWay(base, local, remote);
  assert.equal(result.conflicts.length, 1);
  assert.match(result.conflicts[0], /i1/);
});

test("flags a delete-versus-edit conflict", () => {
  const base = { purchases: [{ id: "p1", total: 100 }] };
  const local = { purchases: [] };
  const remote = { purchases: [{ id: "p1", total: 120 }] };
  const result = sync.mergeThreeWay(base, local, remote);
  assert.equal(result.conflicts.length, 1);
});

test("merges unique string lists", () => {
  const result = sync.mergeThreeWay(["كيلو", "جرام"], ["كيلو", "لتر"], ["كيلو", "جرام", "كوب"]);
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(result.merged, ["كيلو", "لتر", "جرام", "كوب"]);
});
