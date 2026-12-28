# barecraft

**4 blocks. 1 button. nothing else.**

A minimalist Minecraft-like voxel game that runs in the browser. The entire
game is stripped to the bone:

- **Blocks:** grass, dirt, stone, bedrock. That's the full registry.
- **Menu:** one button — *Singleplayer*. No settings, no multiplayer, no skins.
- **Items:** none. **Crafting:** none. **Mobs:** none. **Hunger:** none.

Just you, an infinite procedurally generated world, and four blocks to
break and place.

## Play

**Easy way:** open [`dist/barecraft.html`](dist/barecraft.html) — the whole
game (engine, textures, everything) in one file. Double-click it. Done.

**From source:** serve the folder with any static file server:

```sh
python3 -m http.server 8000
# → http://localhost:8000
```

> Opening the source `index.html` via `file://` won't work — browsers block
> texture loading from the file system. Use a server, or the single-file
> build above. Rebuild it after changing anything with:
>
> ```sh
> python3 tools/build_singlefile.py   # → dist/barecraft.html
> ```

Works great on **GitHub Pages**: push the repo, enable Pages on the root of
your default branch, done. No build step, no dependencies to install —
three.js is vendored in `js/`.

### Controls

| Input | Action |
|---|---|
| `W A S D` | move |
| `Space` | jump |
| Mouse | look |
| Left click | break block |
| Right click | place block |
| `1–4` / scroll | select block |
| `Esc` | pause |

Bedrock is unbreakable. Sorry.

## The blocks folder

Every block texture is a plain 16×16 PNG in
[`textures/blocks/`](textures/blocks/):

```
textures/blocks/
├── grass_top.png
├── grass_side.png
├── dirt.png
├── stone.png
└── bedrock.png
```

Replace any of them with your own 16×16 PNG and the game picks it up — no
code changes needed. The originals are procedurally generated pixel art;
regenerate them with:

```sh
python3 tools/generate_textures.py   # requires Pillow
```

### Adding a 5th block (heresy, but possible)

1. Drop `myblock.png` into `textures/blocks/`.
2. In `js/game.js`: add `"myblock"` to `TILE_FILES`, add a `BLOCKS[5]` entry.
3. In `index.html`: add a hotbar slot with `data-block="5"`.
4. Bump the `1–4` / wrap-around ranges in `selectBlock` handling to `5`.

## Project layout

```
barecraft/
├── index.html              # title screen, pause screen, HUD
├── css/style.css
├── js/
│   ├── three.min.js        # three.js r128 (MIT), vendored for offline use
│   └── game.js             # world gen, chunk meshing, physics, input
├── textures/blocks/        # the whole block registry, as PNGs
├── tools/
│   ├── generate_textures.py
│   └── build_singlefile.py
├── dist/barecraft.html     # single-file build (double-click to play)
├── tests/smoke.js          # Node smoke tests for the core logic
└── .github/workflows/restore-assets.yml
```

> **Missing textures or `js/three.min.js`?** The *Restore assets* workflow
> regenerates them automatically on push (textures are deterministic, and
> three.js is fetched from the official CDN). You can also run it manually
> from the Actions tab.

## Tests

The world/physics/raycast core is engine-independent and tested in Node:

```sh
node tests/smoke.js
```

## How it works (the short version)

- Terrain: seeded 2D value noise, 3 octaves. Bedrock at y=0, stone, 3 layers
  of dirt, grass on top.
- World: 16×16×64 chunks generated on demand around the player; only exposed
  block faces are meshed, one draw call per chunk.
- Textures: the PNGs are stitched into a runtime atlas with nearest-neighbor
  filtering for the crisp pixel look.
- Physics: axis-separated AABB collision, DDA voxel raycast for targeting.

## License

MIT — see [LICENSE](LICENSE). Applies to all original code and textures.
`js/three.min.js` is [three.js](https://github.com/mrdoob/three.js), also MIT
(license header included in the file).

Not affiliated with Mojang or Microsoft. All textures are original.
