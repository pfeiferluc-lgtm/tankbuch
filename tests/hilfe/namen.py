"""Liest alle benannten Bereiche und Formeln einer Mappe: python3 namen.py DATEI [werte] → JSON"""
import datetime
import json
import re
import sys

import openpyxl

wb = openpyxl.load_workbook(sys.argv[1], data_only=len(sys.argv) > 2)


def wert(v):
    if isinstance(v, (datetime.date, datetime.time)):
        return v.isoformat()
    if hasattr(v, 'text'):
        return v.text
    return v


namen, formeln, zellen = {}, {}, []
for n, d in wb.defined_names.items():
    m = re.match(r"^'?((?:[^']|'')+?)'?!\$([A-Z]+)\$(\d+)(?::\$([A-Z]+)\$(\d+))?$", d.attr_text)
    if not m:
        continue
    ws = wb[m[1].replace("''", "'")]
    namen[n] = [wert(ws[f'{m[2]}{z}'].value) for z in range(int(m[3]), int(m[5] or m[3]) + 1)]
for ws in wb:
    for reihe in ws.iter_rows():
        for z in reihe:
            v = wert(z.value)
            if z.data_type == 'f':
                formeln[f'{ws.title}!{z.coordinate}'] = v
            elif isinstance(v, str):
                zellen.append(v)
print(json.dumps({'blaetter': wb.sheetnames, 'diagramme': sum(len(ws._charts) for ws in wb), 'namen': namen, 'formeln': formeln, 'zellen': zellen,
                  'namensliste': sorted(wb.defined_names.keys()) + sorted(f'{ws.title}!{n}' for ws in wb for n in ws.defined_names)}, ensure_ascii=False))
