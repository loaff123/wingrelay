function check(v, key) {
  if (!v) throw RangeError(key);
}
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const label = (v) =>
  typeof v === "string" &&
  /^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,23}$/u.test(v) &&
  v.trim() === v;
const arr = (n, f) => Array.from({ length: n }, (_, i) => f(i));
export function validate(j) {
  check(
    j &&
      typeof j === "object" &&
      Object.keys(j).sort().join() === "buffer,calls,times,zones",
    "fields",
  );
  const { zones: z, times: t, buffer: b, calls: c } = j;
  check(
    Array.isArray(z) &&
      int(z.length, 1, 16) &&
      [...z].every(label) &&
      new Set(z).size === z.length,
    "zones",
  );
  check(int(b, 0, 3600), "buffer");
  check(Array.isArray(t) && t.length === z.length, "times");
  for (const [i, r] of t.entries())
    check(
      Array.isArray(r) &&
        r.length === z.length &&
        [...r].every((v, k) =>
          i === k ? v === 0 : v === null || int(v, 1, 86400),
        ),
      "times row " + (i + 1),
    );
  check(Array.isArray(c) && int(c.length, 1, 400), "calls");
  let last = 0,
    n = 0;
  const ids = new Set();
  for (const [i, r] of c.entries()) {
    check(
      Array.isArray(r) &&
        r.length === 5 &&
        label(r[0]) &&
        !ids.has(r[0]) &&
        int(r[1], last, 86399) &&
        int(r[2], r[1] + 1, 86400) &&
        int(r[3], 0, z.length - 1) &&
        int(r[4], 1, 4),
      "call " + (i + 1),
    );
    ids.add(r[0]);
    last = r[1];
    n += r[4];
  }
  check(n <= 400, "400 hands");
  return j;
}
export function parse(s) {
  check(
    typeof s === "string" &&
      s.length <= 200000 &&
      new TextEncoder().encode(s).length <= 200000,
    "file size",
  );
  let j;
  try {
    j = JSON.parse(s.replace(/^\uFEFF/, ""), (_, v) =>
      Object.is(v, -0) ? 0 : v,
    );
  } catch {
    throw RangeError("JSON");
  }
  return validate(j);
}
export function network(job) {
  const { times, calls, zones } = validate(job),
    n = zones.length;
  const dist = times.map((row) => row.map((v) => v ?? Infinity)),
    via = arr(n, () => arr(n, (i) => i));
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const d = dist[i][k] + dist[k][j];
        if (d < dist[i][j]) {
          dist[i][j] = d;
          via[i][j] = via[i][k];
        }
      }
  const slots = calls.flatMap(([id, start, end, zone, hands]) =>
    arr(hands, (k) => ({ id, start, end, zone, hand: k + 1 })),
  );
  function route(i, j) {
    if (!Number.isFinite(dist[i][j])) return [];
    const path = [i];
    while (i !== j) {
      i = via[i][j];
      path.push(i);
    }
    return path;
  }
  const walk = (i, j) => dist[slots[i].zone][slots[j].zone];
  const gap = slots.map((a, i) =>
    Float64Array.from(slots, (b, j) => b.start - a.end - walk(i, j)),
  );
  return { slots, walk, gap, route };
}
// Maximum matching in the split graph. Start alternating reachability
// at unmatched left vertices to extract a maximum antichain.
function cover(gap, b, witness = false) {
  const n = gap.length,
    R = new Int32Array(n).fill(-1),
    vis = new Int32Array(n).fill(-1);
  let crew = n;
  function augment(i, stamp) {
    for (let j = i + 1; j < n; j++)
      if (gap[i][j] >= b && vis[j] !== stamp) {
        vis[j] = stamp;
        if (R[j] === -1 || augment(R[j], stamp)) {
          R[j] = i;
          return true;
        }
      }
    return false;
  }
  for (let i = 0; i < n; i++) if (augment(i, i)) crew--;
  if (!witness) return { crew };
  const left = new Uint8Array(n).fill(1),
    right = new Uint8Array(n),
    q = [];
  for (const i of R) if (i >= 0) left[i] = 0;
  for (let i = 0; i < n; i++) if (left[i]) q.push(i);
  for (const i of q)
    for (let j = i + 1; j < n; j++)
      if (gap[i][j] >= b && !right[j]) {
        right[j] = 1;
        if (!left[R[j]]) {
          left[R[j]] = 1;
          q.push(R[j]);
        }
      }
  const block = arr(n, (i) => i).filter((i) => left[i] && !right[i]);
  check(block.length === crew, "cut");
  const next = new Int32Array(n).fill(-1),
    tracks = [];
  for (let j = 0; j < n; j++) if (R[j] !== -1) next[R[j]] = j;
  for (let i = 0; i < n; i++)
    if (R[i] === -1) {
      const t = [];
      for (let k = i; k !== -1; k = next[k]) t.push(k);
      tracks.push(t);
    }
  return { crew, block, tracks };
}
// Rectangular shortest augmenting paths (Hungarian). Exactly crew
// unmatched left slots are possible using the extra zero-cost columns.
const forbidden = 1e9;
function minimum(net, crew, b) {
  const { gap, walk } = net,
    n = gap.length,
    m = n + crew;
  const row = new Float64Array(n + 1),
    col = new Float64Array(m + 1),
    mate = new Int32Array(m + 1),
    prev = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    mate[0] = i;
    let j = 0;
    const best = new Float64Array(m + 1).fill(Infinity),
      seen = new Uint8Array(m + 1);
    do {
      seen[j] = 1;
      const r = mate[j];
      let d = Infinity,
        k = 0;
      for (let v = 1; v <= m; v++)
        if (!seen[v]) {
          const cost =
            v > n ? 0 : gap[r - 1][v - 1] >= b ? walk(r - 1, v - 1) : forbidden;
          const x = cost - row[r] - col[v];
          if (x < best[v]) {
            best[v] = x;
            prev[v] = j;
          }
          if (best[v] < d) {
            d = best[v];
            k = v;
          }
        }
      for (let v = 0; v <= m; v++)
        if (seen[v]) {
          row[mate[v]] += d;
          col[v] -= d;
        } else best[v] -= d;
      j = k;
    } while (mate[j]);
    do {
      const k = prev[j];
      mate[j] = mate[k];
      j = k;
    } while (j);
  }
  const next = new Int32Array(n).fill(-1);
  for (let j = 1; j <= n; j++) if (mate[j]) next[mate[j] - 1] = j - 1;
  const tracks = [];
  for (let k = 0; k < n; k++)
    if (!mate[k + 1]) {
      const path = [];
      for (let i = k; i >= 0; i = next[i]) {
        check(path.length < n, "cycle");
        path.push(i);
      }
      tracks.push(path);
    }
  return {
    tracks,
    dual: { row: Array.from(row.slice(1)), col: Array.from(col.slice(1)) },
  };
}
export function score(net, tracks, b) {
  const seen = new Set();
  let slack = Infinity,
    walk = 0;
  check(Array.isArray(tracks), "tracks");
  for (const t of tracks) {
    check(Array.isArray(t) && t.length, "empty track");
    let prev = null;
    for (const i of t) {
      check(int(i, 0, net.slots.length - 1) && !seen.has(i), "hand");
      seen.add(i);
      if (prev !== null) {
        const g = net.gap[prev][i];
        check(
          g >= b,
          "transfer " + net.slots[prev].id + " → " + net.slots[i].id,
        );
        slack = Math.min(slack, g);
        walk += net.walk(prev, i);
      }
      prev = i;
    }
  }
  check(seen.size === net.slots.length, "missing");
  return {
    crew: tracks.length,
    walk,
    slack: slack === Infinity ? null : slack,
  };
}
export function audit(job, p) {
  const net = network(job),
    n = net.slots.length;
  const s = score(net, p.tracks, job.buffer);
  for (const k of Object.keys(s)) check(s[k] === p[k], "score " + k);
  function incompatible(set, b) {
    check(
      Array.isArray(set) &&
        [...set].every((i) => int(i, 0, n - 1)) &&
        new Set(set).size === set.length,
      "block",
    );
    for (const i of set)
      for (const j of set) check(net.gap[i][j] < b, "compatible pair");
  }
  incompatible(p.block, job.buffer);
  check(p.block.length === p.crew, "count");
  incompatible(p.tighter, p.slack + 1);
  check(
    p.slack === null ? p.tighter.length === 0 : p.tighter.length > p.crew,
    "slack proof",
  );
  check(
    Array.isArray(p.extraTracks) && p.extraTracks.length === p.tighter.length,
    "tighter count",
  );
  if (p.slack !== null) score(net, p.extraTracks, p.slack + 1);
  const { row, col } = p.dual;
  check(Array.isArray(row) && Array.isArray(col), "dual type");
  check(
    row.length === n &&
      col.length === n + p.crew &&
      [...row, ...col].every((v) => int(v, -1e9, 1e9)) &&
      col.every((v) => v <= 0),
    "dual shape",
  );
  for (let i = 0; i < n; i++)
    for (let j = 0; j < col.length; j++) {
      if (j < n && net.gap[i][j] < (p.slack ?? job.buffer)) continue;
      check(
        row[i] + col[j] <= (j >= n ? 0 : net.walk(i, j)),
        "dual inequality",
      );
    }
  check([...row, ...col].reduce((a, b) => a + b, 0) === p.walk, "dual value");
  return true;
}
export function solve(job) {
  const net = network(job),
    { gap } = net;
  const { crew, block } = cover(gap, job.buffer, true);
  let lo = job.buffer,
    hi = 86400;
  if (crew < gap.length)
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cover(gap, mid).crew === crew) lo = mid;
      else hi = mid;
    }
  const { block: tighter, tracks: extraTracks } =
    crew === gap.length ? { block: [], tracks: [] } : cover(gap, hi, true);
  // With no feasible transfers every row ends a track and zero potentials suffice.
  const { tracks, dual } =
    crew === gap.length
      ? {
          tracks: arr(crew, (i) => [i]),
          dual: { row: Array(crew).fill(0), col: Array(2 * crew).fill(0) },
        }
      : minimum(net, crew, lo);
  const p = {
    ...score(net, tracks, job.buffer),
    tracks,
    block,
    tighter,
    extraTracks,
    dual,
  };
  audit(job, p);
  return p;
}
export function greedy(job) {
  const net = network(job),
    tracks = [];
  for (const i of net.slots.keys()) {
    let best = null,
      d = Infinity;
    for (const t of tracks) {
      const j = t.at(-1);
      if (net.gap[j][i] >= job.buffer && net.walk(j, i) < d) {
        best = t;
        d = net.walk(j, i);
      }
    }
    if (best) best.push(i);
    else tracks.push([i]);
  }
  return { ...score(net, tracks, job.buffer), tracks };
}
export function overlap(job) {
  const { calls } = validate(job);
  return Math.max(
    ...calls.map(([, t]) =>
      calls.reduce((a, [, s, e, , h]) => a + (s <= t && t < e ? h : 0), 0),
    ),
  );
}
export function report(job) {
  return {
    format: "WingRelay/1",
    job,
    plan: solve(job),
    greedy: greedy(job),
    overlap: overlap(job),
  };
}
export function rows(job, plan) {
  const net = network(job);
  score(net, plan.tracks, job.buffer);
  return plan.tracks.flatMap((t, k) =>
    t.map((i, u) => {
      const a = net.slots[i],
        j = t[u - 1],
        route = u ? net.route(net.slots[j].zone, a.zone) : [];
      return [
        k + 1,
        a.id,
        a.hand,
        a.start,
        a.end,
        job.zones[a.zone],
        route.map((x) => job.zones[x]).join(" > "),
        u ? net.walk(j, i) : 0,
        u ? net.gap[j][i] : "",
      ];
    }),
  );
}
export function card(job, p) {
  return (
    "track,cue,hand,start_s,end_s,zone,route,walk_s,slack_s\r\n" +
    rows(job, p)
      .map((r) => r.join(","))
      .join("\r\n") +
    "\r\n"
  );
}
// Reassign the first column in an exported card. Recompute all derived fields.
export function checkCard(j, s) {
  const net = network(j);
  check(typeof s === "string" && s.length <= 1200000, "CSV size");
  const [header, ...lines] = s
    .replace(/^\uFEFF/, "")
    .replace(/\r?\n$/, "")
    .split(/\r?\n/);
  check(
    header === "track,cue,hand,start_s,end_s,zone,route,walk_s,slack_s",
    "CSV header",
  );
  check(lines.length === net.slots.length, "CSV rows");
  const tracks = [];
  for (const [k, line] of lines.entries()) {
    const fields = line.split(","),
      [num, id, hand, start, end, zone] = fields;
    const i = net.slots.findIndex(
      (x) => x.id === id && String(x.hand) === hand,
    );
    const a = net.slots[i];
    check(
      fields.length === 9 &&
        /^[1-9]\d{0,2}$/.test(num) &&
        Number(num) <= lines.length &&
        a &&
        String(a.start) === start &&
        String(a.end) === end &&
        j.zones[a.zone] === zone,
      "CSV row " + (k + 2),
    );
    (tracks[Number(num) - 1] ??= []).push(i);
  }
  for (const t of tracks) {
    check(t, "track numbers");
    t.sort((a, b) => a - b);
  }
  return { ...score(net, tracks, j.buffer), tracks };
}
export function readPlot(s) {
  let obj;
  try {
    obj = JSON.parse(s.replace(/^\uFEFF/, ""));
  } catch {
    throw RangeError("JSON");
  }
  if (obj?.format !== "WingRelay/1") return parse(s);
  const job = validate(obj.job);
  check(JSON.stringify(obj) === JSON.stringify(report(job)), "report mismatch");
  return job;
}
