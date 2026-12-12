# Room for Reads: mixed-request admission on the BeaconGNN backend

**Cap1 buys ordinary-read latency at a substantial GNN completion cost.** It lowers p95 in every one of the 192 tested configurations, but increases GNN-backend completion time by more than 5% in 184 of them compared with batch isolation. It is not a general performance improvement.

| Candidate / control | Ordinary p95 lower / tied / higher | Median p95 change (µs) | Median GNN completion penalty | Cases with >5% GNN penalty |
|---|---:|---:|---:|---:|
| Cap1 / batch isolation | 192 / 0 / 0 | −821.06 | +40.17% | 184 / 192 |
| Cap1 / eager mixed | 192 / 0 / 0 | −180.00 | +12.01% | 126 / 192 |
| Cap2 / batch isolation | 192 / 0 / 0 | −801.06 | +21.24% | 166 / 192 |
| Cap2 / eager mixed | 192 / 0 / 0 | −176.50 | +0.69% | 51 / 192 |
| Eager mixed / batch isolation | 192 / 0 / 0 | −661.06 | +16.89% | 149 / 192 |

Cap1's maximum GNN completion penalty is 289.92% against isolation and 140.58% against eager mixed. Cap2's smaller median penalty against eager does not remove the tail: its maximum is 129.18%. These cases must remain visible when choosing a policy.

Medians use the registered nearest-rank convention. Each configuration has 32 ordinary reads, so p95 is the 31st sorted response latency. The 192 configurations form an authored Cartesian census, not independent production samples. No population interval or physical SSD speedup is inferred.

## What actually ran

The released SimpySSD flash backend, pinned to `9e803b903f7dfb7f5e5e8267a4518ae235bcd7bd`, executes unchanged. The original out-of-tree harness controls when requests are admitted; it does not patch flash components, channel arbitration or event ordering. There are 768 simulations and 331,776 command executions across the four policies.

Each synthetic GNN request tree has three fanout-three hops: 40 sample commands per root. Children become ready when their parent finishes. Configurations cross two channel counts, two die counts, two read latencies, three feature lengths, two root counts, balanced/hot mapping and two ordinary-read arrival spacings. The commands are authored dependencies, not actual samples from a graph dataset. No model training, accelerator computation, host software stack or real storage I/O runs.

The source models two buffers per die and serialized channel transfers. Timing retains its decimal convention: a 4 KB page is 4,000 bytes. Sample commands transfer the source's configured useful feature bytes. These simulated microseconds are not laptop wall-clock timings or measurements from physical NAND.

## Why this extends the paper

BeaconGNN §VI-G defers ordinary storage requests until a mini-batch ends. This study tests admission policies for coexistence with latency-sensitive reads, a different objective from the paper's end-to-end throughput evaluation. Batch isolation represents only that mode policy; it does not reproduce the full paper baseline. Eager mixed is a stronger control. Fixed caps of one and two GNN commands per die are ablations, not a winner tuned on the results.

Ordinary requests cannot preempt admitted commands. Under capped policies, newly ready GNN work waits while ordinary reads are outstanding on that die. The lower ordinary-read tail therefore comes with less GNN concurrency and interference from regular reads. The measured trade-off, not a claimed architecture speedup, is the result.

## Independent checks and chronology

Protocol commit `a28f6ff` and harness freeze `bf08d07` precede input generation and scoring. One execution-order deviation is retained in [DEVIATIONS.md](study/DEVIATIONS.md): the planned tiny plumbing fixture did not precede the first full cohort. Ten analytical controls were subsequently run and passed; they are post-run controls, not retroactive preflight evidence.

The independent checker verifies all 192 configurations, command identities, arrivals and dependencies, completion without loss, flash/sample/transfer durations, die and channel nonoverlap, two-buffer capacity and admission bounds. It recomputes p50, p95, maximum latency, GNN completion, makespan and paired counts from the recorded intervals. Every compressed first result matches a fresh full replay byte for byte. The upstream checkout remains unchanged.

## Source and publication boundary

No LICENSE or COPYING file was found in the upstream checkout. We do not redistribute its source, logo, diagrams or source-containing patches. This repository contains original harness code, authored inputs, recorded outputs and source hashes. Reproduction imports a separately acquired pinned checkout. The paper PDF and the private source checkout are excluded.

The backend omits the full graph format, firmware/core scheduling, DRAM bottlenecks, GNN accelerator and host processing. There are no writes, garbage collection, errors, caching or production request distributions. A retrospective latency target in the planned review application is an exploration aid, not a service guarantee.

## Review application

Room for Reads exposes all 192 saved configurations and four policies, request timelines, channel/die buffer activity, a paired trade-off plot and retrospective target filters. It saves local rationale and exports source-bound JSON reviews. It replays recorded intervals rather than running storage I/O. Publication status is tracked separately from this scientific record.
