import fs from "node:fs";
import crypto from "node:crypto";
import zlib from "node:zlib";
import assert from "node:assert/strict";
import {
  rows,
  comparison,
  eligibleCases,
  exportReview,
  activeAt,
} from "../website/engine.mjs";
const root = new URL("../", import.meta.url),
  index = JSON.parse(fs.readFileSync(new URL("website/data/index.json", root))),
  metrics = JSON.parse(fs.readFileSync(new URL("results/metrics.json", root)));
assert.deepEqual(index.metrics, metrics);
let commands = 0;
for (const entry of metrics) {
  const cid = entry.case.id,
    manifest = index.manifest[cid],
    body = fs.readFileSync(new URL("website/" + manifest.path, root));
  assert.equal(
    crypto.createHash("sha256").update(body).digest("hex"),
    manifest.sha256,
  );
  const bundle = JSON.parse(body);
  assert.deepEqual(bundle.case, entry.case);
  const original = JSON.parse(
    zlib.gunzipSync(
      fs.readFileSync(new URL(`results/first/${cid}.json.gz`, root)),
    ),
  );
  for (const source of original) {
    const arm = source.arm,
      projected = rows(bundle, arm);
    assert.deepEqual(bundle.arms[arm].metrics, entry.arms[arm]);
    assert.equal(projected.length, Object.keys(source.records).length);
    for (const r of projected) {
      const s = source.records[r.id];
      for (const key of bundle.columns)
        assert.deepEqual(r[key], s[key] ?? null);
      commands++;
    }
    for (const ref of Object.keys(entry.arms)) {
      const c = comparison(entry.arms, arm, ref);
      assert.equal(c.p95Delta, entry.arms[arm].p95 - entry.arms[ref].p95);
      const exp = exportReview(bundle, arm, ref, "q31", 10, "Reviewed", 100, 5);
      assert.deepEqual(
        exp.selected_request,
        projected.find((r) => r.id === "q31"),
      );
      assert.equal(exp.rationale, "Reviewed");
    }
    for (const time of [0, source.gnn_end, source.makespan])
      for (const r of activeAt(projected, time))
        assert(r.read_begin <= time && time < r.transfer_end);
  }
}
for (const candidate of ["isolation", "eager", "cap1", "cap2"])
  for (const reference of ["isolation", "eager", "cap1", "cap2"])
    for (const [target, penalty] of [
      [0, 0],
      [100, 5],
      [10000, 1000],
    ]) {
      const expected = metrics
        .filter(
          (e) =>
            e.arms[candidate].p95 <= target &&
            (e.arms[candidate].gnn_end / e.arms[reference].gnn_end - 1) * 100 <=
              penalty,
        )
        .map((e) => e.case.id);
      assert.deepEqual(
        eligibleCases(index, candidate, reference, target, penalty).map(
          (e) => e.case.id,
        ),
        expected,
      );
    }
assert.equal(commands, 331776);
console.log(
  `All 192 configurations, 768 policy projections and ${commands} command intervals match source outputs; comparisons, filters and exports pass.`,
);
