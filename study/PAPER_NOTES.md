# BeaconGNN reading notes and experiment boundary

Wang, Pan, An, Zhang & Reinman, HPCA2024, DOI10.1109/HPCA57654.2024.00033. Author-hosted15-page paper fully read through conclusion/references. Its layout-heavy diagrams caused a truncated combined read, so those lines were reread individually with whitespace collapsed. No claim that later Epic was fully read; only its abstract/method outline was inspected during selection.

The key design combines out-of-order neighbor sampling, die-side filtering and channel command routing. §VI-G defers ordinary requests during acceleration until mini-batch completion. §VIII suggests latency-critical GNN query applications. Those two points motivate a mixed-request scheduling study. We do not reproduce the paper's throughput/energy numbers, train a GNN, use its scaled datasets, model the full frontend/firmware/accelerator stack, or execute real SSD I/O.

Released SimpySSD commit9e803b903f7dfb7f5e5e8267a4518ae235bcd7bd has a pure-Python event/flash backend usable without PyTorch. Inspected sim.py, ssd_estimate.py, util.py, ssd_config.py, test_ssd.py and ULL configuration. Relevant semantics include per-die two-buffer read/transfer overlap, per-channel FIFO transfer arbitration, sample latency and useful-byte transfer size. Units use4KB=4000bytes and bytes/(MB/s)=microseconds; preserve that convention rather than silently changing it to4096.

No license file was found, so upstream code/logo/source patches are excluded from publication. Our independent harness will import the pinned private checkout by path and record source hashes. It changes workload admission only, not source component methods. A replication command can acquire the same public upstream commit; do not claim a license grant.

The application will compare ordinary-read latency against GNN-backend completion. All traces are authored dependency trees and ordinary-read arrivals, not real measured user traffic or graph samples. Outcomes will be labeled simulated backend time, not wall-clock hardware latency or an end-to-end GNN gain. Source scheduling/arbitration remains fixed; no inference of physical SSD quality of service.
