#!/usr/bin/env python3
"""Rasterize a recorded canvas draw list (tools/record-shots.mjs) with PIL.

This executes the game's own rendering decisions headlessly for draft
screenshots and visual checks when no browser is available. Submitted
screenshots are captured in a real browser instead (see SHOTS.md).
Usage: rasterize.py <ops.json> <out.jpg>
"""
import json
import math
import re
import sys

from PIL import Image, ImageDraw, ImageFont

FONT_DIR = "/usr/share/fonts/truetype/dejavu"
_font_cache = {}


def get_font(size, bold, serif):
    size = max(8, int(round(size)))
    key = (size, bold, serif)
    if key not in _font_cache:
        if serif:
            name = "DejaVuSerif-Bold.ttf" if bold else "DejaVuSerif.ttf"
        else:
            name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
        _font_cache[key] = ImageFont.truetype(f"{FONT_DIR}/{name}", size)
    return _font_cache[key]


def parse_color(value, alpha=1.0):
    if isinstance(value, str) and value.startswith("#"):
        h = value[1:]
        if len(h) == 3:
            h = "".join(c * 2 for c in h)
        r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
        a = 255
    else:
        nums = re.findall(r"[\d.]+", str(value))
        r, g, b = (int(float(nums[i])) for i in range(3))
        a = int(float(nums[3]) * 255) if len(nums) > 3 else 255
    return (r, g, b, max(0, min(255, int(a * alpha))))


def composite(base, draw_fn, bbox):
    """Draw with alpha onto a cropped overlay, then composite it back."""
    x0 = max(0, int(math.floor(bbox[0])) - 2)
    y0 = max(0, int(math.floor(bbox[1])) - 2)
    x1 = min(base.width, int(math.ceil(bbox[2])) + 3)
    y1 = min(base.height, int(math.ceil(bbox[3])) + 3)
    if x1 <= x0 or y1 <= y0:
        return
    overlay = Image.new("RGBA", (x1 - x0, y1 - y0), (0, 0, 0, 0))
    draw_fn(ImageDraw.Draw(overlay), -x0, -y0)
    base.alpha_composite(overlay, (x0, y0))


def bbox_of(paths, pad=0):
    xs = [p[0] for path in paths for p in path["pts"]]
    ys = [p[1] for path in paths for p in path["pts"]]
    if not xs:
        return (0, 0, 0, 0)
    return (min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad)


def dashed_segments(pts, closed, dash, offset):
    """Yield (a, b) sub-segments honouring a canvas dash pattern."""
    points = list(pts) + ([pts[0]] if closed and len(pts) > 1 else [])
    if not dash:
        for i in range(len(points) - 1):
            yield points[i], points[i + 1]
        return
    pattern = dash if len(dash) % 2 == 0 else dash * 2
    total = sum(pattern)
    pos = (-offset) % total
    idx = 0
    while pos >= pattern[idx]:
        pos -= pattern[idx]
        idx = (idx + 1) % len(pattern)
    remaining = pattern[idx] - pos
    drawing = idx % 2 == 0
    for i in range(len(points) - 1):
        a, b = points[i], points[i + 1]
        seg_len = math.hypot(b[0] - a[0], b[1] - a[1])
        done = 0.0
        while done < seg_len:
            step = min(remaining, seg_len - done)
            if drawing and step > 0:
                t0, t1 = done / seg_len, (done + step) / seg_len
                yield (
                    (a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0),
                    (a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1),
                )
            done += step
            remaining -= step
            if remaining <= 1e-9:
                idx = (idx + 1) % len(pattern)
                remaining = pattern[idx]
                drawing = idx % 2 == 0


def draw_op(base, op):
    color = parse_color(op.get("color", "#000"), op.get("alpha", 1.0))
    if op["op"] == "fill":
        paths = [p for p in op["paths"] if len(p["pts"]) >= 3]
        if not paths:
            return
        if color[3] >= 254:
            draw = ImageDraw.Draw(base)
            for p in paths:
                draw.polygon([tuple(pt) for pt in p["pts"]], fill=color)
        else:
            def fn(draw, dx, dy):
                for p in paths:
                    draw.polygon([(pt[0] + dx, pt[1] + dy) for pt in p["pts"]], fill=color)
            composite(base, fn, bbox_of(paths))
    elif op["op"] == "stroke":
        width = max(1, int(round(op.get("width", 1))))
        dash = op.get("dash") or []
        segments = []
        for p in op["paths"]:
            if len(p["pts"]) >= 2:
                segments.extend(dashed_segments(p["pts"], p.get("closed"), dash, op.get("dashOffset", 0)))
        if not segments:
            return

        def fn(draw, dx, dy):
            for a, b in segments:
                draw.line([(a[0] + dx, a[1] + dy), (b[0] + dx, b[1] + dy)], fill=color, width=width)
                if op.get("lineCap") == "round":
                    r = width / 2
                    for pt in (a, b):
                        draw.ellipse([pt[0] + dx - r, pt[1] + dy - r, pt[0] + dx + r, pt[1] + dy + r], fill=color)

        if color[3] >= 254:
            fn(ImageDraw.Draw(base), 0, 0)
        else:
            paths = [{"pts": [pt for seg in segments for pt in seg]}]
            composite(base, fn, bbox_of(paths, width))
    elif op["op"] == "text":
        font = get_font(op["size"], op.get("bold"), op.get("serif"))
        draw = ImageDraw.Draw(base)
        bbox = draw.textbbox((0, 0), op["text"], font=font)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        x, y = op["x"], op["y"]
        if op.get("align") == "center":
            x -= tw / 2
        elif op.get("align") == "right":
            x -= tw
        if op.get("baseline") == "middle":
            y -= th / 2
        elif op.get("baseline") == "top":
            pass
        else:
            y -= th
        x -= bbox[0]
        y -= bbox[1]
        if color[3] >= 254:
            draw.text((x, y), op["text"], font=font, fill=color)
        else:
            def fn(d, dx, dy):
                d.text((x + dx, y + dy), op["text"], font=font, fill=color)
            composite(base, fn, (x, y, x + tw, y + th))


def main():
    with open(sys.argv[1]) as f:
        data = json.load(f)
    img = Image.new("RGBA", (data["width"], data["height"]), (23, 85, 126, 255))
    for op in data["ops"]:
        draw_op(img, op)
    out = sys.argv[2]
    rgb = img.convert("RGB")
    for quality in (90, 84, 78, 70, 60):
        rgb.save(out, "JPEG", quality=quality)
        import os
        if os.path.getsize(out) <= 256 * 1024:
            break
    print(f"{out}: {img.width}x{img.height}")


if __name__ == "__main__":
    main()
