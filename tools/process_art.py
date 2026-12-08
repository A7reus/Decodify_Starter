#!/usr/bin/env python3
"""
Art pipeline: turns the large ChatGPT-generated sheets in ../art-raw/ into
small, crisp, game-ready sprite strips in public/assets/.

    python3 tools/process_art.py [--raw ../art-raw] [--preview out_dir]

For every sheet in SHEETS:
  1. find each drawn sprite (connected alpha components, slightly dilated so
     detached bits such as a grappling hook stay with their owner);
  2. assign components to the sheet's grid cell by centroid;
  3. scale every frame of a sheet by the SAME factor (so the character keeps
     its size across poses), anchor it bottom-centre in a fixed-size frame;
  4. area-downscale, harden the alpha, add a 1px dark outline;
  5. write a horizontal strip PNG (frame i at x = i * frameWidth).

Tiles are handled separately: each tile is fitted into a 32x32 square.
"""
from __future__ import annotations

import argparse
import json
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

OUTLINE = (26, 16, 32, 255)  # #1a1020, the house outline colour
ROOT = Path(__file__).resolve().parent.parent


@dataclass
class Sheet:
    src: str
    out: str
    cols: int
    rows: int
    frame: tuple[int, int]
    # Height in game pixels of the sprite in `ref_cell` (sets the scale).
    ref_height: int
    ref_cell: int = 0
    # Mirror horizontally (art drawn facing left -> game convention faces right).
    flip: bool = False
    outline: bool = True
    # Cells to drop (empty cells in the art).
    skip: list[int] = field(default_factory=list)
    # Icon sheets: scale every cell on its own to fill the frame (sizes differ
    # on purpose, e.g. a bolt vs. a fireball) instead of one shared scale.
    fit_each: bool = False
    # Where the sprite sits in its frame: 'bottom' (characters) or 'center' (icons).
    anchor: str = 'bottom'


SHEETS: list[Sheet] = [
    Sheet('hero_nerd.png', 'hero.png', 4, 4, (64, 64), ref_height=46),
    Sheet('pookie.png', 'pookie.png', 3, 3, (64, 64), ref_height=44),
    Sheet('npc_old_gus.png', 'npc-gus.png', 2, 2, (64, 64), ref_height=42),
    Sheet('npc_mog_shopkeeper.png', 'npc-mog.png', 2, 2, (64, 64), ref_height=40),
    Sheet('citizens.png', 'citizens.png', 3, 3, (64, 64), ref_height=44),
    Sheet('boss_bilgefang.png', 'boss-bilgefang.png', 3, 3, (160, 160), ref_height=112),
    Sheet('boss_chad.png', 'boss-chad.png', 3, 3, (160, 160), ref_height=120),
    Sheet('boss_chad_phase2.png', 'boss-chad2.png', 3, 3, (192, 192), ref_height=130),
    Sheet('boss_skarra.png', 'boss-skarra.png', 3, 3, (160, 160), ref_height=100),
    # Enemies: 2x2 = walk A, walk B, attack, defeated.
    Sheet('enemy_imp_jailer.png', 'enemy-imp.png', 2, 2, (64, 64), ref_height=38),
    Sheet('enemy_dungeon_bat.png', 'enemy-bat.png', 2, 2, (64, 64), ref_height=26),
    Sheet('enemy_deckhand.png', 'enemy-deckhand.png', 2, 2, (64, 64), ref_height=46),
    Sheet('enemy_gullwing.png', 'enemy-gull.png', 2, 2, (64, 64), ref_height=30),
    Sheet('enemy_thornling.png', 'enemy-thornling.png', 2, 2, (64, 64), ref_height=40),
    Sheet('enemy_spore_shooter.png', 'enemy-spore.png', 2, 2, (64, 64), ref_height=42),
    Sheet('enemy_hellguard.png', 'enemy-hellguard.png', 2, 2, (64, 64), ref_height=46),
    Sheet('enemy_ember_imp.png', 'enemy-emberimp.png', 2, 2, (64, 64), ref_height=36),
    Sheet('enemy_rock_golem.png', 'enemy-golem.png', 2, 2, (64, 64), ref_height=50),
    Sheet('enemy_frost_wisp.png', 'enemy-wisp.png', 2, 2, (64, 64), ref_height=34),
    # Icons and objects (4x4 unless noted; see asset-prompts.md for the order).
    Sheet('items.png', 'items.png', 4, 4, (32, 32), ref_height=28, fit_each=True, anchor='center'),
    Sheet('projectiles_fx.png', 'fx.png', 4, 4, (32, 32), ref_height=28, fit_each=True, anchor='center'),
    Sheet('ui_hud.png', 'ui.png', 4, 4, (32, 32), ref_height=28, fit_each=True, anchor='center'),
    Sheet('artifacts.png', 'artifacts.png', 3, 3, (40, 40), ref_height=36, fit_each=True, anchor='center'),
    Sheet('objects.png', 'objects.png', 4, 4, (48, 64), ref_height=60, ref_cell=1),
    Sheet('exit_doors.png', 'doors.png', 5, 1, (48, 96), ref_height=92),
]

