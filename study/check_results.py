"""Independent saved trace/resource/metric checks. Does not import the backend."""
import json,gzip,math,hashlib
from pathlib import Path
from itertools import product
ROOT=Path(__file__).resolve().parents[1]
for seal in ['RUN_FREEZE.json','FIRST_RESULTS.json']:
 for name,digest in json.loads((ROOT/seal).read_text()).items():assert hashlib.sha256((ROOT/name).read_bytes()).hexdigest()==digest,(seal,name)
configs=list(product([2,4],[2,4],[3,20],[64,400,1204],[4,16],['balanced','hot'],[2,8]))
paths=sorted((ROOT/'results/first').glob('*.gz'));assert len(paths)==len(configs)==192
summary=[]
def eq(a,b):assert abs(a-b)<1e-8,(a,b)
def no_overlap(intervals):
 ordered=sorted(intervals)
 for a,b in zip(ordered,ordered[1:]):assert b[0]>=a[1]-1e-8,(a,b)
def capacity(intervals,limit):
 count=peak=0
 for _,delta in sorted([(a,1) for a,b in intervals]+[(b,-1) for a,b in intervals]):count+=delta;peak=max(peak,count);assert count>=0
 assert count==0 and peak<=limit,(count,peak)
def percentile(values,p):return sorted(values)[math.ceil(len(values)*p)-1]
for index,(path,conf) in enumerate(zip(paths,configs)):
 arms=json.loads(gzip.decompress(path.read_bytes()));assert [a['arm'] for a in arms]==['isolation','eager','cap1','cap2']
 c,d,read,feat,roots,layout,spacing=conf
 config={'id':f'case-{index:03d}','channels':c,'chips':d,'read_us':read,'feature_bytes':feat,'roots':roots,'layout':layout,'spacing':spacing,'bandwidth':800,'page_bytes':4000}
 records_ids={f'g{r}-{n}' for r in range(roots) for n in range(40)}|{f'q{i}' for i in range(32)}
 output={'case':config,'arms':{}}
 for arm in arms:
  assert arm['case']==config;records=arm['records'];assert set(records)==records_ids
  channels={i:[] for i in range(c)};dies={(i,j):[] for i in range(c) for j in range(d)};buffers={key:[] for key in dies}
  for rid,r in records.items():
   assert r['id']==rid
   if rid.startswith('g'):
    root,node=map(int,rid[1:].split('-'));ordinal=root*40+node;channel=ordinal%c if layout=='balanced' else 0;chip=(ordinal//c)%d if layout=='balanced' else 0
    parent=None if not node else f'g{root}-{(node-1)//3}'
    assert r['kind']=='gnn' and r['parent']==parent and r['arrival']==0
    eq(r['ready'],0 if parent is None else records[parent]['completed'])
    assert r['bytes']==feat;eq(r['sample_finish']-r['read_finish'],.2+feat/1365);ready=r['sample_finish']
   else:
    i=int(rid[1:]);other=[(a,b) for a in range(c) for b in range(d) if (a,b)!=(0,0)];channel,chip=(0,0) if i%2==0 else other[(i//2)%len(other)]
    assert r['kind']=='ordinary' and r['parent'] is None;eq(r['arrival'],spacing*(i+1));eq(r['ready'],r['arrival']);assert r['bytes']==4000 and 'sample_finish' not in r;ready=r['read_finish']
   assert(r['channel'],r['chip'])==(channel,chip)
   assert r['admitted']>=r['ready']-1e-8 and r['read_begin']>=r['admitted']-1e-8
   eq(r['read_finish']-r['read_begin'],read);assert r['transfer_begin']>=ready-1e-8
   eq(r['transfer_end']-r['transfer_begin'],r['bytes']/800);eq(r['completed'],r['transfer_end'])
   channels[channel].append((r['transfer_begin'],r['transfer_end']));dies[channel,chip].append((r['read_begin'],r['read_finish']));buffers[channel,chip].append((r['read_begin'],r['transfer_end']))
  for spans in channels.values():no_overlap(spans)
  for spans in dies.values():no_overlap(spans)
  for spans in buffers.values():capacity(spans,2)
  g_end=max(r['completed'] for r in records.values() if r['kind']=='gnn');eq(g_end,arm['gnn_end']);eq(max(r['completed'] for r in records.values()),arm['makespan'])
  counts={key:[0,0] for key in dies};seen_admit=set();seen_done=set()
  for event in arm['admission']:
   rid=event['id'];r=records[rid];key=(r['channel'],r['chip']);a=counts[key];ix=0 if r['kind']=='gnn' else 1
   if event['event']=='admit':
    assert rid not in seen_admit;seen_admit.add(rid);eq(event['time'],r['admitted'])
    if arm['arm'].startswith('cap') and ix==0:assert a[1]==0 and a[0]<int(arm['arm'][-1])
    a[ix]+=1
   else:
    assert rid in seen_admit and rid not in seen_done;seen_done.add(rid);eq(event['time'],r['completed']);a[ix]-=1;assert a[ix]>=0
   assert (event['gnn'],event['ordinary'])==tuple(a)
  assert seen_admit==seen_done==records_ids
  if arm['arm']=='isolation':assert all(r['admitted']>=g_end-1e-8 for r in records.values() if r['kind']=='ordinary')
  if arm['arm']=='eager':assert all(abs(r['admitted']-r['ready'])<1e-8 for r in records.values())
  latencies=[r['completed']-r['arrival'] for r in records.values() if r['kind']=='ordinary']
  output['arms'][arm['arm']]={'p50':percentile(latencies,.5),'p95':percentile(latencies,.95),'max':max(latencies),'gnn_end':g_end,'makespan':arm['makespan'],'commands':len(records)}
 summary.append(output)
(ROOT/'results/metrics.json').write_text(json.dumps(summary,indent=2)+'\n')
comparisons={}
for candidate,reference in [('cap1','isolation'),('cap1','eager'),('cap2','isolation'),('cap2','eager'),('eager','isolation')]:
 wins=ties=losses=penalty5=0;deltas=[];penalties=[]
 for row in summary:
  a=row['arms'][candidate];b=row['arms'][reference];delta=a['p95']-b['p95'];penalty=(a['gnn_end']/b['gnn_end']-1)*100
  wins+=delta< -1e-8;ties+=abs(delta)<=1e-8;losses+=delta>1e-8;penalty5+=penalty>5+1e-8;deltas.append(delta);penalties.append(penalty)
 comparisons[f'{candidate}_vs_{reference}']={'cases':192,'p95_lower':wins,'p95_tied':ties,'p95_higher':losses,'gnn_penalty_over_5pct':penalty5,'median_p95_delta_us':percentile(deltas,.5),'median_gnn_penalty_pct':percentile(penalties,.5),'max_gnn_penalty_pct':max(penalties)}
(ROOT/'results/summary.json').write_text(json.dumps(comparisons,indent=2)+'\n');print('All192 configurations ×4 arms pass independent identity, timing, resource and admission checks.');print(json.dumps(comparisons,indent=2))
