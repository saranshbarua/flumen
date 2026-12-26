#!/usr/bin/env python3
"""Pack the site's film into streamable files of still frames.

The scroll scene draws frames by number, so it never waits on a video decoder.
Frames are stored coarse to fine: first every picture the film can come to rest on,
then the movement between them, so an early reader sees whole pictures.

    python3 scripts/pack-film.py path/to/stills docs/assets

`stills` holds 0000.jpg, 0001.jpg… at 3840 px and a film.json. Draw them from the
film's own source without motion blur. Frames cut from the finished video are
smeared, which shows as soon as the reader stops scrolling.

film.json: time (seconds into the film, per frame), stops (frames to rest on),
marks (where each stretch of the film starts) and view (the share of the frame's
width that a phone can see, per frame).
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

# Tagged as sRGB, so every browser draws the paper in the page's own colour.
COLOR = ("scale=out_color_matrix=smpte170m:out_range=tv,format=yuv420p,setparams=range=tv:"
         "color_primaries=bt709:color_trc=iec61966-2-1:colorspace=smpte170m")
AVIF = ["-c:v", "libaom-av1", "-still-picture", "1", "-b:v", "0", "-cpu-used", "5", "-threads", "1", "-crf"]
WEBP = ["-c:v", "libwebp", "-compression_level", "5", "-quality"]
PACKS = {
    "film-stills-2560.bin": (2560, "avif", AVIF + ["31"], False),  # Large and high-density screens
    "film-stills-1440.bin": (1440, "avif", AVIF + ["30"], False),  # Standard screens
    "film-stills-tall.bin": (1080, "avif", AVIF + ["32"], True),   # Phones: only the part they show, so it stays sharp
    "film-stills-900.bin": (900, "webp", WEBP + ["58"], False),    # Browsers without AVIF
}

source, target = map(pathlib.Path, sys.argv[1:3])
film = json.loads((source / "film.json").read_text())
stills = sorted(source.glob("[0-9]*.jpg"))
count = len(stills)
assert count == len(film["time"]) == len(film["view"])
order = list(film["stops"])
for stride in (16, 8, 4, 2, 1):
    seen = set(order)
    order += [i for i in range(0, count, stride) if i not in seen]

with tempfile.TemporaryDirectory() as folder:
    for name, (width, kind, options, tall) in PACKS.items():
        def encode(i):
            out = pathlib.Path(folder, f"{i}.{kind}")
            crop = f"crop=2*floor(iw*{film['view'][i]}/2):ih," if tall else ""
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", stills[i], "-vf",
                            f"{crop}scale={width}:-2:flags=lanczos,{COLOR}", *options, out], check=True)
            return out.read_bytes()
        with ThreadPoolExecutor(os.cpu_count()) as pool:
            frames = list(pool.map(encode, range(count)))
        head = {"type": f"image/{kind}", "count": count, "stops": film["stops"], "time": film["time"],
                "order": order, "sizes": [len(frames[i]) for i in order]}
        if tall:
            head["view"] = film["view"]
        head = json.dumps(head, separators=(",", ":")).encode()
        with open(target / name, "wb") as out:
            out.write(struct.pack("<I", len(head)) + head)
            for i in order:
                out.write(frames[i])
        print(name, count, "frames", round((target / name).stat().st_size / 1e6, 1), "MB", flush=True)
