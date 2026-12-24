"""Turn a folder of PNG frames into an animated WebP (for the README).

    python3 webp.py FRAMES_DIR OUT.webp FPS

Needs Pillow (pip install pillow). WebP keeps full color, so the gradients
don't band the way a GIF's 256 colors do, and it's a fraction of the size.
"""
import glob
import sys

from PIL import Image

frames_dir, out, fps = sys.argv[1], sys.argv[2], int(sys.argv[3])
frames = [Image.open(f).convert('RGB') for f in sorted(glob.glob(f'{frames_dir}/*.png'))]
frames[0].save(out, save_all=True, append_images=frames[1:], duration=round(1000 / fps), loop=0, quality=70, method=6)
print(f'{len(frames)} frames -> {out}')
