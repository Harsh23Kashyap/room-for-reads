"""Post-run analytical controls; these did not precede the first cohort."""
from pathlib import Path
from types import SimpleNamespace
import json
from backend import sim,backend,ssd_config
ROOT=Path(__file__).resolve().parents[1]
rows=[]
for read in [3,20]:
 for n in [0,1,2,3,16]:
  assert not sim.engine.events;sim.engine.now=0;backend.Cmd.cmd_id=0
  ssd_config.channel_bw_mbps=800;ssd_config.read_latency_us=read;ssd_config.write_latency_us=30;ssd_config.pg_sz_kb=4;ssd_config.num_channel=1;ssd_config.num_chip=1
  done=[];system=SimpleNamespace(stat=None,process=lambda cmd:done.append(sim.engine.now));ssd=backend.SSD(system)
  for _ in range(n):ssd.issue(backend.Cmd('read',0,0))
  while sim.engine.events:sim.engine.exec()
  expected=0 if not n else read+5+(n-1)*max(read,5)
  assert sim.engine.now==expected and len(done)==n,(read,n,sim.engine.now,expected)
  rows.append({'read_us':read,'requests':n,'source_completion_us':sim.engine.now,'analytical_completion_us':expected,'buffers':2,'pass':True})
(ROOT/'results/postrun-controls.json').write_text(json.dumps({'chronology':'After first full cohort; see study/DEVIATIONS.md','checks':rows},indent=2)+'\n')
print('10 post-run analytical controls pass; zero, one, two and pipelined read requests.')
