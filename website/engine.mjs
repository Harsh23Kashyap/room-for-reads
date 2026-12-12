export const armNames = {
  isolation: "Batch isolation",
  eager: "Eager mixed",
  cap1: "Cap 1",
  cap2: "Cap 2",
};
export function rows(bundle, arm) {
  return bundle.arms[arm].records.map((values) =>
    Object.fromEntries(bundle.columns.map((k, i) => [k, values[i]])),
  );
}
export function comparison(metrics, candidate, reference) {
  const a = metrics[candidate],
    b = metrics[reference];
  return {
    p95Delta: a.p95 - b.p95,
    p95ReductionPct: (1 - a.p95 / b.p95) * 100,
    gnnPenaltyPct: (a.gnn_end / b.gnn_end - 1) * 100,
  };
}
export function activeAt(records, time) {
  return records.filter((r) => r.read_begin <= time && time < r.transfer_end);
}
export function eligibleCases(index, candidate, reference, target, maxPenalty) {
  return index.metrics.filter(
    (entry) =>
      entry.arms[candidate].p95 <= target &&
      comparison(entry.arms, candidate, reference).gnnPenaltyPct <= maxPenalty,
  );
}
export function exportReview(
  bundle,
  arm,
  reference,
  requestId,
  time,
  note,
  target,
  maxPenalty,
) {
  const records = rows(bundle, arm);
  return {
    schema: "room-for-reads-review-v1",
    case: bundle.case,
    policy: arm,
    control: reference,
    metrics: bundle.arms[arm].metrics,
    comparison: comparison(
      Object.fromEntries(
        Object.entries(bundle.arms).map(([k, v]) => [k, v.metrics]),
      ),
      arm,
      reference,
    ),
    selected_request: records.find((r) => r.id === requestId) || null,
    playhead_us: time,
    retrospective_targets: {
      ordinary_p95_us: target,
      max_gnn_penalty_pct: maxPenalty,
    },
    rationale: note,
    assumptions:
      "Authored request dependencies on the released SimpySSD backend. Simulated microseconds, not physical SSD or full GNN timings; no service guarantee.",
  };
}
