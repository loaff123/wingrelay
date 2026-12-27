import { statSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { report, parse, card, checkCard } from "./solve.mjs";
function read(path, n = 200000) {
  const st = statSync(path);
  if (!st.isFile() || st.size > n) throw Error("file size");
  return new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(path));
}
try {
  const [op, f, r, ...rest] = process.argv.slice(2);
  if (
    rest.length ||
    !(
      (op === "demo" && f === undefined) ||
      (["card", "solve"].includes(op) && f && r === undefined) ||
      (["verify", "check"].includes(op) && f && r)
    )
  )
    throw Error(
      "node cli.mjs demo | solve plot.json | card plot.json | verify plot.json report.json | check plot.json tracks.csv",
    );
  const j = parse(
    read(f ?? new URL("./examples/matinee.json", import.meta.url)),
  );
  const out = report(j);
  if (op === "check") {
    console.log(
      JSON.stringify(
        { manual: checkCard(j, read(r, 1200000)), optimal: out.plan },
        null,
        2,
      ),
    );
  } else if (op === "verify") {
    if (!isDeepStrictEqual(out, JSON.parse(read(r, 8000000))))
      throw Error("report mismatch");
    console.log("Verified", j.calls.length, "calls");
  } else
    process.stdout.write(
      op === "card" ? card(j, out.plan) : JSON.stringify(out, null, 2) + "\n",
    );
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
