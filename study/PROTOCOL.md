# Mixed-request admission study — prospective protocol

Frozen before input generation or scoring. Source inspection reveals ordinary requests are deferred by the paper's mode policy, but no mixed-workload outcome has been measured.

## Question
Can bounded admission of GNN sampling commands reduce ordinary-read tail delay without an unacceptable increase in GNN-backend completion time? Keep both endpoints; a latency gain is not a universal system improvement.

## Source and scope
Use unmodified SimpySSD pure-Python backend at9e803b903f7dfb7f5e5e8267a4518ae235bcd7bd. Import sim.py, ssd_estimate.py, util.py and ssd_config.py from a private checkout; verify hashes before execution. No source method patching. The original source is not redistributed because no license was found. Original admission harness and deterministic inputs/results may be published. No full BeaconGNN graph format, host stack, firmware/core model, DRAM, GNN accelerator, training, physical SSD, energy or correctness-of-GNN claim.

## Cohort (192 configurations)
Full Cartesian product: channels[2,4], dies/channel[2,4], read latency[3,20] microseconds, feature bytes[64,400,1204], root count[4,16], mapping[balanced,hot], ordinary-read arrival spacing[2,8] microseconds. Channel bandwidth800MB/s, page4000bytes, source two buffers/die. Write latency30us, no writes generated. Set source feature length to the configured bytes. All sample commands include features.

Each root is a distinct3-hop fanout3 dependency tree:40sample commands/root; children become ready only after the parent's complete channel transfer. These are authored access dependencies, not actual sampled graph nodes. Deterministic channel/die mapping uses ordinal arithmetic; balanced spreads commands, hot maps all GNN commands to channel0/die0. Ordinary reads are32single-page commands, arriving at(spacing×(i+1)); alternate half on channel0/die0 and half spread across remaining resources via a specified deterministic mapping in input generator. No output-derived trace selection or tuning.

## Four matched policies
- Batch isolation: submit ready GNN commands immediately; queue ordinary reads until every GNN command completes, then submit them. Models only the mode-level deferral described in paper§VI-G.
- Eager mixed: submit every command when ready/arrived; source per-die/channel queues decide service order.
- Cap1: at most1GNN command admitted per die; ordinary reads submit immediately and further GNN admission to that die waits until no ordinary read is outstanding there. Never preempt an admitted command.
- Cap2: same with2GNN commands per die. Fixed ablation, not a tuned winner.

All policies receive identical command addresses, dependencies, payloads and arrival times. No request dropping, cache, coalescing, extra channel, altered flash timing or future arrival lookahead. A source completion callback releases children and drains admission queues. Reset event queue/time/command counter and construct fresh backend objects between policies, as the source's own test resets globals. Retain exact original source hashes.

## Endpoints
Per configuration/policy: ordinary-read response latencies (completion minus original arrival, including admission delay), nearest-rank p50/p95/max; GNN last-completion time from t0; total makespan, issued/completed counts, simulated resource intervals. Primary paired contrast cap1 versus batch isolation for ordinary p95, with companion relative GNN completion change. Report all192cases, wins/ties/losses and cases with >5% GNN penalty. Strong eager-mixed and cap2 controls must be visible. No population confidence interval for this fixed finite census; no aggregate hardware speedup claim. Record all results even if candidate loses or fails.

## Independent checks and replay
Before scoring, run only source-import/plumbing smoke checks on an explicitly separate tiny request fixture; retain failures. Freeze generator, admission harness and protocol before full cohort. A source-independent verifier checks input Cartesian coverage, all command identities/arrival/dependency invariants, exact no-loss completion, payload-derived transfer duration, read/sample service time, die execution/channel transfer nonoverlap, buffer capacity and bounded-admission invariants. It recomputes all metrics and paired counts from saved intervals. Independently implement a one-die read-only analytical timing control for zero/one/two-buffer cases supported by the source; disagreements remain blockers. Fresh full deterministic replay must match first outputs byte for byte. No rewriting first results.

## Deliverable
An interactive queue-review application will show source-recorded die/channel timelines, ordinary-read delay versus GNN completion, all controls, a latency-target filter and exported review notes. User thresholds are retrospective, not certified service guarantees. Full methods on demand; concise opening with actual findings. Native controls/responsiveness/keyboard/error/export checks, explicit accessibility/performance gaps, CI and artifact/local/hosted byte equality precede publication completion. No Gmail or outreach.

## Pre-execution clarification

Before full scoring, the phrase "zero/one/two-buffer cases" above is clarified as zero/one/two *requests* and a multi-request two-buffer pipeline control. Buffer count stays the source default of two; no buffer configuration or source method is altered. Arrival events are scheduled before roots, so equal-time pre-scheduled arrivals precede later-created completion events under the source's stable event sort. This tie policy is shared by all arms. Fixed ordinary-request mapping and tree numbering are specified in cohort.py, frozen with the runner.
