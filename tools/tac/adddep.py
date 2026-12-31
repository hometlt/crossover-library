import sys,re
mod,newdep,after=sys.argv[1],sys.argv[2],sys.argv[3]
h=open(mod+'/DocumentHeader','rb').read()
assert h[:4]==b'H2CS'
n=int.from_bytes(h[44:48],'little'); pos=48; deps=[]
for _ in range(n):
    e=h.index(b'\0',pos); deps.append(h[pos:e].decode()); pos=e+1
tail=h[pos:]
if newdep in deps: print('already'); sys.exit()
i=next((k for k,d in enumerate(deps) if after in d),len(deps)-1)+1
deps.insert(i,newdep)
out=h[:44]+len(deps).to_bytes(4,'little')+b''.join(d.encode()+b'\0' for d in deps)+tail
open(mod+'/DocumentHeader','wb').write(out)
s=open(mod+'/DocumentInfo',encoding='utf-8').read()
lines=s.split('\n'); idx=None
for k,l in enumerate(lines):
    if '<Value>' in l and after in l: idx=k
if idx is None:
    idx=max(k for k,l in enumerate(lines) if '<Value>' in l and ('file:' in l or 'bnet:' in l))
ind=re.match(r'\s*',lines[idx]).group(0)
lines.insert(idx+1, ind+'<Value>'+newdep+'</Value>')
open(mod+'/DocumentInfo','w',encoding='utf-8',newline='').write('\n'.join(lines))
print(deps)
