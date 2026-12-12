# Room for Reads

A mixed-request admission study using the released BeaconGNN simulator backend. [Open the review application](https://harsh23kashyap.github.io/room-for-reads/).

Across 192 authored configurations, Cap 1 reduces ordinary-read p95 in every comparison with batch isolation, but exceeds a 5% GNN completion penalty in 184. This is a latency trade-off, not a general speedup. See [FINDINGS.md](FINDINGS.md), the [prospective protocol](study/PROTOCOL.md), and the retained [execution deviation](study/DEVIATIONS.md).

The application includes exact request intervals, four-policy comparisons, channel/die activity, retrospective target filtering, local review notes and JSON export. All 331,776 projected command intervals are checked against first outputs. Times are simulated microseconds. No physical SSD, full GNN, real graph dataset or production workload is evaluated.

## Reproduce

Python 3.14 and Node 22 were used. Acquire the upstream repository separately:

```sh
git clone https://github.com/wangyuyue/SimpySSD sources/SimpySSD
git -C sources/SimpySSD checkout 9e803b903f7dfb7f5e5e8267a4518ae235bcd7bd
python study/check_seals.py
python study/check_results.py
python study/runner.py /tmp/room-for-reads-fresh
node study/check_site.mjs
python -m http.server 4460 --directory website
```

Compare decompressed fresh case bodies with `results/first` before interpreting a reproduction. The pinned source hashes are enforced by the harness. The original first results are never overwritten. The ten analytical controls were run after the main cohort, not as preflight.

## Source and licensing

Wang et al., *BeaconGNN: Large-Scale GNN Acceleration with Out-of-Order Streaming In-Storage Computing*, HPCA 2024. DOI: https://doi.org/10.1109/HPCA57654.2024.00033.

No LICENSE/COPYING file was found at the pinned upstream commit. This repository does not redistribute upstream source, paper figures or PDF. The original harness, authored inputs, recorded results and application are MIT licensed; that license does not grant rights to upstream work. Public Sans has its separate OFL notice in `website/fonts/`.

## Verification limits

The independent checker covers command identities, timing, dependencies, resource occupancy, admission rules and metrics. Browser checks cover selected controls, export and enlarged mobile text. Automated accessibility checks do not replace spoken screen-reader, full SVG contrast, OS reduced-motion, print or browser-zoom review. Hosted publication and its exact artifact proof are recorded separately.
