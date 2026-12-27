import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import {
  validate,
  parse,
  solve,
  report,
  network,
  score,
  card,
  checkCard,
  readPlot,
  audit,
} from "./solve.mjs";
import { clock, timeline } from "./timeline.mjs";
const path = "examples/matinee.json";
const raw = (f) => readFileSync(f, "utf8");
const job = parse(raw(path)),
  expected = JSON.parse(raw("evidence/report.json")),
  p = expected.plan;
const demo = {
  zones: ["A"],
  times: [[0]],
  buffer: 0,
  calls: [
    ["a", 0, 1, 0, 2],
    ["b", 1, 2, 0, 2],
  ],
};
const cli = (...args) =>
  spawnSync(process.execPath, ["cli.mjs", ...args], { encoding: "utf8" });
test("fixed matinee exposes both gaps", () => {
  assert.deepEqual(report(job), expected);
  assert.deepEqual(
    [expected.overlap, p.crew, expected.greedy.crew, p.slack, p.walk],
    [4, 5, 6, 17, 75],
  );
  assert.equal(solve({ ...job, buffer: 17 }).crew, 5);
  assert.equal(solve({ ...job, buffer: 18 }).crew, 6);
  assert.equal(p.tighter.length, 6);
  assert.equal(score(network(job), p.extraTracks, 18).crew, 6);
});
test("retained rehearsal tie costs more walking", () => {
  const { plan, greedy } = report(parse(raw("examples/equal.json")));
  assert.equal(plan.crew, greedy.crew);
  assert(plan.slack > greedy.slack && plan.walk > greedy.walk);
});
test("minimum tick, free first call and half-open ends", () => {
  const opt = solve(demo);
  assert.deepEqual(
    [opt.crew, opt.slack, opt.walk, opt.tighter.length],
    [2, 0, 0, 4],
  );
  const delayed = solve({ ...demo, buffer: 1 });
  assert.equal(delayed.crew, 4);
  assert.equal(delayed.slack, null);
  assert.deepEqual(delayed.extraTracks, []);
});
test("shortened margin witness still exceeds crew but does not prove the new count", () => {
  const opt = solve(demo);
  opt.tighter.pop();
  assert.throws(() => audit(demo, opt), /tighter count/);
});
test("both width and walking certificates catch edits", () => {
  for (const mutate of [
    (q) => q.dual.row[0]++,
    (q) => (q.dual.col[0] = 1),
    (q) => q.block.pop(),
    (q) => q.block.fill(0),
    (q) => q.tighter.pop(),
    (q) => q.extraTracks[0].pop(),
    (q) => q.tracks[0].reverse(),
    (q) => q.tracks[0].push(0),
    (q) => q.walk++,
    (q) => q.slack++,
  ]) {
    const clone = structuredClone(p);
    mutate(clone);
    assert.throws(() => audit(job, clone), RangeError);
  }
});
test("equal dual sum with an infeasible price is rejected", () => {
  const q = structuredClone(p);
  q.dual.row[0] += 100;
  q.dual.row[1] -= 100;
  assert.throws(() => audit(job, q), /dual inequality/);
});
test("directed shortcut, exact slack, no return", () => {
  const j = {
    zones: ["L", "C", "R"],
    times: [
      [0, 4, 12],
      [null, 0, 3],
      [null, null, 0],
    ],
    buffer: 2,
    calls: [
      ["X", 0, 4, 0, 1],
      ["Y", 13, 15, 2, 1],
      ["Z", 100, 102, 0, 1],
    ],
  };
  const n = network(j);
  assert.deepEqual(n.route(0, 2), [0, 1, 2]);
  assert.deepEqual(n.route(2, 0), []);
  const q = solve(j);
  // X can skip Y and cover Z directly while the other dresser starts on Y.
  assert.deepEqual([q.crew, q.walk, q.slack], [2, 0, 96]);
  assert.equal(solve({ ...j, buffer: 3 }).crew, 2);
  const pair = { ...j, calls: j.calls.slice(0, 2) };
  const r = solve(pair);
  assert.deepEqual([r.crew, r.walk, r.slack], [1, 7, 2]);
  assert.match(card(pair, r), /L > C > R,7,2/);
  assert.equal(solve({ ...pair, buffer: 3 }).crew, 2);
  assert.equal(solve({ ...j, calls: j.calls.slice(1) }).crew, 2);
});
test("long gap can exceed the input buffer slider range", () => {
  const j = {
    ...demo,
    calls: [
      ["X", 0, 1, 0, 1],
      ["Y", 86399, 86400, 0, 1],
    ],
  };
  const q = solve(j);
  assert.equal(q.slack, 86398);
  assert.equal(q.tighter.length, 2);
  assert.equal(clock(86400), "1440:00");
  assert.doesNotMatch(
    timeline(network(j), q, (a) => a),
    /NaN|Infinity/,
  );
});
test("walking cost breaks a nontrivial tie after margin", () => {
  const j = {
    zones: ["A", "B", "C"],
    times: [
      [0, 4, null],
      [3, 0, null],
      [null, null, 0],
    ],
    buffer: 0,
    calls: [
      ["a", 0, 1, 0, 1],
      ["b", 0, 1, 1, 1],
      ["c", 0, 1, 2, 1],
      ["d", 2, 4, 2, 1],
      ["e", 10, 11, 1, 1],
      ["f", 10, 11, 0, 1],
    ],
  };
  const q = solve(j);
  assert.deepEqual([q.crew, q.walk, q.slack], [3, 0, 1]);
  assert.equal(
    score(
      network(j),
      [
        [0, 4],
        [1, 5],
        [2, 3],
      ],
      0,
    ).walk,
    7,
  );
});
test("malformed venue and route definitions", () => {
  for (const fields of [
    { times: [[null]] },
    { times: [[1]] },
    { times: [[0, 1]] },
    { zones: ["A", "A"] },
    { zones: Array(2) },
    { zones: ["=X"] },
    { zones: ["<b>"] },
    { buffer: 3601 },
    { buffer: 1.5 },
    { buffer: -1 },
    { extra: true },
  ]) {
    assert.throws(() => validate({ ...demo, ...fields }), RangeError);
  }
  assert.throws(
    () => validate({ ...job, times: job.times.map((r) => r.map(() => 0)) }),
    /times/,
  );
});
test("duplicate cue, reversed interval, unsorted, missing, oversized and unsafe labels", () => {
  for (const calls of [
    [],
    Array(1),
    demo.calls.toReversed(),
    [demo.calls[0], demo.calls[0]],
    [["A", 0, 1, 1, 1]],
    [["A", 5, 4, 0, 1]],
    [["A", 0, 1, 0, 0]],
    [["+cmd", 0, 1, 0, 1]],
    [["A,B", 0, 1, 0, 1]],
    Array.from({ length: 101 }, (_, i) => ["C" + i, 0, 10, 0, 4]),
  ]) {
    assert.throws(() => validate({ ...demo, calls }), RangeError);
  }
  assert.throws(() => parse(" ".repeat(200001)), /file size/);
  assert.throws(() => parse('{"job":'), /JSON/);
});
test("normalise BOM and signed zero for strict verification", () => {
  const j = parse(
    "\uFEFF" + JSON.stringify(demo).replace('"buffer":0', '"buffer":-0'),
  );
  assert.deepEqual(j, demo);
  assert.deepEqual(JSON.parse(JSON.stringify(report(j))), report(j));
});
test("UTF-8 card, manual change and row order", () => {
  const j = {
    ...demo,
    calls: [
      ["换装", 0, 1, 0, 1],
      ["出口", 1, 3, 0, 1],
    ],
  };
  const s = card(j, solve(j)).replace("1,出口", "2,出口");
  const [head, a, b] = s.split("\r\n");
  const q = checkCard(j, "\uFEFF" + [head, b, a].join("\n"));
  assert.equal(q.crew, 2);
  assert.equal(q.slack, null);
  assert.match(card(j, q), /2,出口,1,1,3,A,,0,/);
});
test("never trust exported route, walk or spare fields", () => {
  const s = card(job, p),
    q = checkCard(job, s.replace("11,24", "0,0"));
  assert.equal(q.walk, 75);
  assert.equal(card(job, q), s);
});
test("reject CSV collisions, omitted hands, wrong zone and stale start times", () => {
  const s = card(job, p);
  for (const v of [
    s.replace("2,Gala,2", "1,Gala,2"),
    s.replace("2,Gala,2", "2,Gala,1"),
    s.replace("East", "West"),
    s.replace("0,23", "1,23"),
    s.split("\n").slice(0, -2).join("\n"),
    s.replace("track", "other"),
  ])
    assert.throws(() => checkCard(job, v), RangeError);
});
test("original JSON restores the plot, damaged witness cannot", () => {
  assert.deepEqual(readPlot(raw("evidence/report.json")), job);
  assert.deepEqual(readPlot(raw(path)), job);
  assert.throws(
    () => readPlot(raw("evidence/damaged.json")),
    /report mismatch/,
  );
});
test("CLI demo, verify, solve and card reproduce exactly", () => {
  assert.equal(cli("demo").stdout, raw("evidence/report.json"));
  assert.equal(cli("solve", path).stdout, raw("evidence/report.json"));
  assert.equal(cli("verify", path, "evidence/report.json").status, 0);
  assert.equal(cli("card", path).stdout, card(job, p));
});
test("CLI returns nonzero on corrupt or incomplete input", () => {
  const r = cli("verify", path, "evidence/damaged.json");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /report mismatch/);
  assert.equal(cli("solve", path, "bad").status, 1);
  assert.equal(cli("check", path, path).status, 1);
});
