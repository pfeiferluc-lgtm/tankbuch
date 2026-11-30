"""Baut kleine Prüfdateien für tests/mappe.test.mjs: python3 mappe-bauen.py ZIEL VARIANTE"""
import sys, zipfile, io
import xlsxwriter

ziel, variante = sys.argv[1], sys.argv[2]
blatt = 'Liste & Co' if variante == 'umbenannt' else 'Daten'
spalte = 2 if variante == 'umbenannt' else 1          # eingefügte Spalte verschiebt den Bereich

wb = xlsxwriter.Workbook(ziel)
if variante == 'umbenannt':
    wb.add_worksheet('Eigenes').write('A1', 'selbst angelegt')
ws = wb.add_worksheet(blatt)
datum = wb.add_format({'num_format': 'dd.mm.yyyy', 'bg_color': '#EEEEEE'})
fett = wb.add_format({'bold': True})
ws.write(0, spalte, 'Wert', fett)
ws.write(0, spalte + 1, 'Text', fett)
for z in range(1, 7):
    ws.write_blank(z, spalte, None, datum)
ws.write(1, spalte + 1, 'alt & gut')
ws.write(2, spalte + 1, 'alt')
ws.write(3, spalte + 3, 'Notiz daneben')
ws.write_formula(1, spalte + 2, f'={chr(65 + spalte)}2*2', None, 0)
ws.write_formula(9, spalte, f'=SUM({chr(65 + spalte)}2:{chr(65 + spalte)}7)', None, 0)
s = "'" + blatt + "'"
c = lambda n: '$' + chr(65 + spalte + n)
wb.define_name('p_wert', f'={s}!{c(0)}$2:{c(0)}$7')
wb.define_name('p_text', f'={s}!{c(1)}$2:{c(1)}$7')
wb.define_name('p_formel', f'={s}!{c(2)}$2:{c(2)}$3')
wb.define_name('p_einzeln', f'={s}!{c(4)}$20')
wb.define_name('p_zwei_spalten', f'={s}!{c(0)}$2:{c(1)}$7')
wb.define_name('p_kaputt', '=#REF!$A$1')
d = wb.add_chart({'type': 'column'})
d.add_series({'values': f'={s}!{c(0)}$2:{c(0)}$7'})
ws.insert_chart('H2', d)
wb.close()

if variante == 'excel':
    # So schreibt Excel: <c/> ohne Inhalt, eine Zelle ohne r, eine fehlende Zeile, geteilte Formel.
    alt = zipfile.ZipFile(ziel)
    neu = io.BytesIO()
    with zipfile.ZipFile(neu, 'w', zipfile.ZIP_DEFLATED) as z:
        for n in alt.namelist():
            t = alt.read(n)
            if n == 'xl/worksheets/sheet1.xml':
                x = t.decode('utf-8')
                import re
                x = re.sub(r'<row r="4".*?</row>', '', x, flags=re.S)                       # Zeile 4 fehlt ganz
                x = re.sub(r'(<row r="5"[^>]*)>.*?</row>', r'\1/>', x, flags=re.S)           # Zeile 5 ist leer
                x = x.replace('<c r="B6" s="2"/>', '<c r="A6"/><c r="B6" s="2"></c>')
                x = x.replace('<c r="C3" t="s">', '<c t="s">')                               # Zelle ohne Adresse
                t = x.encode('utf-8')
            if n == 'xl/workbook.xml':
                t = t.replace(b'<calcPr calcId="124519" fullCalcOnLoad="1"/>', b'<calcPr calcId="191029"/>')
            z.writestr(n, t)
    open(ziel, 'wb').write(neu.getvalue())
