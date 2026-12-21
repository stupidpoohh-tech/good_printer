"""
목업 이미지(docs/reference/mockup_landscape.png)에서 임시 게임 에셋을 잘라냅니다.

정식 분리 에셋이 준비되면 public/assets/ 의 같은 경로에 덮어쓰면 됩니다.
실행:  python3 scripts/extract_mockup_assets.py   (Pillow 필요)

좌표는 1344x756 목업 원본 기준입니다.
"""
from collections import deque
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "docs/reference/mockup_landscape.png"
OUT = ROOT / "public/assets"
SPRITES = OUT / "sprites"

# 카운터 씬 크롭 영역 (좌측 패널 428x670 비율에 맞춤)
SCENE_BOX = (45, 177, 402, 734)
SCENE_SIZE = (428, 670)  # 표시 크기, 2배로 저장
COUNTER_LINE_Y = 498

# 모바일용 와이드 씬 (목업 씬 전체 폭, 표시 720x528)
WIDE_BOX = (23, 177, 779, 731)
WIDE_SIZE = (720, 528)  # 카운터 상판 앞선(원본 좌표)

BG_THRESHOLD = 232  # 이보다 밝은 픽셀을 배경(흰색)으로 간주


def to_rgba(im: Image.Image) -> Image.Image:
    return im.convert("RGBA")


def knockout(im: Image.Image, open_bottom: bool = False) -> Image.Image:
    """테두리에서 연결된 흰 배경만 투명하게. 캐릭터 내부 흰색은 유지."""
    im = to_rgba(im)
    w, h = im.size
    px = im.load()
    lum = lambda p: (p[0] * 299 + p[1] * 587 + p[2] * 114) // 1000
    limit_h = h - 1 if open_bottom else h  # 아래가 잘린 스프라이트는 맨 아래 줄을 장벽으로
    seen = [[False] * w for _ in range(h)]
    q: deque[tuple[int, int]] = deque()
    seeds = [(x, 0) for x in range(w)] + [(0, y) for y in range(limit_h)] + [(w - 1, y) for y in range(limit_h)]
    if not open_bottom:
        seeds += [(x, h - 1) for x in range(w)]
    for x, y in seeds:
        if not seen[y][x] and lum(px[x, y]) >= BG_THRESHOLD:
            seen[y][x] = True
            q.append((x, y))
    while q:
        x, y = q.popleft()
        px[x, y] = (255, 255, 255, 0)
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < limit_h and not seen[ny][nx] and lum(px[nx, ny]) >= BG_THRESHOLD:
                seen[ny][nx] = True
                q.append((nx, ny))
    if open_bottom:
        for x in range(w):
            r, g, b, _ = px[x, h - 1]
            px[x, h - 1] = (r, g, b, px[x, h - 2][3])
    return im


def keep_largest(im: Image.Image) -> Image.Image:
    """불투명 픽셀의 연결 요소 중 가장 큰 것만 남김(주변 소품 조각 제거)."""
    w, h = im.size
    px = im.load()
    label = [[-1] * w for _ in range(h)]
    sizes: list[int] = []
    for sy in range(h):
        for sx in range(w):
            if px[sx, sy][3] == 0 or label[sy][sx] != -1:
                continue
            lid = len(sizes)
            label[sy][sx] = lid
            q = deque([(sx, sy)])
            n = 0
            while q:
                x, y = q.popleft()
                n += 1
                for nx in (x - 1, x, x + 1):
                    for ny in (y - 1, y, y + 1):
                        if 0 <= nx < w and 0 <= ny < h and label[ny][nx] == -1 and px[nx, ny][3] > 0:
                            label[ny][nx] = lid
                            q.append((nx, ny))
            sizes.append(n)
    if not sizes:
        return im
    best = max(range(len(sizes)), key=sizes.__getitem__)
    for y in range(h):
        for x in range(w):
            if label[y][x] not in (-1, best):
                px[x, y] = (255, 255, 255, 0)
    return im


def fill_white(im: Image.Image, box: tuple[int, int, int, int]) -> None:
    im.paste((255, 255, 255), box)


