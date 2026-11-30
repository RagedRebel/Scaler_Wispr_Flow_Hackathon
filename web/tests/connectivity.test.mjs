import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/offline/connectivity.ts", import.meta.url), "utf8");
const js = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { monitorConnection } = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const health = { online: true, mock: false, llm_mock: true };

function setup(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const network = { onLine: true };
  for (const [key, value] of Object.entries({ navigator: network, document: { hidden: false } })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  const requests = [];
  t.mock.method(globalThis, "fetch", (url, { signal }) => {
    assert.equal(url, "/api/health");
    return new Promise((resolve, reject) => {
      requests.push({ ready: () => resolve(Response.json(health)), fail: reject, signal });
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  });
  const states = [];
  const monitor = monitorConnection("/api/health", (status, result) => {
    if (status === "ready") assert.deepEqual(result, health);
    states.push(status);
  });
  t.after(() => monitor.stop());
  return { monitor, states, requests, network, tick: (ms) => t.mock.timers.tick(ms) };
}

test("a warm service opens immediately and a slow background check recovers in place", async (t) => {
  const { monitor, states, requests, tick } = setup(t);
  const initial = monitor.check();
  requests[0].ready();
  assert.equal(await initial, true);
  assert.deepEqual(states, ["ready"]);
  tick(30000);
  tick(5000);
  assert.deepEqual(states, ["ready", "reconnecting"]);
  const shared = monitor.check();
  assert.equal(requests.length, 2);
  requests[1].ready();
  assert.equal(await shared, true);
  assert.deepEqual(states, ["ready", "reconnecting", "ready"]);
});

test("cold start shows wake-up feedback and recovers on an automatic retry", async (t) => {
  const { monitor, states, requests, tick } = setup(t);
  const first = monitor.check();
  tick(5000);
  assert.deepEqual(states, ["waking"]);
  tick(10000);
  assert.equal(await first, false);
  tick(3000);
  assert.equal(requests.length, 2);
  const shared = monitor.check();
  requests[1].ready();
  assert.equal(await shared, true);
  assert.deepEqual(states, ["waking", "ready"]);
});

test("a prolonged outage ends automatic retries at 90 seconds and manual retry opens the app", async (t) => {
  const { monitor, states, requests, tick } = setup(t);
  const first = monitor.check();
  requests[0].fail(new TypeError("Network error"));
  await first;
  tick(3000);
  const retry = monitor.check();
  tick(87000);
  assert.equal(await retry, false);
  assert.equal(states.at(-1), "unavailable");
  const count = requests.length;
  tick(90000);
  assert.equal(requests.length, count);
  const manual = monitor.check();
  assert.equal(states.at(-1), "connecting");
  requests.at(-1).ready();
  assert.equal(await manual, true);
  assert.equal(states.at(-1), "ready");
});

test("device offline cancels an in-flight probe and reconnect starts a fresh check", async (t) => {
  const { monitor, states, requests, network, tick } = setup(t);
  const first = monitor.check();
  network.onLine = false;
  monitor.offline();
  assert.equal(await first, false);
  tick(90000);
  assert.equal(await monitor.check(), false);
  assert.deepEqual(states, ["offline"]);
  network.onLine = true;
  const restored = monitor.check();
  requests[1].ready();
  assert.equal(await restored, true);
  assert.deepEqual(states, ["offline", "connecting", "ready"]);
});
