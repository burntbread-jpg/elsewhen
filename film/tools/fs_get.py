import sys, re, json, os, urllib.request
sys.stdout.reconfigure(encoding="utf-8")
UA={"User-Agent":"Mozilla/5.0"}
def get(u,b=False):
    with urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60) as r:
        d=r.read(); f=r.geturl()
    return (d if b else d.decode("utf-8","replace")),f
out=sys.argv[1]; cred=[]
cp=os.path.join(out,"credits.json")
if os.path.exists(cp): cred=json.load(open(cp,encoding="utf-8"))
for arg in sys.argv[2:]:
    name,sid=arg.split("="); sid=int(sid)
    page,final=get("https://freesound.org/s/%d/"%sid)
    lic=[l for l in re.findall(r'href="(https?://creativecommons\.org/[^"]+)"',page) if "/licenses/" in l or "/publicdomain/" in l]
    mp3=re.search(r'data-mp3="(https://cdn\.freesound\.org/previews/[^"]+?)-lq\.mp3"',page)
    m=re.search(r"/people/([^/]+)/sounds/%d"%sid,final); t=re.search(r"<title>([^<]*)</title>",page)
    ok=bool(lic) and "publicdomain/zero" in lic[0] and mp3
    print(name,sid,m.group(1) if m else "?", lic[0] if lic else "NONE", "OK" if ok else "SKIP")
    if not ok: continue
    open(os.path.join(out,name+".mp3"),"wb").write(get(mp3.group(1)+"-hq.mp3",True)[0])
    cred=[c for c in cred if c["file"]!=name+".mp3"]
    cred.append({"file":name+".mp3","title":t.group(1).strip() if t else "?","author":m.group(1) if m else "?","source":"https://freesound.org/s/%d/"%sid,"license":lic[0]})
json.dump(cred,open(cp,"w",encoding="utf-8"),ensure_ascii=False,indent=2)
