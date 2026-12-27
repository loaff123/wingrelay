export const clock = (s) =>
  String(Math.floor(s / 60)).padStart(2, "0") +
  ":" +
  String(s % 60).padStart(2, "0");
export const colors = [
  "#f49d8b",
  "#a4dacf",
  "#efc46b",
  "#c5b3f0",
  "#8ac8f1",
  "#eeb7da",
  "#abc884",
  "#ffd5a9",
  "#ded773",
  "#b9ab9c",
  "#b7ec86",
  "#edb3ba",
  "#7dcc9b",
  "#94b1fa",
  "#f3eacd",
  "#d4c3b6",
];
export function timeline(net, plan, t) {
  const { slots } = net;
  const base = slots[0].start,
    end = Math.max(...slots.map((s) => s.end)),
    span = end - base;
  const step =
    [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600].find(
      (v) => v * 11 >= span,
    ) || 7200;
  const labelWidth = 56;
  const pos = (s) => (100 * (s - base)) / span + "%";
  const width = Math.max(
    730,
    Math.min(
      30000,
      (span / Math.min(...slots.map((s) => s.end - s.start))) * 64,
    ),
  );
  const ticks = [];
  for (let s = base; s < end - span * 0.045; s += step)
    ticks.push('<span style="left:' + pos(s) + '">' + clock(s) + "</span>");
  const grid = ticks.join("");
  const tracks = plan.tracks
    .map((track, k) => {
      let bars = "";
      for (const [a, i] of track.entries()) {
        const s = slots[i],
          prev = track[a - 1];
        if (a && net.walk(prev, i))
          bars +=
            '<i class="walk" style="left:' +
            pos(slots[prev].end) +
            ";width:" +
            pos(base + net.walk(prev, i)) +
            '"></i>';
        const title =
          t("Track ", "助理 ") +
          (k + 1) +
          " · " +
          s.id +
          " #" +
          s.hand +
          " · " +
          clock(s.start) +
          "–" +
          clock(s.end);
        bars +=
          '<button data-slot="' +
          i +
          '" title="' +
          title +
          '" aria-label="' +
          title +
          '" style="left:' +
          pos(s.start) +
          ";width:" +
          pos(base + s.end - s.start) +
          ";background:" +
          colors[s.zone % colors.length] +
          '">' +
          s.id +
          "</button>";
      }
      return (
        '<div class="lane"><b>' +
        String(k + 1).padStart(2, "0") +
        "</b><div>" +
        bars +
        "</div></div>"
      );
    })
    .join("");
  return (
    '<div class="roll" style="min-width:' +
    (width + labelWidth) +
    'px"><div class="lane scale"><b>№</b><div>' +
    grid +
    "</div></div>" +
    tracks +
    "</div>"
  );
}
