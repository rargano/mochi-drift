from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "mochi-drift-timeline.png"
CONCEPT = ROOT / "apps" / "client" / "public" / "mochi-drift-concept.png"
REGULAR = "/System/Library/Fonts/Supplemental/Tahoma.ttf"
BOLD = "/System/Library/Fonts/Supplemental/Tahoma Bold.ttf"

W, H = 1800, 1900
img = Image.new("RGB", (W, H), "#e8f7f5")
draw = ImageDraw.Draw(img)

def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else REGULAR, size)

def rounded_box(box, radius, fill, outline=None, width=1, shadow=True):
    if shadow:
        layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        x1, y1, x2, y2 = box
        ld.rounded_rectangle((x1 + 8, y1 + 14, x2 + 8, y2 + 14), radius, fill="#65494a24")
        img.paste(layer, (0, 0), layer)
    draw.rounded_rectangle(box, radius, fill=fill, outline=outline, width=width)

def cover_crop(source, size):
    sw, sh = source.size
    tw, th = size
    scale = max(tw / sw, th / sh)
    resized = source.resize((int(sw * scale), int(sh * scale)), Image.Resampling.LANCZOS)
    left = (resized.width - tw) // 2
    top = (resized.height - th) // 2
    return resized.crop((left, top, left + tw, top + th))

# soft background decorations
for x, y, r, color in [
    (90, 110, 90, "#ffffffaa"), (1650, 180, 130, "#fff4d9aa"),
    (120, 1720, 110, "#f9d9de88"), (1690, 1650, 150, "#cceae488")
]:
    draw.ellipse((x-r, y-r, x+r, y+r), fill=color)

# header
rounded_box((70, 55, 1730, 355), 48, "#fff9ed", outline="#e7d9ca", width=3)
draw.text((125, 105), "MOCHI DRIFT", font=font(30, True), fill="#b45160")
draw.text((125, 150), "ไทม์ไลน์การพัฒนา", font=font(68, True), fill="#503b39")
draw.text((125, 240), "จากต้นแบบเกมแข่งรถ 3D สู่ระบบออนไลน์และเตรียมเผยแพร่", font=font(31), fill="#755e59")
draw.text((125, 294), "สถานะล่าสุด · 22 กันยายน 2026", font=font(25, True), fill="#4b9b8c")

concept = Image.open(CONCEPT).convert("RGB")
concept = cover_crop(concept, (470, 250))
mask = Image.new("L", concept.size, 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, concept.width, concept.height), 34, fill=255)
img.paste(concept, (1215, 80), mask)

# central timeline
draw.line((900, 415, 900, 1690), fill="#74b9ad", width=12)

items = [
    ("01", "วางรากฐานเกม", "เว็บ Node.js เบา ๆ · สนาม 3D\nควบคุมรถ ดริฟต์ บูสต์ และคืนรถ", "เสร็จแล้ว", "#f7c9bf"),
    ("02", "โลก 5 สนาม", "ไฟ · ทะเล · ทะเลทราย\nเมืองกลางคืน · เซอร์กิต พร้อมมินิแมป", "เสร็จแล้ว", "#bfe3f3"),
    ("03", "นักแข่งและ NPC", "โมจิ มินต์ คุกกี้ · คู่แข่ง 3 ระดับ\nชนกระเด็น เสียง เอฟเฟกต์ และอันดับ", "เสร็จแล้ว", "#d8c7ef"),
    ("04", "ห้องออนไลน์ 2 คน", "สร้างห้องด้วยรหัส · Ready · แข่งพร้อมกัน\nผลร่วม รีแมตช์ และตรวจ checkpoint", "เสร็จแล้ว", "#bfe4d9"),
    ("05", "กู้คืนการเชื่อมต่อ", "พักเกมเมื่อเน็ตหลุด · กลับใน 20 วินาที\nรักษา player ID และจัดการห้องหมดอายุ", "เสร็จแล้ว", "#f3d6a7"),
    ("06", "เรื่องราวและไอเทม", "ฉากพบกันและท้าแข่ง · ฉากรับถ้วย\nเก็บก้อนหิน กด F ปาให้คู่แข่งช้าลง", "เสร็จแล้ว", "#f6becb"),
    ("07", "คุณภาพและเครือข่าย", "60 FPS รอบทดสอบ · 56 tests ผ่าน\nจำลอง latency 180 ms และ packet สลับลำดับ", "7.2A ผ่าน", "#addfd6"),
    ("08", "เตรียมเผยแพร่", "Container · Privacy/Credits · health/rollback\nเลือก Render Free และเตรียม Blueprint แล้ว", "8.4A ผ่าน", "#c9d5f4"),
]

start_y, step = 415, 160
for i, (num, title, body, status, accent) in enumerate(items):
    cy = start_y + i * step + 68
    left_side = i % 2 == 0
    box = (105, cy-68, 790, cy+68) if left_side else (1010, cy-68, 1695, cy+68)
    rounded_box(box, 30, "#fffdf8", outline="#e5d9cf", width=2)
    # connector and node
    edge_x = 790 if left_side else 1010
    draw.line((edge_x, cy, 900, cy), fill="#74b9ad", width=6)
    draw.ellipse((874, cy-26, 926, cy+26), fill=accent, outline="#ffffff", width=7)
    # number badge
    bx = box[0] + 24
    draw.rounded_rectangle((bx, cy-42, bx+82, cy+42), 22, fill=accent)
    draw.text((bx+41, cy), num, font=font(29, True), fill="#503b39", anchor="mm")
    # content
    tx = bx + 108
    draw.text((tx, cy-49), title, font=font(30, True), fill="#503b39")
    draw.multiline_text((tx, cy-7), body, font=font(21), fill="#6c5854", spacing=8)
    # status chip
    chip_w = 150 if status == "เสร็จแล้ว" else 168
    cx2 = box[2] - 24
    draw.rounded_rectangle((cx2-chip_w, cy-48, cx2, cy-12), 18, fill=accent)
    draw.text((cx2-chip_w/2, cy-30), status, font=font(18, True), fill="#503b39", anchor="mm")

# footer / next action
rounded_box((175, 1740, 1625, 1845), 34, "#4f9f91", shadow=True)
draw.text((225, 1772), "ขั้นถัดไป", font=font(24, True), fill="#e7fff9")
draw.text((390, 1764), "ขั้น 8.4B · เชื่อม Git กับ Render · เปิด URL · ทดสอบ 2 อุปกรณ์จริง", font=font(27, True), fill="#ffffff")
draw.text((390, 1808), "Project Bible และเอกสารตรวจรับอัปเดตถึงขั้น 8.2 แล้ว", font=font(21), fill="#e7fff9")

img.save(OUT, optimize=True)
print(OUT)
