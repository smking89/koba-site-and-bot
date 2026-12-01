"""The KOBA Rivals background: a deep navy screen with a soft blue glow in the middle and a woven texture.

The glow is one smooth Gaussian falloff (no colour stops, so no rings), computed in floating point and dithered by
the texture itself, so 8-bit steps never line up into circles. The texture is a fine canvas weave plus soft mottling.
"""
import numpy as np, sys, os
from PIL import Image, ImageFilter
out = sys.argv[1]
W, H = (int(sys.argv[2]), int(sys.argv[3])) if len(sys.argv) > 3 else (1440, 3120)
rng = np.random.default_rng(21)
y, x = np.mgrid[0:H, 0:W].astype(np.float64)
cx, cy = W * 0.5, H * 0.45
# Distance in an ellipse a bit taller than wide, so the glow fills the middle of a phone screen.
if W > H:
    d2 = ((x - cx) / (W * 0.42)) ** 2 + ((y - cy) / (H * 0.55)) ** 2
else:
    d2 = ((x - cx) / (W * 0.55)) ** 2 + ((y - cy) / (H * 0.30)) ** 2
glow = np.exp(-d2 * 1.5)              # 1 in the centre, falling smoothly to 0
glow = glow ** 0.9
edge = np.array([5, 12, 32], float)     # #050c20
mid = np.array([14, 33, 78], float)     # deep blue
core = np.array([36, 66, 128], float)   # bright centre
g2 = np.clip(glow, 0, 1)[..., None]
img = edge + (mid - edge) * np.clip(g2 * 1.25, 0, 1) + (core - mid) * g2 ** 2.4

# Soft mottling: large, faint cloudy variation so the glow looks lit, not drawn with a compass.
small = rng.normal(0, 1, (H // 160 + 2, W // 160 + 2))
mott = np.array(Image.fromarray(((small - small.min()) / np.ptp(small) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(140)), float)
mott = (mott - mott.mean()) / (mott.std() + 1e-6)
img *= (1 + 0.018 * mott)[..., None]

# Canvas weave: threads every 6 px both ways, slightly irregular, plus fine film grain.
tx = np.sin(x * np.pi / 3 + rng.normal(0, 0.25, (1, W)))
ty = np.sin(y * np.pi / 3 + rng.normal(0, 0.25, (H, 1)))
weave = np.where((np.floor(x / 6) + np.floor(y / 6)) % 2 == 0, tx, ty)
grain = rng.normal(0, 1, (H, W))
light = 0.55 + 0.45 * glow   # texture a little stronger where it's lit
tex = (weave * 3.0 + grain * 1.8) * light
img += tex[..., None] * np.array([0.8, 0.9, 1.1])
img = np.clip(np.round(img), 0, 255).astype(np.uint8)
im = Image.fromarray(img, 'RGB')
im.save(out, 'JPEG', quality=93, subsampling=0, optimize=True, progressive=True)
print(out, im.size, os.path.getsize(out) // 1024, 'KB')
