import sys, re, urllib.request, urllib.parse, html
sys.stdout.reconfigure(encoding="utf-8")
UA={"User-Agent":"Mozilla/5.0"}
for q in sys.argv[1:]:
    url="https://freesound.org/search/?"+urllib.parse.urlencode({"q":q,"f":'license:"Creative Commons 0"',"s":"Rating highest"})
    page=urllib.request.urlopen(urllib.request.Request(url,headers=UA),timeout=60).read().decode("utf-8","replace")
    print("==",q)
    seen=set()
    for m in re.finditer(r'href="/people/([^/]+)/sounds/(\d+)/"[^>]*>\s*([^<]{3,120})<',page):
        a,sid,t=m.groups()
        if sid in seen: continue
        seen.add(sid); print(" ",sid,a,"|",html.unescape(t.strip())[:70])
        if len(seen)>=8: break