def fit_canvas(sprite: Image.Image, size: tuple[int, int], scale: float) -> Image.Image:
    """투명 캔버스에 하단 중앙 정렬로 배치."""
    sw, sh = sprite.size
    sprite = sprite.resize((round(sw * scale), round(sh * scale)), Image.LANCZOS)
    canvas = Image.new("RGBA", size, (255, 255, 255, 0))
    canvas.alpha_composite(sprite, ((size[0] - sprite.width) // 2, size[1] - sprite.height))
    return canvas


def main() -> None:
    SPRITES.mkdir(parents=True, exist_ok=True)
    src = Image.open(SRC).convert("RGB")

    # ── 캐릭터 (씬에서 지우기 전에 잘라둠) ─────────────────────────
    cat = keep_largest(knockout(src.crop((212, 330, 354, COUNTER_LINE_Y)), open_bottom=True))
    dog_src = src.copy()
    fill_white(dog_src, (414, 493, 442, 504))
    fill_white(dog_src, (430, 504, 439, 510))  # 귀에 닿은 카운터 상판 선 제거
    dog = keep_largest(knockout(dog_src.crop((414, 486, 582, 650)), open_bottom=True))
    # 유리병 뒤를 지나는 카운터 선을 먼저 지운 뒤 잘라냄
    jar_src = src.crop((356, 462, 408, 532))
    for x in list(range(0, 8)) + list(range(jar_src.width - 6, jar_src.width)):
        for y in range(30, 42):
            jar_src.putpixel((x, y), (255, 255, 255))
    jar = keep_largest(knockout(jar_src))
    stapler = keep_largest(knockout(src.crop((1186, 618, 1286, 682))))

    # 고객 스프라이트: 190x230 표시, 2배(380x460) 저장, 하단 = 카운터 선
    customer_size = (380, 460)
    cat_c = fit_canvas(cat, customer_size, 2.28)
    dog_c = fit_canvas(dog, customer_size, 1.95)
    for cid in ("rookie", "hr", "intern"):
        cat_c.save(SPRITES / f"customer_{cid}.png", optimize=True)
    for cid in ("manager", "finance", "visitor"):
        dog_c.save(SPRITES / f"customer_{cid}.png", optimize=True)

    jar.resize((jar.width * 2, jar.height * 2), Image.LANCZOS).save(SPRITES / "tip_jar.png", optimize=True)
    stapler.resize((stapler.width * 2, stapler.height * 2), Image.LANCZOS).save(SPRITES / "stapler.png", optimize=True)

    # ── 카운터 씬 정리: 말풍선·고양이·유리병 제거 ────────────────────
    scene = src.copy()
    fill_white(scene, (338, 196, 404, 384))  # 말풍선 (크롭 범위 안쪽 부분)
    fill_white(scene, (212, 330, 354, COUNTER_LINE_Y))  # 카운터 뒤 고양이
    # 유리병: 지운 뒤 카운터 상판 선과 상판을 옆 열에서 복원
    strip = scene.crop((338, 462, 339, 532))
    for x in range(356, 406):
        scene.paste(strip, (x, 462))

    scene_crop = scene.crop(SCENE_BOX)
    out_w, out_h = SCENE_SIZE[0] * 2, SCENE_SIZE[1] * 2
    scene_big = scene_crop.resize((out_w, out_h), Image.LANCZOS)
    scene_big.save(OUT / "scene_counter.png", optimize=True)

    # 카운터 앞면(전경): 고객 하반신을 가리는 레이어
    k = out_h / (SCENE_BOX[3] - SCENE_BOX[1])
    line_y = round((COUNTER_LINE_Y - SCENE_BOX[1]) * k)
    front = scene_big.crop((0, line_y - 2, out_w, out_h)).convert("RGBA")
    front.save(OUT / "counter_front.png", optimize=True)

    print("scene", scene_big.size, "front", front.size, "line_y(display)", line_y / 2)

    # ── 모바일(세로) 화면용 와이드 씬: 목업 씬 전체 폭 ─────────────────
    wide = scene.copy()
    fill_white(wide, (338, 196, 650, 386))  # 말풍선 전체
    # 강아지 제거 후 카운터 오른쪽 끝을 다시 그림
    fill_white(wide, (404, 466, 557, 704))
    fill_white(wide, (557, 532, 604, 704))
    fill_white(wide, (556, 512, 576, 533))  # 강아지 끈 끝
    ink = (17, 17, 17)
    for y0, y1 in ((498, 501), (543, 545), (557, 559), (655, 657)):
        wide.paste(ink, (404, y0, 441, y1))
    wide.paste(ink, (438, 498, 441, 657))
    wide_crop = wide.crop(WIDE_BOX)
    ww, wh = WIDE_SIZE[0] * 2, WIDE_SIZE[1] * 2
    wide_big = wide_crop.resize((ww, wh), Image.LANCZOS)
    wide_big.save(OUT / "scene_counter_wide.png", optimize=True)
    kw = wh / (WIDE_BOX[3] - WIDE_BOX[1])
    wline = round((COUNTER_LINE_Y - WIDE_BOX[1]) * kw)
    wide_big.crop((0, wline - 2, ww, wh)).convert("RGBA").save(OUT / "counter_front_wide.png", optimize=True)
    print("wide", wide_big.size, "line_y(display)", wline / 2)


if __name__ == "__main__":
    main()
