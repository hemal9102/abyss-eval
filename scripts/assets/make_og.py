from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
img = Image.new("RGB", (W, H), "#07070a")
d = ImageDraw.Draw(img)

# glow
glow = Image.new("RGB", (W, H), "#07070a")
gd = ImageDraw.Draw(glow)
gd.ellipse((720, -260, 1420, 440), fill="#1b1230")
gd.ellipse((-180, 420, 520, 1120), fill="#111a07")
img = Image.blend(img, glow, 0.55)
d = ImageDraw.Draw(img)

# grid
for x in range(0, W, 64):
    d.line([(x, 0), (x, H)], fill="#15151b", width=1)
for y in range(0, H, 64):
    d.line([(0, y), (W, y)], fill="#15151b", width=1)

# logo
d.rounded_rectangle((80, 78, 138, 136), radius=15, fill="#0e0f14", outline="#2b2d38", width=2)
d.line([(93, 122), (109, 92), (125, 122)], fill="#c8ff3d", width=4, joint="curve")
d.line([(101, 113), (117, 113)], fill="#c8ff3d", width=4)
d.text((154, 92), "ABYSS", font=ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 26), fill="#f4f4f7")

big = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 81)
d.text((80, 190), "Нейросеть", font=big, fill="#f4f4f7")
d.text((80, 277), "без ", font=big, fill="#f4f4f7")
d.text((228, 277), "вежливых", font=big, fill="#c8ff3d")
d.text((80, 364), "отказов.", font=big, fill="#f4f4f7")

sub = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 24)
d.text((84, 480), "Код · стратегия · тексты · жёсткие разборы. Без VPN. Рублями.", font=sub, fill="#9a9aa8")

d.rounded_rectangle((80, 536, 332, 588), radius=26, fill="#c8ff3d")
cta = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 18)
d.text((206, 550), "150 кредитов бесплатно", font=cta, fill="#0c1200", anchor="ma")
d.text((1120, 570), "abyss.chat · 18+", font=ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 16), fill="#6f707e", anchor="ra")

img.save("public/og.png", optimize=True)
print("ok")