# Full-screen illustrations (title, map, story panels): JPEG keeps them small.
ILLUSTRATIONS = {
    'title_background.png': 'title-bg.jpg',
    'world_map.png': 'world-map.jpg',
    'shop_background.png': 'shop-bg.jpg',
    'game_over.png': 'game-over.jpg',
    'cutscene_1_invitation.png': 'story-1.jpg',
    'cutscene_2_ambush.png': 'story-2.jpg',
    'cutscene_3_escape.png': 'story-3.jpg',
    'ending_pacifist.png': 'ending-pacifist.jpg',
    'ending_militarist.png': 'ending-militarist.jpg',
}
LOGO = ('title_logo.png', 'logo.png', 560)

# Backgrounds: far layers are opaque paintings, near layers are transparent
# silhouettes along the bottom. Both are scaled to the 960x540 view.
BG_SIZE = (960, 540)
BACKGROUNDS = {
    'bg_dungeon_far.png': 'bg-dungeon.png',
    'bg_forest_far.png': 'bg-forest.png',
    'bg_port_far.png': 'bg-port.png',
    'bg_mountain_far.png': 'bg-mountain.png',
    'bg_capitol_far.png': 'bg-capitol.png',
    'bg_1_near.png': 'bg-dungeon-near.png',
    'bg_2_near.png': 'bg-forest-near.png',
    'bg_3_near.png': 'bg-port-near.png',
    'bg_4_near.png': 'bg-mountain-near.png',
    'bg_5_near.png': 'bg-capitol-near.png',
}

# 4x4 tileset grid -> 16 tiles of 32x32. Row 4 holds non-full-tile pieces whose
# placement inside the 32x32 cell is given here ('top' | 'bottom' | 'fill').
TILESETS = {
    'tiles_dungeon.png': 'tiles-dungeon.png',
    'tiles_forest.png': 'tiles-forest.png',
    'tiles_port.png': 'tiles-port.png',
    'tiles_mountain.png': 'tiles-mountain.png',
    'tiles_capitol.png': 'tiles-capitol.png',
}
TILE_FIT = ['fill'] * 12 + ['top', 'bottom', 'bottom', 'fill']

PORTRAITS = ('portraits.png', 'portraits.png', 4, 2, 96)


# --------------------------------------------------------------- helpers

def load_rgba(path: Path) -> np.ndarray:
    return np.array(Image.open(path).convert('RGBA'))


def components(alpha: np.ndarray, dilate: int) -> tuple[np.ndarray, int]:
    mask = alpha > 40
    if dilate:
        mask = ndimage.binary_dilation(mask, iterations=dilate)
    return ndimage.label(mask)


