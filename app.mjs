import {
  report,
  network,
  card,
  parse,
  validate,
  rows,
  checkCard,
  readPlot,
} from "./solve.mjs";
import { timeline, clock, colors } from "./timeline.mjs";
const $ = (id) => document.getElementById(id);
let sample;
try {
  const res = await fetch("./examples/matinee.json");
  if (!res.ok) throw Error();
  sample = parse(await res.text());
} catch {
  document.querySelector("main").innerHTML =
    '<p role="alert">Could not load the plot. / 剧目加载失败。</p><button id="retry">Retry / 重试</button>';
  $("retry").onclick = () => location.reload();
  $("lang").disabled = $("guide").disabled = true;
}
if (sample) start();
function start() {
  let job = sample,
    out,
    net,
    method,
    active,
    zh = false,
    filter = 0;
  const t = (a, b) => (zh ? b : a);
  const strategy = () =>
    method === "plan"
      ? t("Optimised", "优化排班")
      : t("Nearest free", "就近安排");
  const buttons = () => document.querySelectorAll("[data-slot]");
  const unit = (n) => (n === null ? "—" : n + t(" s", " 秒"));
  const tag = (i) => net.slots[i].id + " #" + net.slots[i].hand;
  const loc = (i) => job.zones[net.slots[i].zone];
  const which = (i) => out[method].tracks.findIndex((r) => r.includes(i));
  function tightest() {
    const p = out[method];
    for (const r of p.tracks)
      for (let a = 1; a < r.length; a++)
        if (net.gap[r[a - 1]][r[a]] === p.slack) return r[a];
    return 0;
  }
  function focusSlot(i, focus = false) {
    active = i;
    const k = which(i),
      r = out[method].tracks[k],
      a = r.indexOf(i),
      j = r[a - 1],
      s = net.slots[i];
    const route = a
      ? net
          .route(net.slots[j].zone, s.zone)
          .map((v) => job.zones[v])
          .join(" → ")
      : loc(i);
    const move = a
      ? t("From ", "接 ") +
        tag(j) +
        " · " +
        route +
        " · " +
        unit(net.walk(j, i)) +
        t(" walk", "步行") +
        " · " +
        unit(net.gap[j][i]) +
        t(" spare", "余量")
      : t("Start in position · ", "提前就位 · ") + route;
    $("detail").innerHTML =
      "<strong>" +
      t("Track ", "助理 ") +
      (k + 1) +
      "　" +
      tag(i) +
      "</strong><span>" +
      clock(s.start) +
      "–" +
      clock(s.end) +
      "</span><span>" +
      move +
      "</span>";
    const canvas = $("canvas"),
      b = canvas.querySelector('[data-slot="' + i + '"]');
    for (const el of buttons()) {
      el.setAttribute("aria-pressed", String(el === b));
      el.tabIndex = el === b ? 0 : -1;
    }
    if (focus) b.focus({ preventScroll: true });
    const x = b.getBoundingClientRect(),
      y = canvas.getBoundingClientRect();
    if (x.left < y.left + 58 || x.right > y.right + 1)
      canvas.scrollLeft +=
        x.left - y.left - canvas.clientWidth / 2 + x.width / 2;
    if (x.top < y.top + 32 || x.bottom > y.bottom)
      canvas.scrollTop += x.top - y.top - canvas.clientHeight / 2;
    $("prev").disabled = i === 0;
    $("next").disabled = i === net.slots.length - 1;
  }
  function sheet() {
    const p = out[method];
    const headers = [
      t("Track", "助理"),
      t("Cue", "任务"),
      t("Hand", "人次"),
      t("Start", "开始"),
      t("End", "结束"),
      t("Zone", "区域"),
      t("Route", "路线"),
      t("Walk", "步行"),
      t("Spare", "余量"),
    ];
    $("sheetTitle").textContent =
      strategy() +
      " · " +
      t("Required margin ", "最低余量 ") +
      unit(job.buffer) +
      " · " +
      t("Times in minutes and seconds", "时间为分和秒");
    $("sheetTable").innerHTML =
      "<table><thead><tr>" +
      headers.map((v) => '<th scope="col">' + v + "</th>").join("") +
      "</tr></thead><tbody>" +
      rows(job, p)
        .filter((r) => !filter || r[0] === filter)
        .map(
          ([k, id, h, s, e, z, path, d, g]) =>
            "<tr>" +
            [
              k,
              '<button class="locate" data-index="' +
                net.slots.findIndex((s) => s.id === id && s.hand === h) +
                '">' +
                id +
                "</button>",
              h,
              clock(s),
              clock(e),
              z,
              path || "—",
              unit(d),
              g === "" ? "—" : unit(g),
            ]
              .map((v) => "<td>" + v + "</td>")
              .join("") +
            "</tr>",
        )
        .join("") +
      "</tbody></table>";
    $("sheetTable").scrollTop = 0;
  }
  function proof() {
    const { plan: p, greedy: g, overlap } = out;
    $("comparison").textContent =
      t("Peak overlap alone gives ", "只看同时在岗的人数为 ") +
      overlap +
      t(". With walking and a ", "。计入步行和 ") +
      unit(job.buffer) +
      t(" margin, the minimum is ", "余量，至少需要 ") +
      p.crew +
      t(". Nearest free uses ", " 人。就近安排使用 ") +
      g.crew +
      t(".", " 人。");
    const b = p.slack + 1;
    $("try").hidden = p.slack === null || b > 3600;
    $("try").textContent =
      t("Try ", "试用 ") +
      unit(b) +
      " → " +
      p.tighter.length +
      t(" dressers", " 人");
    $("proofCount").textContent = t("Minimum ", "至少 ") + p.crew;
    $("explain").textContent = t(
      "Each assignment here needs a different dresser. Select one to find it on the plot.",
      "以下任务必须分别安排不同的助理。点选任务可在图中定位。",
    );
    $("block").innerHTML = p.block
      .map((i) => '<button data-proof="' + i + '">' + tag(i) + "</button>")
      .join("");
    let reason =
      p.block.length === 1
        ? t("One dresser can cover all calls.", "一位助理可完成全部任务。")
        : t("These calls overlap in time.", "这些任务在时间上重叠。");
    outer: for (const i of p.block)
      for (const j of p.block) {
        const s = net.slots[i],
          v = net.slots[j],
          gap = v.start - s.end;
        if (gap < 0) continue;
        const walk = net.walk(i, j);
        reason =
          tag(i) +
          " → " +
          tag(j) +
          " · " +
          unit(gap) +
          t(" available", "可用") +
          " / " +
          (Number.isFinite(walk)
            ? unit(walk + job.buffer) +
              t(" required including margin", "含余量所需")
            : t("no route", "无可达路线"));
        break outer;
      }
    $("reason").textContent = reason;
  }
  function draw() {
    const p = out[method];
    for (const e of document.querySelectorAll("[data-zh]"))
      e.textContent = zh ? e.dataset.zh : e.dataset.en;
    document.documentElement.lang = zh ? "zh-CN" : "en";
    document.title = "WingRelay · " + t("Wardrobe tracks", "后台换装排班");
    $("lang").textContent = t("简体中文", "English");
    $("origin").textContent =
      (JSON.stringify(job) === JSON.stringify(sample)
        ? t("Matinee · simulated", "午场 · 模拟剧目")
        : t("Custom plot", "自定义剧目")) +
      " / " +
      job.calls.length +
      t(" cues", " 项任务") +
      " / " +
      net.slots.length +
      t(" assignments", " 人次");
    for (const k of ["plan", "greedy"])
      $(k).setAttribute("aria-pressed", String(method === k));
    $("metrics").innerHTML = [
      [p.crew, t("Dressers", "助理人数")],
      [unit(p.slack), t("Tightest margin", "最小余量")],
      [unit(p.walk), t("Total walking", "步行总时长")],
    ]
      .map(([v, l]) => "<div><strong>" + v + "</strong>" + l + "</div>")
      .join("");
    $("buffer").value = job.buffer;
    $("pending").hidden = true;
    $("canvas").ariaLabel = t(
      "Tracks by time, move between calls with arrow keys",
      "时间轴，用方向键选择任务",
    );
    $("sheetTable").ariaLabel = t("Dresser assignments", "助理任务表");
    $("prev").ariaLabel = t("Previous assignment", "上一人次");
    $("next").ariaLabel = t("Next assignment", "下一人次");
    $("tight").disabled = p.slack === null;
    for (const e of document.querySelectorAll(".close"))
      e.ariaLabel = t("Close", "关闭");
    $("legend").innerHTML =
      job.zones
        .map(
          (z, i) =>
            '<span><i style="background:' +
            colors[i % colors.length] +
            '"></i>' +
            z +
            "</span>",
        )
        .join("") +
      '<span><i class="walk"></i>' +
      t("Walking", "步行") +
      "</span>";
    $("canvas").innerHTML = timeline(net, p, t);
    $("choose").innerHTML =
      '<option value="0">' +
      t("All", "全部") +
      "</option>" +
      p.tracks.map((_, i) => "<option>" + (i + 1) + "</option>").join("");
    $("choose").value = filter;
    focusSlot(active);
    proof();
    sheet();
  }
  let manual = null,
    epoch = 0;
  function manualStatus() {
    $("corrected").hidden = !manual;
    $("result").textContent = manual
      ? t("Feasible · ", "可行 · ") +
        manual.crew +
        t(" dressers · ", " 人 · ") +
        unit(manual.slack) +
        t(" minimum margin · ", "最小余量 · ") +
        unit(manual.walk) +
        t(" walking", "步行")
      : "";
  }
  $("manualFile").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const id = ++epoch;
    manual = null;
    manualStatus();
    try {
      if (file.size > 1200000) throw RangeError("CSV size");
      const s = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      if (id !== epoch) return;
      manual = checkCard(job, s);
      manualStatus();
    } catch (err) {
      if (id === epoch)
        $("result").textContent = t("Rejected · ", "未通过 · ") + err.message;
    }
  };
  $("corrected").onclick = () => {
    if (manual) download("recalculated.csv", card(job, manual), "text/csv");
  };
  function compute(j) {
    epoch++;
    manual = null;
    $("manualFile").value = "";
    manualStatus();
    job = j;
    net = network(j);
    out = report(j);
    method = "plan";
    filter = 0;
    active = tightest();
    draw();
  }
  for (const e of document.querySelectorAll("[data-zh]"))
    e.dataset.en = e.textContent;
  $("lang").onclick = () => {
    zh = !zh;
    manualStatus();
    draw();
  };
  $("sheetTable").onclick = (e) => {
    if (e.target.dataset.index !== undefined) {
      focusSlot(+e.target.dataset.index, true);
      $("board").scrollIntoView();
    }
  };
  $("guide").onclick = () => $("help").showModal();
  $("choose").onchange = (e) => {
    filter = +e.target.value;
    sheet();
  };
  $("print").onclick = () => window.print();
  $("canvas").onclick = (e) => {
    if (e.target.dataset.slot !== undefined)
      focusSlot(+e.target.dataset.slot, true);
  };
  $("canvas").onkeydown = (e) => {
    const target = {
      ArrowLeft: active - 1,
      ArrowRight: active + 1,
      Home: 0,
      End: net.slots.length - 1,
    }[e.key];
    if (Number.isInteger(target)) {
      e.preventDefault();
      if (net.slots[target]) focusSlot(target, true);
    }
  };
  $("prev").onclick = () => focusSlot(active - 1);
  $("next").onclick = () => focusSlot(active + 1);
  $("tight").onclick = () => focusSlot(tightest());
  for (const k of ["plan", "greedy"])
    $(k).onclick = () => {
      method = k;
      filter = 0;
      draw();
    };
  $("block").onclick = (e) => {
    if (e.target.dataset.proof !== undefined) {
      focusSlot(+e.target.dataset.proof, true);
      $("board").scrollIntoView();
    }
  };
  $("buffer").oninput = () => {
    $("pending").hidden = $("buffer").valueAsNumber === job.buffer;
    $("pending").textContent =
      t(
        "Until you apply this edit, all results and downloads still use ",
        "点击应用前，结果和下载仍按原余量计算，当前为 ",
      ) + unit(job.buffer);
  };
  $("adjust").onsubmit = (e) => {
    e.preventDefault();
    const buffer = $("buffer").valueAsNumber;
    if (Number.isInteger(buffer) && buffer >= 0 && buffer <= 3600)
      compute({ ...job, buffer });
  };
  $("try").onclick = () => {
    compute({ ...job, buffer: out.plan.slack + 1 });
    $("board").scrollIntoView();
  };
  function download(name, s, type = "application/json") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([s], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  $("export").onclick = () =>
    download(method + "-tracks.csv", card(job, out[method]), "text/csv");
  $("save").onclick = () => download("plot.json", JSON.stringify(job, null, 2));
  $("proof").onclick = () =>
    download("report.json", JSON.stringify(out, null, 2));
  let draft,
    stamp = 0;
  function error(msg) {
    draft = null;
    $("apply").disabled = true;
    $("message").textContent = msg;
  }
  function check() {
    stamp++;
    try {
      const split = (r) => r.split(",").map((v) => v.trim());
      const lines = (id) => $(id).value.trim().split(/\r?\n/).map(split);
      const num = (v) => (/^\d{1,5}$/.test(v) ? Number(v) : NaN);
      const zones = split($("zones").value);
      const times = lines("times").map((row) =>
        row.map((v) => (v === "-" ? null : num(v))),
      );
      const calls = lines("calls").map((r, i) => {
        if (r.length !== 5) throw RangeError("call " + (i + 1));
        return [r[0], num(r[1]), num(r[2]), zones.indexOf(r[3]), num(r[4])];
      });
      draft = validate({
        zones,
        times,
        buffer: num($("reserve").value),
        calls,
      });
      $("message").textContent = calls.length + t(" cues ready", " 项任务可用");
      $("apply").disabled = false;
    } catch (e) {
      error(t("Check ", "请检查 ") + e.message);
    }
  }
  function populate(j) {
    $("zones").value = j.zones.join(",");
    $("times").value = j.times
      .map((r) => r.map((v) => v ?? "-").join(","))
      .join("\n");
    $("reserve").value = j.buffer;
    $("calls").value = j.calls
      .map(([id, a, b, z, h]) => [id, a, b, j.zones[z], h].join(","))
      .join("\n");
    check();
  }
  $("edit").onclick = () => {
    $("file").value = "";
    populate(job);
    $("editor").showModal();
  };
  $("reset").onclick = () => {
    $("file").value = "";
    populate(sample);
  };
  for (const k of ["calls", "zones", "times", "reserve"]) {
    $(k).oninput = check;
    $(k).maxLength = 50000;
  }
  $("apply").onclick = () => {
    if (draft) {
      compute(draft);
      $("editor").close();
    }
  };
  $("file").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const v = ++stamp;
    error(t("Loading…", "读取中…"));
    try {
      if (file.size > 200000) throw RangeError("file size");
      const j = readPlot(
        new TextDecoder("utf-8", { fatal: true }).decode(
          await file.arrayBuffer(),
        ),
      );
      if (stamp === v) populate(j);
    } catch (err) {
      if (stamp === v)
        error(t("Import failed · ", "导入失败 · ") + err.message);
    }
  };
  compute(sample);
}
