"""Build dist/barecraft.html — the whole game in one file.

Inlines three.js, game.js, the CSS and all block textures (as data URLs),
so the result works by double-clicking, no server needed.

Run from the repo root:  python3 tools/build_singlefile.py
"""

import base64
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def data_url(path):
    return "data:image/png;base64," + base64.b64encode(path.read_bytes()).decode()


def main():
    html = (ROOT / "index.html").read_text()
    css = (ROOT / "css" / "style.css").read_text()
    three = (ROOT / "js" / "three.min.js").read_text()
    game = (ROOT / "js" / "game.js").read_text()

    tex_dir = ROOT / "textures" / "blocks"
    names = ["grass_top", "grass_side", "dirt", "stone", "bedrock"]
    urls = {n: data_url(tex_dir / f"{n}.png") for n in names}

    css = css.replace('url("../textures/blocks/dirt.png")', f'url("{urls["dirt"]}")')
    html = html.replace('<link rel="stylesheet" href="css/style.css">',
                        f"<style>\n{css}\n</style>")
    html = html.replace('href="textures/blocks/dirt.png"', f'href="{urls["dirt"]}"')
    for n in names:
        html = html.replace(f'src="textures/blocks/{n}.png"', f'src="{urls[n]}"')

    tex_map = "window.BARECRAFT_TEXTURES = {\n" + ",\n".join(
        f'  "{n}": "{urls[n]}"' for n in names) + "\n};"
    html = html.replace('<script src="js/three.min.js"></script>',
                        f"<script>\n{three}\n</script>")
    html = html.replace('<script src="js/game.js"></script>',
                        f"<script>\n{tex_map}\n</script>\n<script>\n{game}\n</script>")

    assert 'src="textures/blocks' not in html and 'href="textures/blocks' not in html \
        and "../textures" not in html, "unreplaced texture reference remains"

    out = ROOT / "dist" / "barecraft.html"
    out.parent.mkdir(exist_ok=True)
    out.write_text(html)
    print(f"wrote {out} ({out.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
