(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.CommitteeSync = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const ENDPOINT = "https://foqysttszgnecdzpkhql.supabase.co/functions/v1/committee-food-sync";
  const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const MISSING = Object.freeze({ missing: true });

  function clone(value) {
    if (value === MISSING) return MISSING;
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }
  function canonical(value) {
    if (value === MISSING) return "__MISSING__";
    if (value === undefined) return "__UNDEFINED__";
    if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
    if (value && typeof value === "object") {
      return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
    }
    return JSON.stringify(value);
  }
  function same(a, b) { return canonical(a) === canonical(b); }
  function randomCode() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => ALPHABET[b & 31]).join("");
  }
  async function call(op, values) {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ op, ...values })
    });
    let data = {};
    try { data = await response.json(); } catch (_) {}
    if (!response.ok) {
      const error = new Error(data.error || "SYNC_REQUEST_FAILED");
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }
  async function health() {
    const response = await fetch(ENDPOINT, { method: "GET", cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "SYNC_BACKEND_UNAVAILABLE");
    return data;
  }
  function isObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }
  function itemKey(item) {
    if (typeof item === "string" || typeof item === "number") return "value:" + String(item);
    if (isObject(item) && typeof item.id === "string" && item.id) return "id:" + item.id;
    return null;
  }
  function mergeThreeWay(base, local, remote) {
    const conflicts = [];
    function merge(b, l, r, path) {
      if (same(l, b)) return clone(r);
      if (same(r, b)) return clone(l);
      if (same(l, r)) return clone(l);

      if (Array.isArray(b) && Array.isArray(l) && Array.isArray(r)) {
        const maps = [b, l, r].map(list => {
          const map = new Map();
          for (const item of list) {
            const key = itemKey(item);
            if (key === null || map.has(key)) return null;
            map.set(key, item);
          }
          return map;
        });
        if (maps.some(x => x === null)) {
          conflicts.push(path || "$");
          return clone(l);
        }
        const order = [];
        for (const list of [b, l, r]) {
          for (const item of list) {
            const key = itemKey(item);
            if (!order.includes(key)) order.push(key);
          }
        }
        const [bm, lm, rm] = maps;
        const result = [];
        for (const key of order) {
          const merged = merge(
            bm.has(key) ? bm.get(key) : MISSING,
            lm.has(key) ? lm.get(key) : MISSING,
            rm.has(key) ? rm.get(key) : MISSING,
            path + "[" + key + "]"
          );
          if (merged !== MISSING && merged !== undefined) result.push(merged);
        }
        return result;
      }

      if (isObject(b) && isObject(l) && isObject(r)) {
        const keys = new Set([...Object.keys(b), ...Object.keys(l), ...Object.keys(r)]);
        const result = {};
        for (const key of keys) {
          const merged = merge(
            Object.prototype.hasOwnProperty.call(b, key) ? b[key] : MISSING,
            Object.prototype.hasOwnProperty.call(l, key) ? l[key] : MISSING,
            Object.prototype.hasOwnProperty.call(r, key) ? r[key] : MISSING,
            path ? path + "." + key : key
          );
          if (merged !== MISSING && merged !== undefined) result[key] = merged;
        }
        return result;
      }

      conflicts.push(path || "$");
      return clone(l);
    }
    return { merged: merge(base, local, remote, ""), conflicts };
  }
  return { ENDPOINT, randomCode, call, health, clone, same, mergeThreeWay };
});
