import json, math, sys
from PIL import Image, ImageDraw
d=json.load(open("ref/osm.json")); nodes={e["id"]:(e["lat"],e["lon"]) for e in d["elements"] if e["type"]=="node" and "lat" in e}

exec(open("courses.js").read().replace("window.ONCORUN_COURSES =","C=").split("\n",2)[2]) 
W=json.load(open("tools/waypoints.json"))
key=sys.argv[1] if len(sys.argv)>1 else "walk"
la0,la1,lo0,lo1=(37.5600,37.5700,126.9325,126.9430) if key=="walk" else (37.5600,37.5785,126.9320,126.9450)
S=1800; k=math.cos(37.567*math.pi/180)
w=int(S*(lo1-lo0)*k/(la1-la0)); im=Image.new("RGB",(w,S),"white"); dr=ImageDraw.Draw(im)
P=lambda p:((p[1]-lo0)/(lo1-lo0)*w,(la1-p[0])/(la1-la0)*S)
for e in d["elements"]:
    if e["type"]=="way" and "highway" in e.get("tags",{}):
        pts=[P(nodes[n]) for n in e.get("nodes",[]) if n in nodes]
        col=(200,200,200) if e["tags"]["highway"]!="steps" else (240,200,200)
        if len(pts)>1: dr.line(pts,fill=col,width=1)
    if "building" in e.get("tags",{}) and e["type"]=="way":
        pts=[P(nodes[n]) for n in e.get("nodes",[]) if n in nodes]
        if len(pts)>2: dr.polygon(pts,outline=(180,200,230))
pts=[P(p) for p in C[key]["path"]]; dr.line(pts,fill=(220,30,30),width=4)
for i,p in enumerate(W[key]["waypoints"]):
    x,y=P(p); dr.ellipse([x-6,y-6,x+6,y+6],outline=(0,0,200),width=2); dr.text((x+8,y-6),str(i),fill=(0,0,200))
for e in d["elements"]:
    t=e.get("tags",{})
    if "name" in t and "center" in e and ("building" in t or "leisure" in t or "amenity" in t):
        x,y=P((e["center"]["lat"],e["center"]["lon"]))
        if 0<x<w and 0<y<S: dr.text((x,y),t["name"][:8],fill=(90,90,160))
im.save(f"ref/debug-{key}.png")
