"""Render Luma's local instrumental sampler. Requires numpy, scipy, ffmpeg."""
import json,subprocess,pathlib
import numpy as np
from scipy.signal import lfilter
sr=32000
titles=['Afterglow','Tidal Echo','Red Shift','Half Moon','Summit','Daybreak','Wild Pines','Night Drive','Stillness','Mercury']
albums=['Violet Hour','Deep Current','Signal','Dreamscape','North','Mirage','Evergreen','City Lights','Winter Air','Liquid State']
alltracks=[]
for k,title in enumerate(titles):
 rng=np.random.default_rng(42+k)
 beat=60/[82,74,108,68,88,92,76,106,65,112][k]
 bars=40 if k==0 else 24
 duration=int(beat*4*bars+4)
 out=np.zeros((sr*duration,2))
 def add(pos,signal,pan=.5):
  start=int(sr*beat*pos)
  for ch,amp in enumerate([1-pan,pan]):
   seg=out[start:start+len(signal),ch];seg+=amp*signal[:len(seg)]
 def note(pos,n,kind,amp,pan=.5):
  t=np.arange(int([2,5.6,2.4][kind]*sr))/sr
  w=2*np.pi*t*440*2**((n-69)/12)
  if kind==0: sig=(np.sin(w+0.58*np.sin(2*w)*np.exp(-5*t))+.17*np.sin(3*w))*np.exp(-3.9*t)*(1-np.exp(-170*t))
  if kind==1: sig=(np.sin(w)+np.sin(w*1.003)+.32*np.sin(2*w))*np.exp(-.55*t)*(1-np.exp(-3*t))
  if kind==2: sig=(np.sin(w)+.26*np.sin(2*w))*np.exp(-2*t)*(1-np.exp(-28*t))
  sig*=amp*np.minimum(1,(t[-1]-t)*4)
  add(pos,sig,pan)
  if kind==0:
   add(pos+.75,sig*.32,1-pan);add(pos+1.5,sig*.14,pan)
 root=[48,45,46,50,43,47,45,41,49,43][k]
 seq=[[5,7,9,0],[9,5,0,7],[2,9,5,7],[0,4,9,5],[5,4,2,9]][k%5]
 melody=rng.choice([0,1,2,3,4],(4,8))
 for b in range(bars):
  r=seq[b%4]
  chord=[root+r+x for x in ([0,3,7,10,14] if r in [2,4,9] else [0,4,7,10 if r==7 else 11,14])]
  for j,n in enumerate(chord):
   note(4*b+j*.025,n,1,.056,.2+j*.15)
  for j in range(8):
   if j and rng.random()<.42: continue
   n=chord[melody[b%4,j]]+12*(1+int(b%8>=4 and j in [3,6]))
   note(4*b+j*.5+(j%2)*.036,n,0,rng.uniform(.09,.195),rng.uniform(.24,.76))
  if b<4 or b>=bars-3: continue
  for i in [0,2.5]:
   note(b*4+i,root+r-12,2,.34)
   t=np.arange(sr//2)/sr
   add(b*4+i,.38*np.sin(2*np.pi*(49*t+2.6*(1-np.exp(-32*t))))*np.exp(-13*t))
  for j in range(8):
   t=np.arange(sr//4)/sr
   if j in [2,6]: add(b*4+j*.5,rng.normal(size=len(t))*.049*np.exp(-25*t))
   if j%2: add(b*4+j*.5+.016,np.diff(rng.normal(size=len(t)+1))*.012*np.exp(-85*t),.65)
 for d in [.057,.113,.181,.261]:
  m=int(d*sr);out[m:]+=.19*out[:-m,::-1]
 out[-4*sr:]*=np.linspace(1,0,4*sr)[:,None]
 out=np.tanh(out*1.95)
 path=pathlib.Path(f'public/sessions/{k}.mp3')
 subprocess.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar',str(sr),'-ac','2','-i','-','-b:a','96k','-metadata','title='+title,'-metadata','artist=Luma Sessions',str(path)],input=out.astype('<f4').tobytes(),check=True)
 alltracks.append(dict(title=title,album=albums[k],duration=duration,size=path.stat().st_size,wave=[round(float(np.mean(abs(a)))*1000) for a in np.array_split(out,112)]))
pathlib.Path('src/sessions.json').write_text(json.dumps(alltracks))
