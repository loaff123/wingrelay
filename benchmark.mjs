import { solve, greedy, overlap, score, network } from "./solve.mjs";
import { execFileSync } from "node:child_process";
import { cpus } from "node:os";
import assert from "node:assert/strict";
const methods = { optimal: solve, greedy, overlap };
function generate(seed, n = 48) {
  let s = seed;
  function rnd(m) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s >>> 5) % m;
  }
  const zones = Array.from({ length: 4 + (seed % 5) }, (_, i) => "Z" + i);
  const times = zones.map((_, i) =>
    zones.map((_, j) => (i === j ? 0 : rnd(6) === 0 ? null : 3 + rnd(44))),
  );
  const calls = [];
  let t = 0;
  while (n) {
    const h = Math.min(n, 1 + rnd(3));
    calls.push(["T" + n, t, t + 10 + rnd(70), rnd(zones.length), h]);
    n -= h;
    t += rnd(36);
  }
  return { zones, times, buffer: seed % 22, calls };
}
function run(j, m) {
  const t = performance.now();
  const p = methods[m](j);
  const ms = +(performance.now() - t).toFixed(3);
  assert(ms < 4000);
  if (m === "overlap") return { crew: p, ms };
  const { crew, walk, slack } = score(network(j), p.tracks, j.buffer);
  assert.deepEqual([crew, walk, slack], [p.crew, p.walk, p.slack]);
  return { crew, walk, slack, ms };
}
function order(a, b) {
  assert(a.optimal.crew >= a.overlap.crew);
  const x = a.optimal,
    y = a.greedy;
  const d = x.crew - y.crew || y.slack - x.slack || x.walk - y.walk;
  assert(d <= 0);
  return d;
}
const [, file, method, kind] = process.argv;
if (method) {
  let j = generate(20261227, 400);
  if (kind === "dense")
    j.calls = Array.from({ length: 400 }, (_, i) => [
      "T" + i,
      i * 60,
      i * 60 + 12,
      i % j.zones.length,
      1,
    ]);
  if (kind === "simultaneous")
    j.calls = Array.from({ length: 100 }, (_, i) => ["T" + i, 0, 15, 0, 4]);
  const r = run(j, method);
  r.rssKiB = process.resourceUsage().maxRSS;
  assert(r.rssKiB < 262144);
  console.log(JSON.stringify(r));
} else {
  const keys = Object.keys(methods),
    stress = {},
    paired = [];
  for (const key of ["mixed", "dense", "simultaneous"]) {
    stress[key] = Object.fromEntries(
      keys.map((m) => [
        m,
        JSON.parse(
          execFileSync(process.execPath, [file, m, key], { timeout: 8000 }),
        ),
      ]),
    );
    order(stress[key]);
  }
  const summary = {
    fewer: 0,
    tiedCrew: 0,
    allTied: 0,
    overlapShort: 0,
    moreWalking: 0,
    lessSlack: 0,
  };
  for (let seed = 700; seed < 850; seed++) {
    const j = generate(seed);
    keys.push(keys.shift());
    const a = { seed };
    for (const k of keys) a[k] = run(j, k);
    if (!order(a)) summary.allTied++;
    summary[a.optimal.crew < a.greedy.crew ? "fewer" : "tiedCrew"]++;
    if (a.optimal.crew > a.overlap.crew) summary.overlapShort++;
    if (a.optimal.walk > a.greedy.walk) summary.moreWalking++;
    if (a.optimal.slack < a.greedy.slack) summary.lessSlack++;
    paired.push(a);
  }
  console.log(
    JSON.stringify(
      {
        node: process.version,
        cpu: cpus()[0].model,
        platform: process.platform,
        stress,
        summary,
        paired,
      },
      null,
      2,
    ),
  );
}
