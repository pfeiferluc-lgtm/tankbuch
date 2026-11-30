"""Liest Zellen mit openpyxl (unabhängige Gegenprobe): python3 lesen.py DATEI Blatt!A1:B2 … → JSON"""
import json, sys, datetime
import openpyxl

wb = openpyxl.load_workbook(sys.argv[1])
def wert(z):
    v = z.value
    return v.isoformat() if isinstance(v, (datetime.date, datetime.time)) else v
aus = {'blaetter': wb.sheetnames, 'diagramme': sum(len(ws._charts) for ws in wb)}
for angabe in sys.argv[2:]:
    blatt, bereich = angabe.rsplit('!', 1)
    zellen = wb[blatt][bereich]
    if not isinstance(zellen, tuple):
        zellen = ((zellen,),)
    aus[angabe] = [[wert(z) for z in reihe] for reihe in zellen]
    aus[angabe + ' Format'] = [[z.number_format for z in reihe] for reihe in zellen]
print(json.dumps(aus, ensure_ascii=False))