def cell_boxes(img: np.ndarray, cols: int, rows: int, dilate: int = 6) -> dict[int, tuple[int, int, int, int]]:
    """Union bounding box (x0, y0, x1, y1) of the components centred in each cell."""
    h, w = img.shape[:2]
    labels, count = components(img[..., 3], dilate)
    boxes: dict[int, list[int]] = {}
    min_area = (w * h) * 0.0004
    for index, sl in enumerate(ndimage.find_objects(labels), start=1):
        if sl is None:
            continue
        ys, xs = sl
        region = labels[sl] == index
        if region.sum() < min_area:
            continue  # speckle
        cy = (ys.start + ys.stop) / 2
        cx = (xs.start + xs.stop) / 2
        cell = int(cy // (h / rows)) * cols + int(cx // (w / cols))
        box = boxes.setdefault(cell, [xs.start, ys.start, xs.stop, ys.stop])
        box[0] = min(box[0], xs.start)
        box[1] = min(box[1], ys.start)
        box[2] = max(box[2], xs.stop)
        box[3] = max(box[3], ys.stop)
    return {k: tuple(v) for k, v in boxes.items()}  # type: ignore[misc]


def grid_trim_boxes(img: np.ndarray, cols: int, rows: int) -> dict[int, tuple[int, int, int, int]]:
    """Per grid cell, the bounding box of its opaque pixels (for sheets whose
    pieces touch each other, so components would merge)."""
    h, w = img.shape[:2]
    cw, ch = w / cols, h / rows
    boxes = {}
    for cell in range(cols * rows):
        cx0, cy0 = int((cell % cols) * cw), int((cell // cols) * ch)
        cx1, cy1 = int(cx0 + cw), int(cy0 + ch)
        mask = img[cy0:cy1, cx0:cx1, 3] > 128
        ys, xs = np.nonzero(mask)
        if len(xs) < (cw * ch) * 0.002:
            continue
        boxes[cell] = (cx0 + xs.min(), cy0 + ys.min(), cx0 + xs.max() + 1, cy0 + ys.max() + 1)
    return boxes


def downscale(rgba: np.ndarray, size: tuple[int, int]) -> np.ndarray:
    """Area-average with premultiplied alpha, then harden the alpha."""
    arr = rgba.astype(np.float32) / 255.0
    premul = arr.copy()
    premul[..., :3] *= premul[..., 3:4]
    channels = [
        np.array(Image.fromarray(premul[..., c]).resize(size, Image.Resampling.BOX))
        for c in range(4)
    ]
    out = np.stack(channels, axis=-1)
    a = out[..., 3:4]
    rgb = np.where(a > 1e-4, out[..., :3] / np.maximum(a, 1e-4), 0)
    hard = (out[..., 3] > 0.5).astype(np.float32)
    result = np.concatenate([np.clip(rgb, 0, 1), hard[..., None]], axis=-1)
    return (result * 255).round().astype(np.uint8)


def add_outline(rgba: np.ndarray) -> np.ndarray:
    solid = rgba[..., 3] > 0
    ring = ndimage.binary_dilation(solid, structure=np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]])) & ~solid
    out = rgba.copy()
    out[ring] = OUTLINE
    return out


def quantize(rgba: np.ndarray, colors: int = 48) -> np.ndarray:
    img = Image.fromarray(rgba)
    alpha = img.getchannel('A')
    q = img.convert('RGB').quantize(colors=colors, method=Image.Quantize.MEDIANCUT).convert('RGB')
    q.putalpha(alpha)
    return np.array(q)


# --------------------------------------------------------------- sheets

def process_sheet(sheet: Sheet, raw: Path, out_dir: Path) -> dict | None:
    src = raw / sheet.src
    if not src.exists():
        return None
    img = load_rgba(src)
    boxes = cell_boxes(img, sheet.cols, sheet.rows)
    ref = boxes.get(sheet.ref_cell)
    if ref is None:
        raise SystemExit(f'{sheet.src}: reference cell {sheet.ref_cell} is empty')
    scale = sheet.ref_height / (ref[3] - ref[1])

    fw, fh = sheet.frame
    h, w = img.shape[:2]
    cell_w = w / sheet.cols
    total = sheet.cols * sheet.rows
    strip = np.zeros((fh, fw * total, 4), dtype=np.uint8)
    report = []
    for cell in range(total):
        box = boxes.get(cell)
        if box is None or cell in sheet.skip:
            report.append(None)
            continue
        x0, y0, x1, y1 = box
        crop = img[y0:y1, x0:x1]
        cell_scale = scale
        if sheet.fit_each:
            cell_scale = min((fw - 2) / (x1 - x0), (fh - 2) / (y1 - y0))
        tw = max(1, round((x1 - x0) * cell_scale))
        th = max(1, round((y1 - y0) * cell_scale))
        # Keep the sprite inside the frame (leave 1px for the outline).
        fit = min(1.0, (fw - 2) / tw, (fh - 2) / th)
        tw, th = max(1, int(tw * fit)), max(1, int(th * fit))
        small = downscale(crop, (tw, th))
        small = quantize(small)
        if sheet.flip:
            small = small[:, ::-1]
        # Anchor: bottom of frame; horizontally keep the offset from the grid
        # cell's centre so wide poses (aiming, throwing) don't jitter.
        cell_cx = (cell % sheet.cols + 0.5) * cell_w
        offset = 0.0 if sheet.fit_each else ((x0 + x1) / 2 - cell_cx) * scale * fit
        if sheet.flip:
            offset = -offset
        px = int(round(fw / 2 + offset - tw / 2))
        px = max(1, min(fw - tw - 1, px))
        py = (fh - th) // 2 if sheet.anchor == 'center' else fh - th - 1
        frame = np.zeros((fh, fw, 4), dtype=np.uint8)
        frame[py:py + th, px:px + tw] = small
        if sheet.outline:
            frame = add_outline(frame)
        strip[:, cell * fw:(cell + 1) * fw] = frame
        report.append([tw, th])
    Image.fromarray(strip).save(out_dir / sheet.out, optimize=True)
    return {'frame': list(sheet.frame), 'frames': total, 'sizes': report, 'scale': round(scale, 4)}


