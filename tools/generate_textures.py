"""Regenerate the 16x16 block textures in textures/blocks/.

Run from the repo root:  python3 tools/generate_textures.py
Requires Pillow. Textures are original procedural pixel art (seeded, so
re-running produces identical files). Edit freely or replace with your own
16x16 PNGs -- the game picks up whatever is in textures/blocks/.
"""

import random
from pathlib import Path

from PIL import Image

SIZE = 16
OUT = Path(__file__).resolve().parent.parent / "textures" / "blocks"


def noise_texture(seed, palette, weights):
    rng = random.Random(seed)
    img = Image.new("RGBA", (SIZE, SIZE))
    for y in range(SIZE):
        for x in range(SIZE):
            img.putpixel((x, y), rng.choices(palette, weights)[0])
    return img


def dirt(seed=7):
    palette = [
        (134, 96, 67, 255),
        (121, 85, 58, 255),
        (150, 108, 74, 255),
        (110, 78, 53, 255),
        (140, 100, 69, 255),
    ]
    return noise_texture(seed, palette, [30, 25, 18, 12, 15])


def grass_top(seed=21):
    palette = [
        (106, 170, 64, 255),
        (94, 157, 57, 255),
        (118, 183, 72, 255),
        (85, 143, 51, 255),
        (127, 191, 78, 255),
    ]
    return noise_texture(seed, palette, [30, 25, 18, 12, 15])


def grass_side(seed=33):
    img = dirt(seed)
    top = grass_top(seed + 1)
    rng = random.Random(seed)
    for x in range(SIZE):
        depth = rng.randint(2, 4)
        for y in range(depth):
            img.putpixel((x, y), top.getpixel((x, y)))
        if rng.random() < 0.5:
            img.putpixel((x, depth), top.getpixel((x, depth)))
    return img


def stone(seed=54):
    palette = [
        (127, 127, 127, 255),
        (117, 117, 117, 255),
        (138, 138, 138, 255),
        (108, 108, 108, 255),
    ]
    img = noise_texture(seed, palette, [35, 25, 22, 18])
    rng = random.Random(seed + 1)
    for _ in range(5):
        x, y = rng.randrange(SIZE), rng.randrange(SIZE)
        for dx, dy in ((0, 0), (1, 0), (0, 1), (1, 1)):
            img.putpixel(((x + dx) % SIZE, (y + dy) % SIZE), (100, 100, 100, 255))
    return img


def bedrock(seed=88):
    palette = [
        (51, 51, 51, 255),
        (85, 85, 85, 255),
        (34, 34, 34, 255),
        (110, 110, 110, 255),
        (20, 20, 20, 255),
    ]
    return noise_texture(seed, palette, [28, 24, 20, 14, 14])


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    textures = {
        "grass_top": grass_top(),
        "grass_side": grass_side(),
        "dirt": dirt(),
        "stone": stone(),
        "bedrock": bedrock(),
    }
    for name, img in textures.items():
        path = OUT / f"{name}.png"
        img.save(path)
        print(f"wrote {path}")


if __name__ == "__main__":
    main()
