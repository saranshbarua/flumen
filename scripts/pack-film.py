#!/usr/bin/env python3
"""Pack the site's film into streamable files of still frames.

The scroll scene draws frames by number, so it never waits on a video decoder.
Frames are stored coarse to fine: the first few hundred kilobytes already cover
the whole film, and the rest fills the gaps.

    python3 scripts/pack-film.py path/to/film-master.mp4 docs/assets

Use the 4K master, not the compressed film the site plays with sound.
Needs ffmpeg with libaom and libwebp.
"""
import json
import os
import pathlib
import struct
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

START, LENGTH, FPS = 1.2, 26.4, 15
# Tagged as sRGB, so every browser draws the paper in the page's own colour.
COLOR = ("scale=out_color_matrix=smpte170m:out_range=tv,format=yuv420p,setparams=range=tv:"
         "color_primaries=bt709:color_trc=iec61966-2-1:colorspace=smpte170m")
AVIF = ["-c:v", "libaom-av1", "-still-picture", "1", "-b:v", "0", "-cpu-used", "5", "-threads", "1", "-crf"]
WEBP = ["-c:v", "libwebp", "-compression_level", "5", "-quality"]
PACKS = {
    "film-2560.bin": (2560, "avif", AVIF + ["28"]),  # Large and high-density screens
    "film-1440.bin": (1440, "avif", AVIF + ["28"]),  # Phones and standard screens
    "film-900.bin": (900, "webp", WEBP + ["58"]),    # Browsers without AVIF
}


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *map(str, args)], check=True)


def resting_frames(source):
    """Frames where the picture holds still. Between them, two objects are half faded together."""
    log = subprocess.run([
        "ffmpeg", "-v", "error", "-ss", str(START), "-t", str(LENGTH), "-i", source, "-vf",
        f"fps={FPS},scale=480:-2,signalstats,metadata=print:key=lavfi.signalstats.YDIF:file=-",
        "-f", "null", "-"], check=True, capture_output=True, text=True).stdout
    change = [float(line.split("=")[1]) for line in log.splitlines() if "YDIF=" in line]
    change[0] = change[1]
    calm = [min(pair) for pair in zip(change, change[1:] + change[-1:])]
    return [i for i, now in enumerate(calm)
            if now <= min(calm[max(0, i - 1):i + 2]) and now < .8 * max(calm[max(0, i - 2):i + 3]) or now < .1]


source, target = sys.argv[1], pathlib.Path(sys.argv[2])
rest = resting_frames(source)
with tempfile.TemporaryDirectory() as folder:
    folder = pathlib.Path(folder)
    ffmpeg("-ss", START, "-t", LENGTH, "-i", source, "-vf", f"fps={FPS},scale=2560:-2:flags=lanczos",
           "-compression_level", "1", folder / "%04d.png")
    stills = sorted(folder.glob("*.png"))
    last = len(stills) - 1
    order = [0, last]
    for stride in (16, 8, 4, 2, 1):
        order += [i for i in range(0, last, stride) if i not in set(order)]
    for name, (width, kind, options) in PACKS.items():
        def encode(still):
            out = still.with_suffix("." + kind)
            ffmpeg("-i", still, "-vf", f"scale={width}:-2:flags=lanczos,{COLOR}", *options, out)
            return out.read_bytes()
        with ThreadPoolExecutor(os.cpu_count()) as pool:
            frames = list(pool.map(encode, stills))
        head = json.dumps({"type": f"image/{kind}", "count": len(frames), "rest": rest, "order": order,
                           "sizes": [len(frames[i]) for i in order]}, separators=(",", ":")).encode()
        with open(target / name, "wb") as out:
            out.write(struct.pack("<I", len(head)) + head)
            for i in order:
                out.write(frames[i])
        print(name, len(frames), "frames", round((target / name).stat().st_size / 1e6, 1), "MB", flush=True)
