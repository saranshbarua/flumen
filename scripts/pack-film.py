#!/usr/bin/env python3
"""Pack the site's film into one streamable file of WebP frames.

The scroll scene draws frames by number, so it never waits on a video decoder.
Frames are stored coarse to fine: the first few hundred kilobytes already cover
the whole film, and the rest fills the gaps.

    python3 scripts/pack-film.py docs/assets/flumen-circles-v3.mp4 docs/assets

Needs ffmpeg with libwebp.
"""
import json
import pathlib
import struct
import subprocess
import sys
import tempfile

START, LENGTH, FPS = 1.2, 26.4, 15
SIZES = {"film-frames.bin": (1440, 58), "film-frames-small.bin": (900, 55)}

source, target = sys.argv[1], pathlib.Path(sys.argv[2])
for name, (width, quality) in SIZES.items():
    with tempfile.TemporaryDirectory() as folder:
        subprocess.run([
            "ffmpeg", "-v", "error", "-ss", str(START), "-t", str(LENGTH), "-i", source,
            "-vf", f"fps={FPS},scale={width}:-2:flags=lanczos", "-c:v", "libwebp",
            "-quality", str(quality), "-compression_level", "5", f"{folder}/%04d.webp",
        ], check=True)
        frames = [path.read_bytes() for path in sorted(pathlib.Path(folder).glob("*.webp"))]
    last = len(frames) - 1
    order = [0, last]
    for stride in (16, 8, 4, 2, 1):
        order += [i for i in range(0, last, stride) if i not in set(order)]
    head = json.dumps({"count": len(frames), "order": order, "sizes": [len(frames[i]) for i in order]},
                      separators=(",", ":")).encode()
    with open(target / name, "wb") as out:
        out.write(struct.pack("<I", len(head)) + head)
        for i in order:
            out.write(frames[i])
    print(name, len(frames), "frames", round((target / name).stat().st_size / 1e6, 1), "MB")
