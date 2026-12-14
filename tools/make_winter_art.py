"""Builds the winter-theme art from the classic art. Run: python3 tools/make_winter_art.py
Outputs assets/w_lair.jpg, assets/w_snow.png, assets/w_qbox_strip.png, assets/w_qbox.gif"""
import colorsys, math, random, os
from PIL import Image
A = os.path.join(os.path.dirname(__file__), "..", "assets")
ICE_H = 205/360

def to_ice(r, g, b, sat=0.75, lift=0.0):
    h, l, s = colorsys.rgb_to_hls(r/255, g/255, b/255)
    l = min(1, l + lift*(1-l))
    rr, gg, bb = colorsys.hls_to_rgb(ICE_H, l, s*sat)
    return int(rr*255), int(gg*255), int(bb*255)

# 1) Lair -> ice cave: shift only red/orange/pink pixels (hue 330..45 deg), so the knight (blue),
#    wizard (purple/grey/yellow) and white speech bubbles keep their colors.
im = Image.open(os.path.join(A, "lair.jpg")).convert("RGB"); px = im.load(); W, H = im.size
for y in range(H):
    for x in range(W):
        r, g, b = px[x, y]
        h, l, s = colorsys.rgb_to_hls(r/255, g/255, b/255); hd = h*360
        if s > 0.18 and (hd >= 330 or hd < 45) and l > 0.06:
            px[x, y] = to_ice(r, g, b, sat=0.7, lift=0.18)
im.save(os.path.join(A, "w_lair.jpg"), quality=88)

# 2) Fire strip -> snowdrift strip, same 1600x144, chunky 8px pixels like the fire art
random.seed(7); W, H, P = 1600, 144, 8
snow = Image.new("RGBA", (W, H), (0, 0, 0, 0)); sp = snow.load()
top = (4, 12, 26)
def mound(x):
    return (0.52*H + 0.10*H*math.sin(x/97) + 0.07*H*math.sin(x/41+1.3) + 0.04*H*math.sin(x/17+0.4))
cols = W//P; rows = H//P
for cx in range(cols):
    x = cx*P + P/2; m = mound(x) + random.uniform(-3, 3)
    for cy in range(rows):
        y = cy*P + P/2
        if y < m:   # clear air above the drift (transparent, so the board shows through), with a few flakes
            t = y/m
            c = (0, 0, 0, 0)
            if random.random() < 0.035*t + 0.01: c = (220, 236, 255, 255) if random.random() < .6 else (150, 190, 235, 255)
        else:       # snow: blue shadow at the crest, bright below, sparkles
            d = (y - m)/(H - m + 1)
            base = 200 + int(55*min(1, d*1.6))
            c = (base - 40 + int(25*d), base - 18 + int(10*d), 255)
            if d < 0.12: c = (150, 196, 240)
            if random.random() < 0.05: c = (255, 255, 255)
            if random.random() < 0.04 and d > .2: c = (178, 214, 245)
            c = c + (255,)
        for yy in range(cy*P, min(H, cy*P+P)):
            for xx in range(cx*P, min(W, cx*P+P)): sp[xx, yy] = c
snow.save(os.path.join(A, "w_snow.png"))

# 3) Mystery block strip + gif -> ice blocks (black outline/? shadow kept)
def ice_img(img):
    img = img.convert("RGBA"); p = img.load()
    for y in range(img.size[1]):
        for x in range(img.size[0]):
            r, g, b, a = p[x, y]
            if a and max(r, g, b) > 40: p[x, y] = to_ice(r, g, b, sat=0.85, lift=0.12) + (a,)
    return img
ice_img(Image.open(os.path.join(A, "qbox_strip.png"))).save(os.path.join(A, "w_qbox_strip.png"))
g = Image.open(os.path.join(A, "qbox.gif")); frames = []; durs = []
try:
    while True:
        frames.append(ice_img(g.copy())); durs.append(g.info.get("duration", 200)); g.seek(g.tell()+1)
except EOFError: pass
frames[0].save(os.path.join(A, "w_qbox.gif"), save_all=True, append_images=frames[1:], duration=durs, loop=0, disposal=2, transparency=0)
print("ok", [f for f in os.listdir(A) if f.startswith("w_")])