def process_tileset(src_name: str, out_name: str, raw: Path, out_dir: Path) -> dict | None:
    src = raw / src_name
    if not src.exists():
        return None
    img = load_rgba(src)
    boxes = grid_trim_boxes(img, 4, 4)
    sheet = np.zeros((32, 32 * 16, 4), dtype=np.uint8)
    for cell in range(16):
        box = boxes.get(cell)
        if box is None:
            continue
        x0, y0, x1, y1 = box
        crop = img[y0:y1, x0:x1]
        mode = TILE_FIT[cell]
        if mode == 'fill':
            tile = downscale(crop, (32, 32))
        else:
            aspect = (y1 - y0) / (x1 - x0)
            th = max(2, min(32, round(32 * aspect)))
            part = downscale(crop, (32, th))
            tile = np.zeros((32, 32, 4), dtype=np.uint8)
            if mode == 'top':
                tile[0:th] = part
            else:
                tile[32 - th:32] = part
        sheet[:, cell * 32:(cell + 1) * 32] = quantize(tile, 32)
    Image.fromarray(sheet).save(out_dir / out_name, optimize=True)
    return {'frame': [32, 32], 'frames': 16}


def process_portraits(raw: Path, out_dir: Path) -> dict | None:
    src_name, out_name, cols, rows, size = PORTRAITS
    src = raw / src_name
    if not src.exists():
        return None
    img = load_rgba(src)
    # Portraits sit on a dark square; treat near-black as background.
    rgb = img[..., :3].astype(int)
    img[..., 3] = np.where(rgb.sum(axis=-1) > 40, 255, 0).astype(np.uint8)
    boxes = cell_boxes(img, cols, rows, dilate=4)
    strip = np.zeros((size, size * cols * rows, 4), dtype=np.uint8)
    for cell in range(cols * rows):
        box = boxes.get(cell)
        if box is None:
            continue
        x0, y0, x1, y1 = box
        # Crop to the portrait's own box (a square crop would catch slivers
        # of the neighbouring portraits), then fit it to a square frame.
        crop = np.array(Image.fromarray(img).convert('RGB').crop((x0, y0, x1, y1)).convert('RGBA'))
        tile = quantize(downscale(crop, (size, size)), 64)
        strip[:, cell * size:(cell + 1) * size] = tile
    Image.fromarray(strip).save(out_dir / out_name, optimize=True)
    return {'frame': [size, size], 'frames': cols * rows}


BAYER4 = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16


def soften_top_edge(arr: np.ndarray, fade: int = 56) -> None:
    """Some near layers arrive as an opaque slab with a ruler-straight top
    edge, which reads as a band across the sky. Dither it in (ordered dither
    keeps the alpha binary, so it still looks like pixel art)."""
    alpha = arr[..., 3]
    rows = np.nonzero(alpha.any(axis=1))[0]
    if rows.size == 0:
        return
    top = int(rows[0])
    if (alpha[top] > 0).mean() < 0.9:
        return  # already a ragged silhouette
    h, w = alpha.shape
    for y in range(top, min(h, top + fade)):
        level = (y - top + 1) / fade
        mask = BAYER4[y % 4][np.arange(w) % 4] < level
        alpha[y] = np.where(mask, alpha[y], 0)


