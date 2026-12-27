# WingRelay

[Open WingRelay](https://loaff123.github.io/wingrelay/) · [简体中文](#简体中文)

Boots finishes one second before Encore begins. Crossing from West to Loft takes 22 seconds. A costume plot that counts simultaneous changes misses that conflict.

WingRelay turns timed wardrobe calls and backstage walking times into a set of dresser tracks. Each track is one person's run sheet. For the simulated matinee, the peak overlap is **4**, a nearest-free rule uses **6**, and the minimum feasible crew is **5**. With five dressers the tightest transfer has 17 seconds to spare. Asking for 18 seconds requires a sixth dresser.

## Try a rehearsal

Select a block on the timeline or a cue in the dresser sheets. Stripes show the shortest walk, starting when the previous call ends. Left and right arrows step through assignments in show order. Home and End jump to the first and last. The numbers after # distinguish two or more people needed on one call.

- Switch between **Optimised** and **Nearest free**. The proof below the plot always describes the optimum.
- Try **18 s** and inspect the incompatible assignments. Apply a margin of 5 to restore the original requirement. Each edit recalculates the optimum.
- Choose one track to print it. The CSV always exports all tracks for the selected strategy. To try your own plan, edit the first column and open **Check a manual assignment CSV**. The checker recomputes the route and timing columns.
- Use **Edit plot** to enter a venue or import a plot or original report. Save your plot before reloading. Calculations and files stay in the browser.

## Offline CLI

Node 24, no package installation or network. From the source directory run

```sh
node cli.mjs demo
```

The output matches [report.json](evidence/report.json). The plan has `crew: 5`, `slack: 17` and `walk: 75` in people and seconds. To run and verify your own copy of the [example](examples/matinee.json), use

```sh
node cli.mjs solve examples/matinee.json > result.json
node cli.mjs verify examples/matinee.json result.json
node cli.mjs card examples/matinee.json > tracks.csv
node cli.mjs check examples/matinee.json tracks.csv
```

`verify` compares the complete deterministic report. `check` accepts a different feasible assignment and reports its score alongside the optimum. It exits nonzero if a dresser cannot make a transfer. To run the interface locally, serve the source directory with `python3 -m http.server 8000 --bind 127.0.0.1` and open http://127.0.0.1:8000/. ES modules and the example fetch require HTTP.

## Plot format

```json
{
  "zones": ["West", "Rail", "East"],
  "times": [[0, 12, null], [14, 0, 13], [null, 11, 0]],
  "buffer": 5,
  "calls": [["Cloak", 0, 25, 0, 2], ["Mask", 55, 80, 2, 1]]
}
```

- Use UTF-8 JSON up to 200,000 bytes. Write unique zone names and unique cue IDs of 1–24 characters, starting with a letter or digit. Letters, numbers, spaces, dots, hyphens and underscores are allowed.
- Each row of `times` gives direct walks **from** one zone to all destinations, in zone order. Use 0 on the diagonal, 1–86,400 seconds elsewhere, or null for no direct path. The editor uses a dash for null. A route may pass through other zones. Use 1–16 zones.
- `buffer` is the minimum time left after **every** transfer, including within one zone. Use 0–3,600 seconds. All times must be whole seconds.
- Each call gives cue ID, start, end, **zero-based zone index** and simultaneous dressers (1–4). The editor uses the zone name. Sort by start, preserving any order for ties. Use 0 ≤ start < end ≤ 86,400 and 1–400 total assignments.
- The exported CSV is unquoted UTF-8. Number tracks from 1 without gaps. Leave cue, hand, start, end and zone unchanged. The last three columns are ignored on input and replaced on export. Keep leading zeros in IDs when editing spreadsheets.

The solver first minimises crew, then maximises the smallest transfer margin, then minimises total walking. This can increase walking or reduce slack compared with a larger crew. The first call of each track is pre-positioned. Dressers are interchangeable. The model excludes congestion, skills, breaks, setup outside each call, costume transport and delays. Use rehearsal timings and verify the run sheets in the venue.

## Reproduce

```sh
node --test test.mjs
python3 -I -B reference.py
node benchmark.mjs > measurements.json
python3 -I -B release.py --site ../site.zip
```

Use a fresh ZIP name. See [technical report and browser checks](REPORT.md), [no headcount gain example](examples/equal.json) and [MIT licence](LICENSE).

## 简体中文

Boots 结束到 Encore 开始只有 1 秒，从西侧走到楼上却要 22 秒。仅统计同时换装的人数会漏掉这类冲突。WingRelay 根据固定换装时间、区域之间的单向步行时间和每场所需人数，为每位服装助理生成任务单。

模拟午场同时最多需要 4 人，就近安排使用 6 人，最少可用 5 人。5 人排班中最紧的转场还能剩 17 秒。把要求调到 18 秒就需要 6 人。

- 点选色块或任务表中的名称查看路线。斜线表示步行，井号后是同一任务的人员序号。方向键切换任务，Home 和 End 定位首尾。下方人数证明列出不能交给同一个人的任务。
- 可选择单人打印。CSV 导出当前策略的全部助理。修改第一列编号后，在“检查手动排班 CSV”中复核。编号从 1 开始且连续，任务、人员序号、起止秒数和区域必须匹配。程序会重算最后三列。
- “编辑剧目”支持导入剧目或原始报告 JSON。数据在浏览器内处理，刷新前请先导出。使用 Node 24，在源码目录运行 `node cli.mjs demo` 可直接离线复算。运行 `node cli.mjs card examples/matinee.json > tracks.csv` 导出排班，再用 `node cli.mjs check examples/matinee.json tracks.csv` 复核。
- 参照上方 JSON 示例填写 1–16 个区域。矩阵行是起点，列是终点，对角线为 0，直达步行用 1–86,400 整秒，无直达用 null，网页编辑器填短横线。程序允许经其他区域中转。
- 每项任务依次为唯一名称、开始秒数、结束秒数、从 0 开始的区域编号和同时所需人数（1–4）。网页直接填区域名。按开始时间排序，结束不晚于 86,400 秒，总计最多 400 人次。预留时间为 0–3,600 整秒，同区域也要预留。名称限 1–24 字符，首字符为字母、汉字或数字，文件为 UTF-8。
- 优先减少人数，其次提高最紧转场的余量，再减少总步行时间。可能需要多走路。每位助理首场提前就位，假设人员可互换，未考虑技能、休息、通道拥堵、额外服装搬运或突发延误。请在现场彩排核实。

[复现与技术报告](REPORT.md) · [MIT 许可](LICENSE)
