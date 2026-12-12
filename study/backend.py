"""Out-of-tree admission harness; no upstream methods or files are patched."""
import hashlib,json,os,sys
from pathlib import Path
from collections import defaultdict
from types import SimpleNamespace
from cohort import commands
ROOT=Path(__file__).resolve().parents[1]
UPSTREAM=Path(os.environ.get('SIMPYSSD_PATH',ROOT/'sources/SimpySSD')).resolve()
intake=json.loads((ROOT/'study/intake.json').read_text())
for name,digest in intake['source_hashes'].items():
 assert hashlib.sha256((UPSTREAM/name).read_bytes()).hexdigest()==digest,name
sys.path.insert(0,str(UPSTREAM/'src'))
import sim
import ssd_estimate as backend
import util
from ssd_config import ssd_config
backend.logger.disabled=True
ARMS=['isolation','eager','cap1','cap2']

class CommandRecord:
 def __init__(self,owner,cmd):self.owner=owner;self.cmd=cmd
 def set_time(self,name,now):
  r=self.owner.records[self.cmd.study_id];assert name not in r,(self.cmd.study_id,name)
  r[name]=now
  if name=='transfer_begin':r['bytes']=self.cmd.data_sz
class Stats:
 def __init__(self,owner):self.owner=owner;self.cmd_stat={}
 def chip_busy(self,*args):pass
 def channel_busy(self,*args):pass
 def start_hop(self,*args):pass
class Workload:
 def __init__(self,case,arm):
  self.case=case;self.arm=arm;self.inputs=commands(case);self.byid={x['id']:x for x in self.inputs};self.children=defaultdict(list)
  for x in self.inputs:
   if x['parent'] is not None:self.children[x['parent']].append(x['id'])
  self.app=SimpleNamespace(cmd2hop={});self.stat=Stats(self);self.ssd=backend.SSD(self);self.records={};self.ready=defaultdict(list);self.active_g=defaultdict(int);self.active_q=defaultdict(int);self.held=[];self.g_done=0;self.g_total=case['roots']*40;self.g_end=None;self.admission=[]
 def do(self,event):self.arrive(event.args['id'])
 def arrive(self,rid):
  item=self.byid[rid];self.records[rid]={**item,'ready':sim.engine.now}
  if item['kind']=='ordinary':
   if self.arm=='isolation' and self.g_done<self.g_total:self.held.append(rid)
   else:self.issue(rid)
  elif self.arm.startswith('cap'):
   key=(item['channel'],item['chip']);self.ready[key].append(rid);self.drain(key)
  else:self.issue(rid)
 def issue(self,rid):
  r=self.records[rid];key=(r['channel'],r['chip']);r['admitted']=sim.engine.now
  if r['kind']=='gnn':self.active_g[key]+=1
  else:self.active_q[key]+=1
  self.admission.append({'time':sim.engine.now,'event':'admit','id':rid,'gnn':self.active_g[key],'ordinary':self.active_q[key],'channel':key[0],'chip':key[1]})
  cmd=backend.Cmd('sample' if r['kind']=='gnn' else 'read',r['channel'],r['chip'],data_sz=self.case['page_bytes']);cmd.has_feat=r['kind']=='gnn';cmd.study_id=rid;self.app.cmd2hop[cmd]=r['hop'];self.stat.cmd_stat[cmd]=CommandRecord(self,cmd);self.ssd.issue(cmd)
 def drain(self,key):
  cap=int(self.arm[-1]);pending=self.ready[key]
  while pending and self.active_g[key]<cap and not self.active_q[key]:self.issue(pending.pop(0))
 def process(self,cmd):
  rid=cmd.study_id;r=self.records[rid];r['completed']=sim.engine.now;key=(r['channel'],r['chip'])
  if r['kind']=='gnn':self.active_g[key]-=1;self.g_done+=1
  else:self.active_q[key]-=1
  self.admission.append({'time':sim.engine.now,'event':'complete','id':rid,'gnn':self.active_g[key],'ordinary':self.active_q[key],'channel':key[0],'chip':key[1]})
  for child in self.children[rid]:self.arrive(child)
  if self.g_done==self.g_total and self.g_end is None:
   self.g_end=sim.engine.now
   for pending in self.held:self.issue(pending)
   self.held=[]
  if self.arm.startswith('cap'):self.drain(key)
 def run(self):
  for item in self.inputs:
   if item['kind']=='ordinary':sim.engine.add(sim.Event(self,'arrival',item['arrival'],{'id':item['id']}))
  for item in self.inputs:
   if item['kind']=='gnn' and item['parent'] is None:self.arrive(item['id'])
  events=0
  while sim.engine.events:
   e=sim.engine.events[0]
   if e.func in ['read_finish','sample_finish']:
    cmd=e.args['buf'].cmd;self.records[cmd.study_id][e.func]=e.time
   sim.engine.exec();events+=1
   if events>1000000:raise RuntimeError('Unexpected event count; preserve failure')
  assert len(self.records)==len(self.inputs) and len(self.ssd.finished_cmd)==len(self.inputs)
  for channel in self.ssd.channels:
   assert not channel.queued_cmd and channel.transfer_cmd is None
   for chip in channel.chips:assert not chip.queued_cmd and chip.exec_cmd is None and chip.transfer_cmd is None and all(b.empty for b in chip.buffer)
  return {'arm':self.arm,'case':self.case,'gnn_end':self.g_end,'makespan':sim.engine.now,'event_count':events,'records':{k:self.records[k] for k in sorted(self.records)},'admission':self.admission}

def run(case,arm):
 assert not sim.engine.events
 sim.engine.now=0;backend.Cmd.cmd_id=0
 ssd_config.channel_bw_mbps=case['bandwidth'];ssd_config.read_latency_us=case['read_us'];ssd_config.write_latency_us=30;ssd_config.pg_sz_kb=case['page_bytes']/1000;ssd_config.num_channel=case['channels'];ssd_config.num_chip=case['chips'];util.graph_params['feat_sz']=case['feature_bytes']
 return Workload(case,arm).run()
