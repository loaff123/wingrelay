# Wardrobe tracks under fixed call times

## Scope and evidence

The [Seattle Rep account of dressing tracks](https://seattlerep.blogspot.com/2009/10/ch-ch-changes.html) describes assigning dressers to tracks. The [Open Air Theatre role description](https://openairtheatre.com/uploads/files/Wardrobe-Dresser-Recruitment-Pack.pdf) includes logging plots and assisting quick changes. A [costume plot guide](https://backstageos.com/resources/guides/how-to-track-costumes-and-quick-changes/) explains tracking and timing changes. Here the additional question is whether one crew can actually cover the timed changes at different locations. These sources motivate the problem. No production data, code or graphics were copied. All times and names in the examples are synthetic.

## What the result proves

Expand each call into one slot per person in input order. Half-open work intervals have positive duration. Each track starts in position and may end at any slot. Walking is directed. Floyd–Warshall takes the minimum over routes, even if no direct walk exists. For slots i and j, define

    gap(i,j) = start(j) − end(i) − shortestWalk(i,j)

An unreachable transfer has negative infinite gap. An edge exists if the gap is at least the required margin b. The relation is transitive by the shortest path triangle inequality, positive call durations and nonnegative margins. There are no cycles. This matters because a pair without an edge cannot share a track even through intervening calls.

1. **Crew.** Split each slot into a left predecessor and a right successor. Match permitted links by augmenting paths. A matching of size M joins n slots into n−M tracks. Conversely each track partition yields such a matching. From unmatched left slots follow alternating paths. Slots reached on the left but not the right form a maximum incompatible set. The code verifies all pairs and checks that the set size equals the number of tracks. This direct check supplies a lower bound even without trusting the matching algorithm.
2. **Margin.** Feasibility with the same crew is monotone as b increases. Binary search integer seconds below 86,400. A plan attaining the winning margin and a larger incompatible set at one more second certify the boundary. At that higher margin a second set of tracks also proves sufficiency. When no transfers are possible, slack is null and both higher-margin lists are empty.
3. **Walking.** Fix the winning margin. Match every left slot to a distinct successor or to one of K zero-cost end columns, where K is minimum crew. Exactly K ends are necessary. Real edges cost walking seconds. Rectangular Hungarian assignment minimises their sum. Invalid edges cost one billion internally, above the 34,560,000-second bound on a feasible objective. They are excluded from the proof. For a plot with no links, singleton tracks and zero prices suffice.

The report stores zero-based slot arrays in `tracks`, `block`, `tighter` and `extraTracks`. The last two refer to the higher margin. Row potentials u are unrestricted, column potentials v are nonpositive. Each allowed pair satisfies uᵢ + vⱼ ≤ costᵢⱼ. Summing all potentials lower-bounds any assignment because unused columns have nonpositive prices. Equality with the observed walking time certifies optimality. Call `audit(job, report.plan)` from solve.mjs to check coverage, timing, both bounds, higher-margin tracks and dual inequalities without running either matching algorithm. CLI verification also regenerates the report. The browser expects its original report structure and field order.

For Z zones and n assignments, shortest paths cost O(Z³), repeated matching and final assignment O(n³ log 86400) in the worst case, and space O(Z² + n²). The UI runs on the main thread. Long plots scroll horizontally. On extreme time scales a one-second slot may appear as a hairline. Use the arrow keys or select a cue in the sheets for precise times. The model assumes stationary zones and constant walking times. Results do not cover time-varying closures, double-booked performers, actor travel or labour rules.

## Controls and acceptance

| Check | Observed |
|---|---|
| Independent enumeration, ≥1,200 jobs | 1,609 passed, 133,501 feasible partitions, 852 jobs with transfers |
| Adversarial results | Python rejected 18 mutations. CLI rejects the shortened [witness](evidence/damaged.json) |
| Paired benchmark, ≥100 jobs | 150 jobs of 48 slots each. No worse ordered score against nearest free |
| Stress, 400 slots, <4 s and <256 MiB peak RSS per method | All nine fresh processes passed |
| Product | Four viewport widths, English and Simplified Chinese, keyboard input, JSON import and export, CSV changes, error handling, print CSS, reload and console |

The [Python oracle](reference.py) uses repeated edge relaxation, enumerates every feasible partition in first-appearance order and checks the maximum incompatible set at the next margin by subset enumeration. It also checks walking prices and higher-margin coverage. Seed 20261227, 1,600 random plots with up to eight slots plus nine directed fixtures. See [output](evidence/reference.json). An early checker allowed a shortened higher-margin set as long as it exceeded K. The four-slot regression now requires a matching upper witness too. Another regression covers a dresser who skips the middle call to avoid an unnecessary trip.

The matinee is a deliberately selected illustration. Starting with [equal.json](examples/equal.json), use a 32-bit LCG seeded at 4521, updating s to (1664525s + 1013904223) mod 2³² per draw. Take floor(s/64) modulo the specified bound. Start each candidate at second zero. In cue order keep names and demands and draw duration 22 + draw(20), zone draw(4), then advance the start by 10 + draw(25). Candidate 785 illustrates both gaps. Its 5 dressers walk 75 seconds total, versus 6 walking 79 seconds for nearest free. That extra person permits a 22-second tightest margin versus 17. Peak concurrency is 4. The original fixture ties at 5 dressers. Optimisation lifts its tightest margin from 9 to 15 seconds but increases walking from 36 to 88 seconds.

### Broader results

[Raw measurements](evidence/benchmark.json) use seeds 700–849, the same input and time allowance for each method, rotating run order. Nearest free reuses a feasible track with shortest walk, breaking ties by creation order. Overlap counts concurrent hands, ignoring transit and margin. It is a lower bound only. It was short on 140 of 150 plots.

- The optimum used fewer dressers on **7** plots and tied on **143**. Seed 720 tied all three objectives.
- It increased walking on 44 plots and reduced slack on two. Seed 715 saved one person but reduced slack from 13 to 12 seconds and raised walking from 84 to 149 seconds.
- No estimate of savings in working theatres follows from these generated inputs.

Stress seed 20261227, Linux, AMD EPYC 9V74, Node 24.22.3. One observation per fresh process. Time covers the strategy including internal checks, excluding process launch. RSS includes the subsequent feasibility check. These measurements vary across runs.

| 400 assignments | Exact ms | Peak RSS KiB, exact | Nearest ms | Overlap ms |
|---|---:|---:|---:|---:|
| Mixed | 280.547 | 44,236 | 21.078 | 10.984 |
| One every minute | 68.388 | 44,564 | 20.632 | 8.012 |
| All simultaneous | 52.063 | 43,716 | 30.651 | 3.765 |

## Browser reproduction and rights

After the README checks, use Chromium on PATH, Python 3.12 with venv and npm. Versions are in runtime.lock, requirements.txt and qa/package-lock.json. Use a new screenshot directory. To exercise the deployed site, run browser.py again with a different directory and `--live`.

```sh
python3 -m venv ../env
../env/bin/python -m pip install -r requirements.txt
npm ci --prefix qa --ignore-scripts
../env/bin/python -I -B browser.py ../shots
../env/bin/python -I -B a11y.py
```

[Browser tests](evidence/browser.txt) compare served bytes, check downloads against the CLI and include a 400-slot export at 390 px. The staged test also corrupts the sample and retries. Print media CSS was checked without a physical printer. [Axe](evidence/axe.txt) reported no WCAG 2.0/2.1 A/AA violations across ten states and left some contrast checks incomplete. Static palette ratios are 10.58:1 for track labels, 15.47:1 for the editor and 6.27:1 for guide paragraphs. There was no physical phone or screen reader trial. This is not a conformance certification.

Original diagrams, examples and code are MIT licensed. No runtime packages. Separately installed test tools include Playwright (Apache-2.0), greenlet (MIT and PSF), pyee (MIT), typing_extensions (PSF) and axe-core (MPL-2.0). Release archives include no dependency trees.
