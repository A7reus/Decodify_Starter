#!/usr/bin/env python3
"""Turn the raw music and sound effects into game-ready files.

    python3 -I tools/process_audio.py [--raw ../audio-raw]

Reads `<raw>/ost/*.mp3` and `<raw>/soundeffect/*.mp3` and writes
`public/assets/audio/{music,sfx}/*.mp3`:

- trims silence at both ends (music loops without a gap, effects start at once);
- evens out loudness (EBU R128 `loudnorm`) so nothing is jarringly loud;
- caps long effects (the screams) with a short fade;
- re-encodes smaller: music 112 kbps stereo, effects 96 kbps mono.

Needs ffmpeg on PATH. Only the standard library.
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'assets' / 'audio'

# Raw OST file -> game track name.
MUSIC = {
    'dungeon.mp3': 'dungeon',
    'elior_forest.mp3': 'forest',
    'port_city.mp3': 'port',
    'port_city_boss.mp3': 'boss',
    'mount_zaltana.mp3': 'mountain',
    'capitol.mp3': 'capitol',
    'capitol_boss.mp3': 'final-boss',
}

# Raw effect -> (game name, loudness target LUFS, max seconds or None).
SFX = {
    'checkpoint.mp3': ('checkpoint', -16, None),
    'coin_get.mp3': ('coin', -18, 0.8),
    'coin_give.mp3': ('spend', -16, None),
    'crossbow.mp3': ('shoot', -17, None),
    'grappling_hook1.mp3': ('hook', -16, None),
    'grapplink_hook2.mp3': ('unhook', -16, None),
    'hero_hurt.mp3': ('hurt', -15, None),
    'hero_jump.mp3': ('jump', -20, None),
    'hero_jump_landing.mp3': ('land', -20, None),
    'male_scream.mp3': ('death', -16, 2.2),
    'monster_deatch.mp3': ('kill', -16, None),
    'potion_drinking1.mp3': ('drink-1', -16, None),
    'potion_drinking2.mp3': ('drink-2', -16, None),
    'relic_get.mp3': ('relic', -15, None),
    'shop_background_noise.mp3': ('shop-ambience', -30, None),
    'woman_scream.mp3': ('scream', -16, 2.0),
}

# Strip leading and trailing silence: trim the start, reverse, trim again, reverse back.
TRIM = (
    'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.02,'
    'areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,areverse'
)


def ffmpeg(src: Path, dst: Path, filters: str, codec: list[str]) -> None:
    cmd = ['ffmpeg', '-v', 'error', '-y', '-i', str(src), '-af', filters, *codec, str(dst)]
    subprocess.run(cmd, check=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--raw', type=Path, default=ROOT.parent / 'audio-raw')
    args = parser.parse_args()
    if shutil.which('ffmpeg') is None:
        print('ffmpeg not found on PATH', file=sys.stderr)
        return 1

    (OUT / 'music').mkdir(parents=True, exist_ok=True)
    (OUT / 'sfx').mkdir(parents=True, exist_ok=True)
    missing: list[str] = []

    for src_name, name in MUSIC.items():
        src = args.raw / 'ost' / src_name
        if not src.exists():
            missing.append(f'ost/{src_name}')
            continue
        dst = OUT / 'music' / f'{name}.mp3'
        ffmpeg(src, dst, f'{TRIM},loudnorm=I=-18:TP=-1.5:LRA=11', ['-ar', '44100', '-ac', '2', '-b:a', '112k'])
        print(f'music  {name:<14} {dst.stat().st_size // 1024:>6} KB')

    for src_name, (name, lufs, max_s) in SFX.items():
        src = args.raw / 'soundeffect' / src_name
        if not src.exists():
            missing.append(f'soundeffect/{src_name}')
            continue
        dst = OUT / 'sfx' / f'{name}.mp3'
        filters = TRIM
        if max_s:
            filters += f',atrim=0:{max_s},afade=t=out:st={max(0.0, max_s - 0.4):.2f}:d=0.4'
        filters += f',loudnorm=I={lufs}:TP=-1.5:LRA=11'
        ffmpeg(src, dst, filters, ['-ar', '44100', '-ac', '1', '-b:a', '96k'])
        print(f'sfx    {name:<14} {dst.stat().st_size // 1024:>6} KB')

    if missing:
        print('missing (skipped): ' + ', '.join(missing), file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main())
