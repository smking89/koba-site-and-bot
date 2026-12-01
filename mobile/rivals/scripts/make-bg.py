import numpy as np, sys, os
from PIL import Image
out = sys.argv[1]
W, H = 1440, 3120  # covers the largest phones at 3x
rng = np.random.default_rng(7)
y, x = np.mgrid[0:H, 0:W].astype(np.float64)
# Same glow as the website: ellipse 80% x 62% centred at 50%/45%.
cx, cy = W * 0.5, H * 0.45
rx, ry = W * 0.80, H * 0.42
d = np.sqrt(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2)
stops = [(0.00, (0x22, 0x40, 0x7c)), (0.18, (0x18, 0x36, 0x70)), (0.42, (0x10, 0x25, 0x52)),
         (0.64, (0x0a, 0x1a, 0x3e)), (0.92, (0x05, 0x0d, 0x22)), (9.0, (0x05, 0x0d, 0x22))]
pos = np.array([s[0] for s in stops]); cols = np.array([s[1] for s in stops], dtype=np.float64)
# Linear ramp between the stops (as CSS draws it), then the ramp itself is blurred so no ring or plateau shows.
N = 8192; lut_d = np.linspace(0, 3, N)
lut = np.stack([np.interp(lut_d, pos, cols[:, c]) for c in range(3)], 1)
k = np.exp(-0.5 * (np.arange(-600, 601) / 200.0) ** 2); k /= k.sum()
pad = np.concatenate([np.repeat(lut[:1], 600, 0), lut, np.repeat(lut[-1:], 600, 0)])
lut = np.stack([np.convolve(pad[:, c], k, mode='valid') for c in range(3)], 1)
img = lut[np.clip((d / 3 * (N - 1)).astype(int), 0, N - 1)]
# Fine woven grain: soft per-pixel noise plus a faint diagonal weave, both tiny, which also hides gradient banding.
noise = rng.normal(0, 1.0, (H, W))
weave = 0.35 * (np.sin((x + y) * np.pi / 2.0) * np.sin((x - y) * np.pi / 2.0))
grain = (noise * 1.4 + weave) * (0.6 + 0.4 * np.clip(1.2 - d, 0, 1))
img += grain[..., None]
img = np.clip(np.round(img), 0, 255).astype(np.uint8)
im = Image.fromarray(img, 'RGB')
im.save(out, 'JPEG', quality=94, subsampling=0, optimize=True, progressive=True)
print(out, im.size, os.path.getsize(out) // 1024, 'KB')