def process_background(src_name: str, out_name: str, raw: Path, out_dir: Path) -> dict | None:
    src = raw / src_name
    if not src.exists():
        return None
    img = Image.open(src).convert('RGBA').resize(BG_SIZE, Image.Resampling.BOX)
    arr = np.array(img)
    # Harden the alpha of near layers so edges stay crisp pixel art.
    arr[..., 3] = np.where(arr[..., 3] > 128, 255, 0).astype(np.uint8)
    soften_top_edge(arr)
    Image.fromarray(quantize(arr, 96)).save(out_dir / out_name, optimize=True)
    return {'frame': list(BG_SIZE), 'frames': 1}


def process_illustration(src_name: str, out_name: str, raw: Path, out_dir: Path) -> dict | None:
    src = raw / src_name
    if not src.exists():
        return None
    img = Image.open(src).convert('RGB')
    # Crop to 16:9 (some arrive 1672x941) before scaling to the view size.
    w, h = img.size
    target_h = round(w * 9 / 16)
    if target_h < h:
        top = (h - target_h) // 2
        img = img.crop((0, top, w, top + target_h))
    img.resize(BG_SIZE, Image.Resampling.BOX).save(out_dir / out_name, quality=88, optimize=True)
    return {'frame': list(BG_SIZE), 'frames': 1}


def process_logo(raw: Path, out_dir: Path) -> dict | None:
    src_name, out_name, width = LOGO
    src = raw / src_name
    if not src.exists():
        return None
    img = load_rgba(src)
    ys, xs = np.nonzero(img[..., 3] > 128)
    crop = img[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    height = round(crop.shape[0] * width / crop.shape[1])
    small = quantize(downscale(crop, (width, height)), 64)
    Image.fromarray(small).save(out_dir / out_name, optimize=True)
    return {'frame': [width, height], 'frames': 1}


def preview(out_dir: Path, names: list[str], dest: Path) -> None:
    """Contact sheet at 3x on a mid-grey background, for eyeballing results."""
    images = [Image.open(out_dir / n) for n in names]
    width = max(i.width for i in images) * 3
    height = sum(i.height * 3 + 8 for i in images)
    canvas = Image.new('RGBA', (width, height), (90, 90, 100, 255))
    y = 0
    for i in images:
        big = i.resize((i.width * 3, i.height * 3), Image.Resampling.NEAREST)
        canvas.alpha_composite(big, (0, y))
        y += big.height + 8
    canvas.save(dest)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--raw', default=str(ROOT.parent / 'art-raw'))
    parser.add_argument('--out', default=str(ROOT / 'public' / 'assets' / 'game'))
    parser.add_argument('--preview')
    args = parser.parse_args()
    raw, out_dir = Path(args.raw), Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    manifest: dict[str, dict] = {}
    for sheet in SHEETS:
        info = process_sheet(sheet, raw, out_dir)
        if info:
            manifest[sheet.out] = info
    for src_name, out_name in TILESETS.items():
        info = process_tileset(src_name, out_name, raw, out_dir)
        if info:
            manifest[out_name] = info
    for src_name, out_name in BACKGROUNDS.items():
        info = process_background(src_name, out_name, raw, out_dir)
        if info:
            manifest[out_name] = info
    for src_name, out_name in ILLUSTRATIONS.items():
        info = process_illustration(src_name, out_name, raw, out_dir)
        if info:
            manifest[out_name] = info
    info = process_logo(raw, out_dir)
    if info:
        manifest[LOGO[1]] = info
    info = process_portraits(raw, out_dir)
    if info:
        manifest[PORTRAITS[1]] = info

    (out_dir / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    for name, info in manifest.items():
        print(f"{name:24s} {info['frames']:2d} frames of {info['frame'][0]}x{info['frame'][1]}")
    if args.preview:
        dest = Path(args.preview)
        dest.mkdir(parents=True, exist_ok=True)
        for name in manifest:
            if name.endswith('.png'):
                preview(out_dir, [name], dest / f'preview-{name}')


if __name__ == '__main__':
    main()
