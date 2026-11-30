# Zeichnet das Symbol der App: eine Zapfsäule mit Anzeige. Aufruf: python3 werkzeuge/symbol-bauen.py
from pathlib import Path
from PIL import Image, ImageDraw

G = 1024
bild = Image.new('RGB', (G, G), '#0C3640')
z = ImageDraw.Draw(bild)
hell, bernstein = '#EAF6F4', '#F2B84B'
# Säule
z.rounded_rectangle((278, 236, 610, 800), 44, fill=hell)
z.rounded_rectangle((232, 768, 656, 832), 20, fill=hell)
# Anzeige mit drei Ziffernzeilen
z.rounded_rectangle((330, 296, 558, 520), 22, fill='#0C3640')
for i, (y, breite) in enumerate(((330, 132), (394, 172), (458, 92))):
    z.rounded_rectangle((530 - breite, y, 530, y + 30), 8, fill=bernstein if i == 1 else hell)
# Schlauch und Zapfpistole
z.line((610, 560, 676, 560), fill=hell, width=36)
z.arc((598, 560, 754, 716), -90, 0, fill=hell, width=36)
z.line((736, 636, 736, 690), fill=hell, width=36)
z.arc((718, 612, 810, 766), 0, 180, fill=hell, width=36)
z.line((792, 690, 792, 420), fill=hell, width=36)
z.line((798, 428, 714, 326), fill=hell, width=36)
z.ellipse((774, 402, 810, 438), fill=hell)
z.ellipse((700, 312, 728, 340), fill=hell)
z.ellipse((718, 674, 754, 710), fill=hell)
ziel = Path(__file__).resolve().parent.parent / 'docs'
for px in (180, 192, 512):
    bild.resize((px, px), Image.LANCZOS).save(ziel / f'symbol-{px}.png', optimize=True)
