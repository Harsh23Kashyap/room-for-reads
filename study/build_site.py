"""Project original simulator observations into compact, lossless public traces."""
from pathlib import Path
import json,gzip,hashlib
ROOT=Path(__file__).resolve().parents[1]
columns=['id','channel','chip','parent','arrival','ready','admitted','read_begin','read_finish','sample_finish','transfer_begin','transfer_end','bytes']
metrics=json.loads((ROOT/'results/metrics.json').read_text());manifest={}
for entry in metrics:
 cid=entry['case']['id'];raw=json.loads(gzip.decompress((ROOT/f'results/first/{cid}.json.gz').read_bytes()))
 data={'case':entry['case'],'columns':columns,'arms':{}}
 for run in raw:data['arms'][run['arm']]={'metrics':entry['arms'][run['arm']],'records':[[r.get(k) for k in columns] for r in run['records'].values()]}
 path=ROOT/f'website/data/traces/{cid}.json';path.write_text(json.dumps(data,separators=(',',':'))+'\n');manifest[cid]={'path':f'data/traces/{cid}.json','sha256':hashlib.sha256(path.read_bytes()).hexdigest()}
(ROOT/'website/data/index.json').write_text(json.dumps({'metrics':metrics,'manifest':manifest,'summary':json.loads((ROOT/'results/summary.json').read_text())},separators=(',',':'))+'\n')
print('Projected',len(metrics),'configurations; no upstream source files copied.')
