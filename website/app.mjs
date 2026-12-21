import {
  armNames,
  rows,
  comparison,
  activeAt,
  eligibleCases,
  exportReview,
} from "./engine.mjs";
const $ = (id) => document.getElementById(id),
  fmt = (x) => Number(x).toLocaleString("en-US", { maximumFractionDigits: 2 });
const fields = [
  ["channels", "Channels", [2, 4]],
  ["chips", "Dies / channel", [2, 4]],
  ["read_us", "Read latency (µs)", [3, 20]],
  ["feature_bytes", "Feature bytes", [64, 400, 1204]],
  ["roots", "GNN roots", [4, 16]],
  ["layout", "Mapping", ["balanced", "hot"]],
  ["spacing", "Read spacing (µs)", [2, 8]],
];
let index = null,
  entry = null,
  bundle = null,
  arm = "cap1",
  reference = "isolation",
  selected = "q0",
  time = 0,
  timer = null,
  undo = null,
  requestVersion = 0;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
reducedMotion.addEventListener("change", (event) => {
  if (event.matches) stop();
});
const cache = new Map(),
  values = {
    channels: 2,
    chips: 2,
    read_us: 3,
    feature_bytes: 64,
    roots: 4,
    layout: "balanced",
    spacing: 2,
  };
const descriptions = {
  isolation:
    "Ready GNN commands enter immediately. Ordinary reads wait until the whole GNN batch finishes.",
  eager:
    "Every command enters as soon as it arrives or its parent completes. The source backend controls service order.",
  cap1: "At most one admitted GNN command per die. More GNN work waits while ordinary reads are outstanding there.",
  cap2: "At most two admitted GNN commands per die. More GNN work waits while ordinary reads are outstanding there.",
};
for (const [key, label, options] of fields) {
  const wrapper = document.createElement("label");
  wrapper.htmlFor = `config-${key}`;
  wrapper.textContent = label;
  const select = document.createElement("select");
  select.id = `config-${key}`;
  for (const value of options) {
    const o = document.createElement("option");
    o.value = value;
    o.textContent = String(value);
    select.append(o);
  }
  select.onchange = () => {
    values[key] = key === "layout" ? select.value : Number(select.value);
    loadCase();
  };
  wrapper.append(select);
  $("config-controls").append(wrapper);
}
function stop() {
  clearInterval(timer);
  timer = null;
  $("play").textContent = "Play trace";
}
function svg(tag, attrs, text) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}
function enabled(value) {
  for (const id of ["play", "next", "reset", "export", "request", "time"])
    $(id).disabled = !value;
  $("export").disabled = !value || !targetValues();
}
function updateMetrics() {
  if (!entry) return;
  const a = entry.arms[arm],
    d = comparison(entry.arms, arm, reference);
  $("p95").textContent = `${fmt(a.p95)} µs`;
  $("gnn").textContent = `${fmt(a.gnn_end)} µs`;
  $("read-delta").textContent =
    `${d.p95Delta <= 0 ? "−" : "+"}${fmt(Math.abs(d.p95Delta))} µs versus ${armNames[reference]}`;
  $("gnn-delta").textContent =
    `${d.gnnPenaltyPct >= 0 ? "+" : "−"}${fmt(Math.abs(d.gnnPenaltyPct))}% completion time versus ${armNames[reference]}`;
  $("gnn-delta").className = d.gnnPenaltyPct > 5 ? "penalty" : "";
  $("policy-title").textContent = armNames[arm];
  $("policy-copy").textContent = descriptions[arm];
  drawScatter();
  updateTargets();
}
function timeline() {
  const g = $("timeline-drawing");
  g.replaceChildren();
  if (!bundle) return;
  const records = rows(bundle, arm)
    .filter((r) => r.id.startsWith("q"))
    .sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
  const end = Math.max(
      ...Object.values(bundle.arms).map((v) => v.metrics.makespan),
    ),
    left = 72,
    width = 700,
    x = (t) => left + (t / end) * width;
  for (let i = 0; i <= 4; i++) {
    const at = (end * i) / 4;
    g.append(
      svg("line", { x1: x(at), x2: x(at), y1: 34, y2: 815, class: "grid" }),
      svg(
        "text",
        { x: x(at), y: 23, "text-anchor": "middle", class: "axis" },
        fmt(at),
      ),
    );
  }
  records.forEach((r, i) => {
    const y = 48 + i * 24;
    const row = svg("g", {});
    row.append(
      svg("rect", {
        x: 0,
        y: y - 7,
        width: 800,
        height: 23,
        class: r.id === selected ? "selected-row" : "row-hit",
      }),
    );
    row.append(svg("text", { x: 8, y: y + 8, class: "row-label" }, r.id));
    const spans = [
      [r.arrival, r.admitted, "admission"],
      [r.admitted, r.read_begin, "queue"],
      [r.read_begin, r.read_finish, "service"],
      [r.read_finish, r.transfer_begin, "queue"],
      [r.transfer_begin, r.transfer_end, "transfer"],
    ];
    for (const [a, b, kind] of spans)
      if (b > a)
        row.append(
          svg("rect", {
            x: x(a),
            y,
            width: Math.max(0.7, x(b) - x(a)),
            height: 12,
            class: kind,
          }),
        );
    row.addEventListener("click", () => {
      selected = r.id;
      $("request").value = selected;
      time = r.transfer_end;
      stop();
      renderTime();
    });
    g.append(row);
  });
  g.append(
    svg(
      "text",
      { x: 422, y: 840, "text-anchor": "middle", class: "axis" },
      "Recorded time (µs)",
    ),
  );
  g.append(
    svg("line", {
      id: "playhead",
      x1: x(time),
      x2: x(time),
      y1: 30,
      y2: 815,
      class: "playhead",
    }),
  );
  $("timeline-desc").textContent =
    `${armNames[arm]}, 32 ordinary reads. Admission wait, backend wait, flash read and channel transfer. Selected ${selected}. Total axis ${fmt(end)} simulated microseconds.`;
}
function renderTime() {
  if (!bundle) return;
  const records = rows(bundle, arm),
    end = Math.max(
      ...Object.values(bundle.arms).map((v) => v.metrics.makespan),
    );
  time = Math.min(Math.max(time, 0), end);
  $("time").value = Math.round((time / end) * 1000);
  $("clock").textContent = `${fmt(time)} µs`;
  $("time").setAttribute(
    "aria-valuetext",
    `${fmt(time)} of ${fmt(end)} simulated microseconds`,
  );
  timeline();
  $("dies").replaceChildren();
  const active = activeAt(records, time);
  for (let c = 0; c < bundle.case.channels; c++) {
    const channel = document.createElement("div");
    channel.className = "channel";
    const title = document.createElement("span");
    title.textContent = `Channel ${c}`;
    channel.append(title);
    for (let d = 0; d < bundle.case.chips; d++) {
      const cmds = active.filter((r) => r.channel === c && r.chip === d);
      const cell = document.createElement("div");
      cell.className = `die ${cmds.length ? "busy" : ""} ${cmds.some((r) => r.id.startsWith("q")) ? "ordinary-active" : ""}`;
      cell.textContent = `D${d} · ${cmds.length}/2`;
      cell.title =
        cmds
          .map(
            (r) =>
              `${r.id}: ${time < r.read_finish ? "reading" : time < r.transfer_begin ? "waiting" : "transferring"}`,
          )
          .join("; ") || "No occupied buffer";
      channel.append(cell);
    }
    $("dies").append(channel);
  }
  const q = records.find((r) => r.id === selected);
  $("request-details").replaceChildren();
  if (q) {
    const pairs = [
      ["Resource", `Channel ${q.channel}, die ${q.chip}`],
      ["Arrival", `${fmt(q.arrival)} µs`],
      ["Admitted", `${fmt(q.admitted)} µs`],
      ["Read begins", `${fmt(q.read_begin)} µs`],
      ["Transfer ends", `${fmt(q.transfer_end)} µs`],
      ["Response latency", `${fmt(q.transfer_end - q.arrival)} µs`],
    ];
    for (const [k, v] of pairs) {
      const dt = document.createElement("dt"),
        dd = document.createElement("dd");
      dt.textContent = k;
      dd.textContent = v;
      $("request-details").append(dt, dd);
    }
  }
  const ordinaryDone = records.filter(
    (r) => r.id.startsWith("q") && r.transfer_end <= time,
  ).length;
  const gDone = records.filter(
    (r) => r.id.startsWith("g") && r.transfer_end <= time,
  ).length;
  $("resource-status").textContent =
    `${ordinaryDone} / 32 ordinary reads complete · ${gDone} / ${bundle.case.roots * 40} GNN commands complete.`;
}
function drawScatter() {
  if (!index) return;
  const g = $("scatter-drawing");
  g.replaceChildren();
  const points = index.metrics.map((row) => ({
    id: row.case.id,
    ...comparison(row.arms, arm, reference),
  }));
  const minX = Math.min(0, ...points.map((p) => p.gnnPenaltyPct)),
    maxX = Math.max(5, ...points.map((p) => p.gnnPenaltyPct)),
    minY = Math.min(0, ...points.map((p) => -p.p95Delta)),
    maxY = Math.max(1, ...points.map((p) => -p.p95Delta));
  const plotWidth = Math.max(320, $("scatter").getBoundingClientRect().width);
  $("scatter").setAttribute("viewBox", `0 0 ${plotWidth} 420`);
  const x = (v) => 85 + ((v - minX) / (maxX - minX || 1)) * (plotWidth - 120),
    y = (v) => 340 - ((v - minY) / (maxY - minY || 1)) * 285;
  for (let i = 0; i <= 4; i++) {
    const xv = minX + ((maxX - minX) * i) / 4,
      yv = minY + ((maxY - minY) * i) / 4;
    g.append(
      svg("line", { x1: x(xv), x2: x(xv), y1: 55, y2: 340, class: "grid" }),
      ...(plotWidth >= 600 || i % 2 === 0
        ? [svg("text", { x: x(xv), y: 365, "text-anchor": "middle", class: "axis" }, fmt(xv))]
        : []),
      svg("line", { x1: 85, x2: plotWidth - 35, y1: y(yv), y2: y(yv), class: "grid" }),
      svg(
        "text",
        { x: 73, y: y(yv) + 4, "text-anchor": "end", class: "axis" },
        fmt(yv),
      ),
    );
  }
  for (const p of points)
    g.append(
      svg("circle", {
        cx: x(p.gnnPenaltyPct),
        cy: y(-p.p95Delta),
        r: p.id === entry?.case.id ? 7 : 3.5,
        class: p.id === entry?.case.id ? "point selected-point" : "point",
      }),
    );
  g.append(
    svg(
      "text",
      { x: plotWidth / 2, y: 408, "text-anchor": "middle", class: "axis" },
      "GNN completion penalty (%) →",
    ),
    svg(
      "text",
      { x: 12, y: 28, class: "axis" },
      "Ordinary-read p95 reduction (µs) ↑",
    ),
  );
  $("scatter-desc").textContent =
    `192 ${armNames[arm]} versus ${armNames[reference]} comparisons. Horizontal axis is GNN completion penalty; vertical axis is ordinary p95 reduction. Selected configuration ${entry?.case.id}.`;
  $("scatter-caption").textContent = entry
    ? `${entry.case.id} is highlighted. Left is less GNN penalty; up is more ordinary-read benefit. The scales change with the policy/control pair.`
    : "";
}
function targetValues() {
  const t = Number($("target").value),
    p = Number($("penalty").value);
  if (
    $("target").value === "" ||
    $("penalty").value === "" ||
    !Number.isFinite(t) ||
    !Number.isFinite(p) ||
    t < 0 ||
    p < 0
  )
    return null;
  return [t, p];
}
function updateTargets() {
  if (!index) return;
  const v = targetValues();
  $("export").disabled = !bundle || !v;
  if (!v) {
    $("target-count").textContent = "—";
    $("target-status").textContent = "Enter nonnegative finite targets.";
    $("first-match").disabled = true;
    return;
  }
  const matches = eligibleCases(index, arm, reference, ...v);
  $("target-count").textContent = `${matches.length} / 192`;
  $("target-status").textContent = matches.length
    ? "saved configurations meet both targets."
    : "No saved configuration meets both targets.";
  $("first-match").disabled = !matches.length;
}
async function loadCase() {
  if (!index) return;
  const version = ++requestVersion;
  stop();
  enabled(false);
  bundle = null;
  time = 0;
  $("clock").textContent = "—";
  $("time").value = 0;
  $("time").removeAttribute("aria-valuetext");
  $("request").replaceChildren();
  $("timeline-desc").textContent = "No trace loaded. Retry if loading fails.";
  $("timeline-drawing").replaceChildren();
  $("dies").replaceChildren();
  $("request-details").replaceChildren();
  $("resource-status").textContent =
    "Loading this configuration’s recorded trace…";
  entry = index.metrics.find((r) =>
    fields.every(([key]) => r.case[key] === values[key]),
  );
  if (!entry) {
    $("status").textContent = "Configuration not in the saved census.";
    return;
  }
  for (const [key] of fields) $(`config-${key}`).value = String(values[key]);
  updateMetrics();
  $("status").textContent = `Loading ${entry.case.id}…`;
  $("retry").hidden = true;
  try {
    const info = index.manifest[entry.case.id];
    if (!cache.has(entry.case.id)) {
      const response = await fetch(info.path);
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const raw = await response.arrayBuffer();
      const digest = [
        ...new Uint8Array(await crypto.subtle.digest("SHA-256", raw)),
      ]
        .map((x) => x.toString(16).padStart(2, "0"))
        .join("");
      if (digest !== info.sha256) throw Error("Evidence hash mismatch");
      const parsed = JSON.parse(new TextDecoder().decode(raw));
      if (parsed.case.id !== entry.case.id) throw Error("Unexpected case");
      cache.set(parsed.case.id, parsed);
    }
    if (version !== requestVersion) return;
    bundle = cache.get(entry.case.id);
    $("request").replaceChildren();
    for (let i = 0; i < 32; i++) {
      const o = document.createElement("option");
      o.value = `q${i}`;
      o.textContent = `q${i}`;
      $("request").append(o);
    }
    $("request").value = selected;
    enabled(true);
    $("status").textContent =
      `${entry.case.id} · source-recorded traces verified`;
    renderTime();
  } catch (e) {
    if (version !== requestVersion) return;
    $("status").textContent =
      `Trace unavailable (${e.message}). Retry to inspect this configuration.`;
    $("resource-status").textContent =
      "No trace inferred from missing evidence.";
    $("retry").hidden = false;
  }
}
$("retry").onclick = () => (index ? loadCase() : loadIndex());
document.querySelectorAll("[data-arm]").forEach(
  (b) =>
    (b.onclick = () => {
      arm = b.dataset.arm;
      document
        .querySelectorAll("[data-arm]")
        .forEach((x) => x.setAttribute("aria-pressed", x === b));
      stop();
      time = 0;
      updateMetrics();
      renderTime();
    }),
);
$("reference").onchange = () => {
  reference = $("reference").value;
  updateMetrics();
};
$("request").onchange = () => {
  selected = $("request").value;
  if (bundle)
    time = rows(bundle, arm).find((r) => r.id === selected)?.transfer_end ?? time;
  stop();
  renderTime();
};
$("time").oninput = () => {
  if (!bundle) return;
  stop();
  time =
    (Number($("time").value) / 1000) *
    Math.max(...Object.values(bundle.arms).map((v) => v.metrics.makespan));
  renderTime();
};
$("play").onclick = () => {
  if (timer) {
    stop();
    return;
  }
  if (!bundle) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    $("resource-status").textContent =
      "Reduced motion: use Next event or Recorded time.";
    return;
  }
  const end = Math.max(
    ...Object.values(bundle.arms).map((v) => v.metrics.makespan),
  );
  if (time >= end) time = 0;
  $("play").textContent = "Pause";
  timer = setInterval(() => {
    time = Math.min(end, time + end / 60);
    renderTime();
    if (time >= end) stop();
  }, 100);
};
$("next").onclick = () => {
  if (!bundle) return;
  stop();
  const times = rows(bundle, arm)
    .flatMap((r) => [
      r.arrival,
      r.admitted,
      r.read_begin,
      r.read_finish,
      r.sample_finish ?? 0,
      r.transfer_begin,
      r.transfer_end,
    ])
    .sort((a, b) => a - b);
  time = times.find((t) => t > time + 1e-8) ?? Math.max(...times);
  renderTime();
};
$("reset").onclick = () => {
  stop();
  time = 0;
  renderTime();
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stop();
});
new IntersectionObserver((es) => {
  if (!es[0].isIntersecting) stop();
}).observe($("timeline"));
$("target").oninput = $("penalty").oninput = updateTargets;
$("first-match").onclick = () => {
  const v = targetValues();
  if (!v || !index) return;
  const match = eligibleCases(index, arm, reference, ...v)[0];
  if (!match) return;
  for (const [key] of fields) values[key] = match.case[key];
  loadCase();
  $("desk").scrollIntoView({
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth",
  });
};
$("theme").onclick = () => {
  const dark = document.body.classList.toggle("dark");
  $("theme").textContent = dark ? "Light view" : "Dark view";
};
$("scale").onchange = () =>
  document.documentElement.style.setProperty("--font-scale", $("scale").value);
