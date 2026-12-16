"""Estimate word timings for an MP3 rendered in the ElevenLabs web app (no API timestamps).

    python ops/brief/align_from_audio.py web/public/brief/morning-brief.mp3 ops/brief/script.txt web/public/brief/alignment.json

Detects pauses with ffmpeg, then uses dynamic programming to match each stretch of
speech to a run of words (favouring punctuation), and spreads words within it by length.
Writes the same character-alignment format as the API with-timestamps endpoint.
"""
import re, json, subprocess, sys
mp3, script_path, out = sys.argv[1:4]
text = open(script_path).read().strip()
words = text.split()
dur = float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',mp3]))
log = subprocess.run(['ffmpeg','-hide_banner','-i',mp3,'-af','silencedetect=noise=-38dB:d=0.18','-f','null','-'],capture_output=True,text=True).stderr
st=[float(x) for x in re.findall(r'silence_start: ([\d.]+)',log)]; en=[float(x) for x in re.findall(r'silence_end: ([\d.]+)',log)]
sil=list(zip(st,en))
lead = 0.0
if sil and sil[-1][1] >= dur-0.05: tail = sil.pop()[0]
else: tail = dur
# speech segments
segs=[]; t=lead
for s,e in sil: segs.append((t,s)); t=e
segs.append((t,tail))
K=len(segs); N=len(words)
w=[len(re.sub(r'[^\w]','',x))+1.5 for x in words]
pre=[0]
for x in w: pre.append(pre[-1]+x)
speech=sum(b-a for a,b in segs); rate=speech/pre[-1]
punct=[1 if re.search(r'[.,:;!?]$',words[i]) else 0 for i in range(N)]
INF=1e18
# dp[k][j]: first k segments cover words[0:j]
dp=[[INF]*(N+1) for _ in range(K+1)]; bk=[[0]*(N+1) for _ in range(K+1)]
dp[0][0]=0
for k in range(1,K+1):
    a,b=segs[k-1]; d=b-a
    for j in range(1,N+1):
        best=INF;arg=0
        for i in range(max(0,j-40),j):
            if dp[k-1][i]>=INF: continue
            exp=(pre[j]-pre[i])*rate
            c=dp[k-1][i]+((d-exp)/max(exp,0.3))**2*4 + (0 if (j==N or punct[j-1]) else 1.2)
            if c<best: best=c;arg=i
        dp[k][j]=best;bk[k][j]=arg
j=N;cuts=[]
for k in range(K,0,-1):
    i=bk[k][j];cuts.append((i,j));j=i
cuts.reverse()
res=[]
for (i,j),(a,b) in zip(cuts,segs):
    tot=pre[j]-pre[i]; t=a
    for x in range(i,j):
        d=(b-a)*w[x]/tot; res.append({'word':words[x],'start':round(t,3),'end':round(t+d,3)}); t+=d
# emit ElevenLabs-style character alignment so the player code path is identical
chars=[];cs=[];ce=[]
for n,r in enumerate(res):
    L=len(r['word']); step=(r['end']-r['start'])/L
    for c_i,ch in enumerate(r['word']):
        chars.append(ch); cs.append(round(r['start']+c_i*step,3)); ce.append(round(r['start']+(c_i+1)*step,3))
    if n<len(res)-1: chars.append(' '); cs.append(r['end']); ce.append(res[n+1]['start'])
json.dump({'characters':chars,'character_start_times_seconds':cs,'character_end_times_seconds':ce,'source':'estimated from pauses in the ElevenLabs render (ffmpeg silencedetect)'},open(out,'w'))
for (i,j),(a,b) in zip(cuts,segs): print(f'{a:6.2f}-{b:6.2f}  '+' '.join(words[i:j]))
