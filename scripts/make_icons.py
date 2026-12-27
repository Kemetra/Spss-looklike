"""Draw the Windows icons again from the two drawings in src-tauri/icons/source.

`scene.svg` is the whole logo: the hoopoe on a branch over a chart that grows out of a book.
Its parts run together when it is small, so 40 pixels and under show `head.svg`, the hoopoe alone.

Needs Pillow and Playwright: python scripts/make_icons.py
"""

import io
import os
import struct
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ICONS = Path(__file__).resolve().parent.parent / "src-tauri" / "icons"
LARGEST_HEAD = 40
# Tauri gives the window the first picture of the .ico, so 32 comes first.
ICO_SIZES = [32, 16, 20, 24, 40, 48, 64, 128, 256]


def draw(page, size: int) -> Image.Image:
    name = "head.svg" if size <= LARGEST_HEAD else "scene.svg"
    svg = (ICONS / "source" / name).read_text(encoding="utf-8")
    page.set_viewport_size({"width": size, "height": size})
    page.set_content(f"<style>body{{margin:0}}svg{{display:block;width:{size}px;height:{size}px}}</style>{svg}")
    return Image.open(io.BytesIO(page.screenshot(omit_background=True))).convert("RGBA")


def ico_picture(image: Image.Image) -> bytes:
    """One picture as it stands inside an .ico: a bitmap, or a PNG for the 256 one."""
    file = io.BytesIO()
    kind = "png" if image.width == 256 else "bmp"
    image.save(file, "ICO", sizes=[image.size], bitmap_format=kind)
    data = file.getvalue()
    length, start = struct.unpack_from("<II", data, 6 + 8)
    return data[start : start + length]


def write_ico(path: Path, images: list[Image.Image]) -> None:
    pictures = [ico_picture(image) for image in images]
    start = 6 + 16 * len(images)
    head = struct.pack("<HHH", 0, 1, len(images))
    for image, picture in zip(images, pictures):
        side = image.width % 256  # 0 stands for 256
        head += struct.pack("<BBBBHHII", side, side, 0, 0, 1, 32, len(picture), start)
        start += len(picture)
    path.write_bytes(head + b"".join(pictures))


def main() -> None:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
        page = browser.new_page()
        images = {size: draw(page, size) for size in ICO_SIZES}
        browser.close()
    for name, size in (("32x32", 32), ("128x128", 128), ("128x128@2x", 256), ("icon", 256)):
        images[size].save(ICONS / f"{name}.png")
    write_ico(ICONS / "icon.ico", [images[size] for size in ICO_SIZES])


if __name__ == "__main__":
    main()
