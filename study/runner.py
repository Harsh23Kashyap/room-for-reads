from pathlib import Path
import gzip,json,sys
from cohort import cases
from backend import run,ARMS
ROOT=Path(__file__).resolve().parents[1]
if __name__=='__main__':
 output=Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/'results/first'
 if output.exists():raise SystemExit('Refusing to overwrite result directory')
 output.mkdir(parents=True)
 for case in cases():
  result=[run(case,arm) for arm in ARMS]
  body=(json.dumps(result,sort_keys=True,separators=(',',':'))+'\n').encode()
  (output/f'{case["id"]}.json.gz').write_bytes(gzip.compress(body,mtime=0))
  if int(case['id'][-3:])%16==0:print(case['id'],'complete',flush=True)
 print('Complete',len(list(output.glob('*.json.gz'))),'configurations',flush=True)
