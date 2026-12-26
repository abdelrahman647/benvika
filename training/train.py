"""Fit extra fabric palette prototypes using pinned CC0 xkcd survey references.
Run from repo root. Candidates require review, never auto-publish weights.
"""
import csv,hashlib,json,re,subprocess
from pathlib import Path
import numpy as np
raw=subprocess.check_output(['curl','-fsS','--max-time','30','https://xkcd.com/color/rgb.txt'])
if hashlib.sha256(raw).hexdigest()!='450cca88fa6fa9a1e79c969969e05e6900b41a94f0a3a5f134e3d0b79077f890':
    raise ValueError('Reference set changed. Review license, labels and integrity first.')
def rgb(n):
    return [n>>16,n>>8&255,n&255]
palette={k:[rgb(int(v,16)) for v in values.split(',')] for k,values in
         re.findall(r'"?([A-Z][a-z ]+)"?: \[([0-9a-fx, ]+)\]',Path('lib/garmentColor.ts').read_text())}
train,test=[],[]
for line in raw.decode().splitlines()[1:]:
    name,code=line.strip().split('\t')
    name=name.replace('gray','grey')
    # Exclude mixed hue labels, reserve light blue as its own class.
    matches=[k for k in palette if k.lower() in name.split()]
    if name.endswith('light blue'):matches=['Light blue']
    if len(matches)!=1 or not name.endswith(matches[0].lower()):continue
    target=test if int(hashlib.sha256(code.encode()).hexdigest(),16)%4==0 else train
    target.append((matches[0],rgb(int(code[1:],16))))
# Optional manually reviewed fabric swatches. Keep customer data off Git.
reviewed=Path("build/reviewed-colors.csv")
if reviewed.exists():
    seen={tuple(x) for _,x in train+test}
    with reviewed.open(encoding="utf-8") as source:
        for row in csv.DictReader(source):
            if row["label"] not in palette or not re.fullmatch("#[0-9A-Fa-f]{6}",row["rgb"]):
                raise ValueError("Invalid label or RGB")
            if row["license"] not in ("CC0","owned") or not row["source"].strip():
                raise ValueError("Missing permission or source")
            sample=rgb(int(row["rgb"][1:],16))
            if tuple(sample) not in seen:
                train.append((row["label"],sample))
                seen.add(tuple(sample))
weights=np.array([2,4,1])
extra={}
for k,seeds in palette.items():
    data=np.array([x for label,x in train if label==k])
    if len(data)<6:continue
    centers=np.array(seeds,dtype=float)
    # Learn up to three additional centers, keeping existing anchors fixed.
    for _ in range(min(3,len(data)//6)):
        dist=((data[:,None]-centers)**2@weights).min(axis=1)
        centers=np.vstack([centers,data[dist.argmax()]])
        for epoch in range(10):
            labels=((data[:,None]-centers)**2@weights).argmin(axis=1)
            for j in range(len(seeds),len(centers)):
                if (labels==j).any():centers[j]=data[labels==j].mean(axis=0)
    extra[k]=[int(r*65536+g*256+b) for r,g,b in np.rint(centers[len(seeds):]).astype(int)]
# Avoid replacing known neutrals or close matches to an existing fabric anchor.
anchors=np.array([c for v in palette.values() for c in v])
extra={k:[c for c in v if max(rgb(c))-min(rgb(c))>40 and ((anchors-rgb(c))**2@weights).min()>4800] for k,v in extra.items()}
extra={k:v for k,v in extra.items() if v}
def score(model):
    refs=[(k,x) for k,v in palette.items() for x in v+[rgb(n) for n in model.get(k,[])]]
    centers=np.array([x for _,x in refs])
    return sum(refs[((centers-x)**2@weights).argmin()][0]==label for label,x in test)
print(len(train),'training samples;',len(test),'held out. Correct before:',score({}),'after:',score(extra))
Path('build').mkdir(exist_ok=True)
Path('build/vision-candidate.json').write_text(json.dumps(extra,indent=2)+'\n')
