"""Deterministic authored dependencies and mixed read arrivals."""
from itertools import product

def cases():
 for i,(channels,chips,read_us,feature_bytes,roots,layout,spacing) in enumerate(product([2,4],[2,4],[3,20],[64,400,1204],[4,16],['balanced','hot'],[2,8])):
  yield {'id':f'case-{i:03d}','channels':channels,'chips':chips,'read_us':read_us,'feature_bytes':feature_bytes,'roots':roots,'layout':layout,'spacing':spacing,'bandwidth':800,'page_bytes':4000}
def commands(case):
 out=[]
 for root in range(case['roots']):
  for node in range(40):
   ordinal=root*40+node;channel=ordinal%case['channels'] if case['layout']=='balanced' else 0;chip=(ordinal//case['channels'])%case['chips'] if case['layout']=='balanced' else 0
   parent=None if node==0 else f'g{root}-{(node-1)//3}'
   out.append({'id':f'g{root}-{node}','kind':'gnn','channel':channel,'chip':chip,'parent':parent,'arrival':0,'hop':0 if node==0 else 1 if node<=3 else 2 if node<=12 else 3})
 others=[(c,d) for c in range(case['channels']) for d in range(case['chips']) if (c,d)!=(0,0)]
 for i in range(32):
  c,d=(0,0) if i%2==0 else others[(i//2)%len(others)]
  out.append({'id':f'q{i}','kind':'ordinary','channel':c,'chip':d,'parent':None,'arrival':case['spacing']*(i+1),'hop':-1})
 return out