try {
  $("note").value = localStorage.getItem("room-for-reads-note") || "";
} catch {
  $("note-status").textContent = "Storage unavailable; export your review.";
}
$("save").onclick = () => {
  try {
    localStorage.setItem("room-for-reads-note", $("note").value);
    $("note-status").textContent = "Saved on this device.";
  } catch {
    $("note-status").textContent = "Could not save; export instead.";
  }
};
$("clear").onclick = () => {
  undo = $("note").value;
  $("note").value = "";
  $("undo").disabled = false;
  $("note-status").textContent = "Cleared in editor. Save to update storage.";
};
$("undo").onclick = () => {
  $("note").value = undo || "";
  undo = null;
  $("undo").disabled = true;
  $("note-status").textContent = "Restored.";
};
$("edit").onclick = () => {
  stop();
  $("editor-note").value = $("note").value;
  $("editor").showModal();
  $("editor-note").focus();
};
$("cancel").onclick = () => $("editor").close();
$("apply").onclick = () => {
  $("note").value = $("editor-note").value;
  $("editor").close();
  $("note-status").textContent = "Applied. Save to keep on this device.";
};
$("export").onclick = () => {
  if (!bundle) return;
  const v = targetValues();
  if (!v) {
    $("note-status").textContent = "Fix the review targets before exporting.";
    return;
  }
  const body =
      JSON.stringify(
        exportReview(
          bundle,
          arm,
          reference,
          selected,
          time,
          $("note").value,
          ...v,
        ),
        null,
        2,
      ) + "\n",
    url = URL.createObjectURL(new Blob([body], { type: "application/json" })),
    a = document.createElement("a");
  a.href = url;
  a.download = `room-for-reads-${bundle.case.id}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
async function loadIndex() {
  $("status").textContent = "Loading the saved census…";
  $("retry").hidden = true;
  try {
    const response = await fetch("data/index.json");
    if (!response.ok) throw Error(`HTTP ${response.status}`);
    const parsed = await response.json();
    if (parsed.metrics.length !== 192) throw Error("Unexpected census size");
    index = parsed;
    await loadCase();
  } catch (e) {
    $("status").textContent =
      `Study unavailable (${e.message}). Retry loading.`;
    $("retry").hidden = false;
  }
}
window.addEventListener("resize", drawScatter);
loadIndex();
