"""Baut docs/vorlage/Tankbuch.xlsx (leere Vorlage): python3 werkzeuge/vorlage-bauen.py [ZIEL]

Die App schreibt nur in die benannten Bereiche (tb_, ts_, fd_, fj_, ms_, cu_, cz_, ue_). Alles andere sind Formeln.
Namen mit aus_ zeigen auf Formelergebnisse und dienen dem Vergleich mit der App (excel-vergleich.mjs).
"""
import datetime
import os
import sys
import warnings

import xlsxwriter
from xlsxwriter.utility import xl_col_to_name as sp

HIER = os.path.dirname(os.path.abspath(__file__))
ZIEL = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HIER, '..', 'docs', 'vorlage', 'Tankbuch.xlsx')
STICHTAG = datetime.date(2026, 12, 1)
TB, MONATE, JAHRE, TS, MS, CU = 1000, 144, 15, 100, 200, 2000

BLAU, HELL, TINTE, GRAU, LINIE, FLAECHE = '#2A78D6', '#BBD3F1', '#0B0B0B', '#52514E', '#D9D8D3', '#F3F2EE'
KM, KM1, L2, EUR, EURL, V1 = '#,##0', '#,##0.0', '#,##0.00', '#,##0.00 "€"', '0.000 "€"', '0.0'
TAG, ZEIT, MON, JAHR = 'dd.mm.yyyy', 'hh:mm', 'mmm yyyy', '0'

# Die Diagramme lesen dynamische Namen, xlsxwriter hält sie für Zelladressen und warnt.
warnings.filterwarnings('ignore', message='Invalid cell reference')

wb = xlsxwriter.Workbook(ZIEL, {'default_format_properties': {'font_name': 'Arial', 'font_size': 10}})
wb.set_properties({'title': 'Tankbuch', 'created': datetime.datetime(2026, 11, 29)})
wb.set_calc_mode('auto')
_formate = {}


def f(**e):
    schluessel = tuple(sorted(e.items()))
    if schluessel not in _formate:
        _formate[schluessel] = wb.add_format({'font_name': 'Arial', 'font_size': 10, 'font_color': TINTE, **e})
    return _formate[schluessel]


def zahl(fmt, **e):
    return f(num_format=fmt, **e)


TITEL, NOTIZ = f(bold=True, font_size=18), f(font_color=GRAU, font_size=9)
KOPF = f(bold=True, bg_color=FLAECHE, bottom=1, bottom_color=LINIE, text_wrap=True, valign='vcenter')
KOPFR = f(bold=True, bg_color=FLAECHE, bottom=1, bottom_color=LINIE, text_wrap=True, valign='vcenter', align='right')
TEXT, GRAUTEXT = f(), f(font_color=GRAU)


def blatt(name, titel, notiz, farbe=None):
    ws = wb.add_worksheet(name)
    ws.hide_gridlines(2)
    ws.set_landscape()
    ws.set_paper(9)
    ws.fit_to_pages(1, 0)
    ws.write(0, 0, titel, TITEL)
    ws.write(1, 0, notiz, NOTIZ)
    ws.set_row(0, 28)
    if farbe:
        ws.set_tab_color(farbe)
    return ws


def bezug(ws, spalte, von, bis):
    """Absoluter Bezug auf eine Spalte, Zeilen ab 0 gezählt."""
    return f"'{ws.get_name()}'!${sp(spalte)}${von + 1}:${sp(spalte)}${bis + 1}"


def spalten(ws, kopfzeile, anzahl, liste, ab=0):
    """liste: (Name|None, Überschrift, Breite, Format, Formel|None, versteckt). Formel mit {z} und {v} (Zeile, Vorzeile)."""
    for i, (name, kopf, breite, fmt, formel, versteckt) in enumerate(liste):
        c = ab + i
        ws.write(kopfzeile, c, kopf, KOPF if fmt is TEXT or fmt is GRAUTEXT or fmt.text_h_align == 1 else KOPFR)
        ws.set_column(c, c, breite, None, {'hidden': True} if versteckt else {})
        for k in range(anzahl):
            z = kopfzeile + 1 + k
            if formel is None:
                ws.write_blank(z, c, None, fmt)
            else:
                fo = formel(k) if callable(formel) else formel
                ws.write_formula(z, c, fo.replace('{z}', str(z + 1)).replace('{v}', str(z)), fmt, '')
        if name:
            wb.define_name(name, '=' + bezug(ws, c, kopfzeile + 1, kopfzeile + anzahl))
    ws.set_row(kopfzeile, 30)


ue = blatt('Übersicht', 'Tankbuch', 'Alle Zahlen kommen aus der App. Excel rechnet beim Öffnen neu.', BLAU)
au = blatt('Ausgaben', 'Ausgaben und Liter', 'Ausgegeben und getankt nach Tankdatum. Verbraucht ist gerechnet: gefahrene Kilometer mal Verbrauch des Monats, '
           'ohne Volltankung im Monat mal Gesamtschnitt. Monate ohne Kilometerstand fehlen darin.', BLAU)
tb = blatt('Tankbuch', 'Tankbuch', 'Diese Spalten füllt die App. Ändern bitte in der App, sonst wird es beim nächsten Speichern überschrieben. '
           'Eigene Notizen gehören auf ein eigenes Blatt.')
st = blatt('Tankstatistik', 'Tankstatistik', 'Kosten und Liter nach Tankdatum. Verbrauch nur von voll zu voll, er zählt zum Monat der abschließenden Volltankung.')
fd = blatt('Fahrdaten', 'Fahrdaten', 'Aus Tankvorgängen und Monatsständen. '
           '„geschätzt“: Der nächste abgelesene Stand liegt mehr als 3 Tage vom Monatswechsel entfernt.')
ms = blatt('Monatsstände', 'Monatsstände', 'Alle in der App abgefragten Kilometerstände.')
cu = blatt('Cupra-Daten', 'Cupra-Daten', 'Einmalig übernommene Werte bis 30.11.2026. „ignoriert“: widerspricht anderen Ständen und wird nicht gerechnet.')

STG = "'Übersicht'!$B$34"
wb.define_name('stichtag', '=' + STG)

# ---------- Tankbuch ----------
TK = 3                                     # Kopfzeile (ab 0), Daten ab Zeile 5
T = lambda c: f"Tankbuch!${c}${TK + 2}:${c}${TK + 1 + TB}"
spalten(tb, TK, TB, [
    ('tb_datum', 'Datum', 12, zahl(TAG, align='left'), None, False),                                       # A
    ('tb_zeit', 'Uhrzeit', 9, zahl(ZEIT), None, False),                                                    # B
    ('tb_station', 'Tankstelle', 24, TEXT, None, False),                                                   # C
    ('tb_ort', 'Ort', 20, TEXT, None, False),                                                              # D
    ('tb_km', 'Kilometer-stand', 12, zahl(KM), None, False),                                               # E
    ('aus_tb_strecke', 'Gefahrene km', 11, zahl(KM), '=IF(OR(E{z}="",NOT(ISNUMBER(E{v}))),"",E{z}-E{v})', False),   # F
    ('tb_liter', 'Liter', 9, zahl(L2), None, False),                                                       # G
    ('tb_preis', '€ je Liter', 10, zahl(EURL), None, False),                                               # H
    ('tb_gesamt', 'Gesamtpreis', 12, zahl(EUR), None, False),                                              # I
    ('tb_voll', 'voll', 7, TEXT, None, False),                                                             # J
    ('tb_luecke', 'davor fehlt einer', 11, TEXT, None, False),                                             # K
    ('aus_tb_verbrauch', 'l/100 km', 10, zahl(V1), '=IF(R{z}="","",S{z}/R{z}*100)', False),                 # L
    ('aus_tb_kosten100', '€/100 km', 11, zahl(EUR), '=IF(R{z}="","",T{z}/R{z}*100)', False),                # M
    (None, 'Start km', 9, TEXT, '=IF(E{z}="","",IF(J{z}="ja",E{z},IF(ISNUMBER(N{v}),N{v},"")))', True),     # N letzte Volltankung
    (None, 'Liter seit voll', 9, TEXT, '=IF(E{z}="","",IF(J{v}="ja",0,N(O{v}))+G{z})', True),               # O
    (None, 'Kosten seit voll', 9, TEXT, '=IF(E{z}="","",IF(J{v}="ja",0,N(P{v}))+I{z})', True),              # P
    (None, 'ungültig', 9, TEXT, '=IF(E{z}="","",IF(OR(K{z}="ja",AND(J{v}<>"ja",N(Q{v})=1)),1,0))', True),   # Q
    ('aus_tb_abschnittKm', 'Abschnitt km', 9, TEXT, '=IF(AND(J{z}="ja",ISNUMBER(N{v}),N(Q{z})=0),IF(E{z}>N{v},E{z}-N{v},""),"")', True),  # R
    (None, 'Abschnitt Liter', 9, TEXT, '=IF(R{z}="","",O{z})', True),                                       # S
    (None, 'Abschnitt Kosten', 9, TEXT, '=IF(R{z}="","",P{z})', True),                                      # T
    (None, 'Monat', 9, zahl(TAG), '=IF(A{z}="","",DATE(YEAR(A{z}),MONTH(A{z}),1))', True),                  # U
    (None, 'Jahr', 9, TEXT, '=IF(A{z}="","",YEAR(A{z}))', True),                                            # V
    (None, 'Start Datum', 9, zahl(TAG), '=IF(E{z}="","",IF(J{z}="ja",A{z},IF(ISNUMBER(W{v}),W{v},"")))', True),   # W
    (None, 'ab Stichtag km', 9, TEXT, f'=IF(R{{z}}="","",IF(W{{v}}>={STG},R{{z}},""))', True),              # X
    (None, 'ab Stichtag Liter', 9, TEXT, '=IF(X{z}="","",S{z})', True),                                     # Y
])
tb.freeze_panes(TK + 1, 0)
tb.repeat_rows(TK)

# ---------- Tankstatistik ----------
SK = 21                                    # Kopfzeile, Daten ab Zeile 23
a, e = SK + 2, SK + 1 + MONATE
werte = lambda schl: [                     # gleiche Formeln für Monat und Jahr, {s} = Spalte mit dem Zeitraum, {n} = Anzahl
    ('anzahl', 'Anzahl', 9, zahl(KM), f'=IF({{s}}{{z}}="","",COUNTIFS({schl},{{s}}{{z}}))'),
    ('liter', 'Liter', 10, zahl(L2), f'=IF(N({{n}}{{z}})=0,"",SUMIFS({T("G")},{schl},{{s}}{{z}}))'),
    ('kosten', 'Kosten', 12, zahl(EUR), f'=IF(N({{n}}{{z}})=0,"",SUMIFS({T("I")},{schl},{{s}}{{z}}))'),
    ('schnitt', 'Ø € je Liter', 10, zahl(EURL), '=IF(N({n}{z})=0,"",{k}{z}/{l}{z})'),
    ('min', 'günstigster', 11, zahl(EURL), f'=IF(N({{n}}{{z}})=0,"",_xlfn.AGGREGATE(15,6,{T("H")}/({schl}={{s}}{{z}}),1))'),
    ('max', 'teuerster', 11, zahl(EURL), f'=IF(N({{n}}{{z}})=0,"",_xlfn.AGGREGATE(14,6,{T("H")}/({schl}={{s}}{{z}}),1))'),
    ('verbrauch', 'Ø l/100 km', 10, zahl(V1), f'=IF({{s}}{{z}}="","",IF(SUMIFS({T("R")},{schl},{{s}}{{z}})=0,"",SUMIFS({T("S")},{schl},{{s}}{{z}})/SUMIFS({T("R")},{schl},{{s}}{{z}})*100))'),
    ('kosten100', '€/100 km', 11, zahl(EUR), f'=IF({{s}}{{z}}="","",IF(SUMIFS({T("R")},{schl},{{s}}{{z}})=0,"",SUMIFS({T("T")},{schl},{{s}}{{z}})/SUMIFS({T("R")},{schl},{{s}}{{z}})*100))'),
]


def statistik(praefix, titel, fmt, ab, anzahl, schl, schritt):
    s, n, l, k = (sp(ab + i) for i in range(4))
    erste = f'=IF(COUNT({schl})=0,"",MIN({schl}))'
    weitere = f'=IF(N({s}{{v}})=0,"",IF({s}{{v}}>=MAX({schl}),"",{schritt.replace("#", s + "{v}")}))'
    liste = [(f'aus_{praefix}_zeitraum', titel, 11, fmt, lambda i: erste if i == 0 else weitere, False)]
    for name, kopf, breite, w, formel in werte(schl):
        fo = formel.replace('{s}', s).replace('{n}', n).replace('{l}', l).replace('{k}', k)
        liste.append((f'aus_{praefix}_{name}', kopf, breite, w, fo, False))
    spalten(st, SK, anzahl, liste, ab)


statistik('sm', 'Monat', zahl(MON, align='left'), 0, MONATE, T('U'), 'EDATE(#,1)')          # A–I
statistik('sj', 'Jahr', zahl(JAHR, align='left'), 10, JAHRE, T('V'), '#+1')                 # K–S
gleich = f'EXACT({T("C")},U{{z}})*EXACT({T("D")},V{{z}})'
spalten(st, SK, TS, [
    ('ts_station', 'Tankstelle', 24, TEXT, None, False),                                                                  # U
    ('ts_ort', 'Ort', 20, TEXT, None, False),                                                                             # V
    ('aus_ts_anzahl', 'Anzahl', 9, zahl(KM), f'=IF(U{{z}}="","",SUMPRODUCT({gleich}))', False),                           # W
    ('aus_ts_liter', 'Liter', 10, zahl(L2), f'=IF(U{{z}}="","",SUMPRODUCT({gleich},{T("G")}))', False),                   # X
    ('aus_ts_schnitt', 'Ø € je Liter', 10, zahl(EURL), f'=IF(N(X{{z}})=0,"",SUMPRODUCT({gleich},{T("I")})/X{{z}})', False),  # Y
    ('aus_ts_zuletzt', 'zuletzt', 12, zahl(TAG), f'=IF(U{{z}}="","",_xlfn.AGGREGATE(14,6,{T("A")}/({gleich}),1))', False),         # Z
], 20)
w = SK + TS + 2
tsb = lambda c: f'{c}${SK + 2}:{c}${w - 1}'
st.write_formula(w - 1, 20, f'=IF(COUNT({T("E")})>SUM({tsb("W")}),"weitere","")', GRAUTEXT, '')
st.write_formula(w - 1, 22, f'=IF(U{w}="","",COUNT({T("E")})-SUM({tsb("W")}))', zahl(KM, font_color=GRAU), '')
st.write_formula(w - 1, 23, f'=IF(U{w}="","",SUM({T("G")})-SUM({tsb("X")}))', zahl(L2, font_color=GRAU), '')
st.set_column(9, 9, 3)
st.set_column(19, 19, 3)
# Diagrammspalten (versteckt): Lücken als NA(), damit nichts gezeichnet wird
spalten(st, SK, MONATE, [
    (None, 'D Kosten', 9, TEXT, '=IF(ISNUMBER(D{z}),D{z},NA())', True),       # AB
    (None, 'D Verbrauch', 9, TEXT, '=IF(ISNUMBER(H{z}),H{z},NA())', True),    # AC
], 27)

# ---------- Fahrdaten ----------
F = lambda c: f"Fahrdaten!${c}${a}:${c}${e}"
fx = lambda c: f"IF(SUMIFS({T('X')},{T('U')},A{{z}})=0,\"\",SUMIFS({T('Y')},{T('U')},A{{z}})/SUMIFS({T('X')},{T('U')},A{{z}})*100)"
spalten(fd, SK, MONATE, [
    ('fd_monat', 'Monat', 12, zahl(MON, align='left'), None, False),                                                           # A
    ('fd_ende', 'Stand am Monatsende', 13, zahl(KM), None, False),                                                             # B
    ('aus_fd_km', 'Kilometer', 11, zahl(KM), '=IF(A{z}="","",IF(AND(ISNUMBER(H{z}),ISNUMBER(B{z})),B{z}-H{z},IF(ISNUMBER(I{z}),I{z},"")))', False),  # C
    ('aus_fd_protag', 'Ø km je Tag', 10, zahl(KM1), '=IF(OR(C{z}="",N(J{z})=0),"",C{z}/J{z})', False),                          # D
    ('aus_fd_verbrauch', 'l/100 km', 10, zahl(V1), f'=IF(A{{z}}="","",IF(A{{z}}<{STG},IF(ISNUMBER(K{{z}}),K{{z}},""),{fx("")}))', False),  # E
    ('fd_herkunft', 'Herkunft', 11, TEXT, None, False),                                                                        # F
    ('fd_kennzeichen', 'Kennzeichen', 13, GRAUTEXT, None, False),                                                              # G
    ('fd_anfang', 'Anfang', 9, TEXT, None, True),                                                                              # H
    ('fd_direkt', 'direkt', 9, TEXT, None, True),                                                                              # I
    ('fd_tage', 'Tage', 9, TEXT, None, True),                                                                                  # J
    ('fd_cupra', 'Cupra-Verbrauch', 9, TEXT, None, True),                                                                      # K
    (None, 'Jahr', 9, TEXT, '=IF(A{z}="","",YEAR(A{z}))', True),                                                                # L
    (None, 'voller Monat', 9, TEXT, '=IF(AND(ISNUMBER(C{z}),OR(G{z}="",G{z}="geschätzt")),C{z},"")', True),                     # M
    (None, 'D gemessen', 9, TEXT, '=IF(AND(ISNUMBER(C{z}),G{z}=""),C{z},NA())', True),                                          # N
    (None, 'D geschätzt', 9, TEXT, '=IF(AND(ISNUMBER(C{z}),G{z}="geschätzt"),C{z},NA())', True),                                # O
    (None, 'D angebrochen', 9, TEXT, '=IF(AND(ISNUMBER(C{z}),OR(G{z}="läuft",G{z}="Teilmonat")),C{z},NA())', True),             # P
])
fd.set_column(16, 16, 3)
ja, je = SK + 2, SK + 1 + JAHRE
voll = lambda z: f'OR(Z{z}="",Z{z}="geschätzt")'
spalten(fd, SK, JAHRE, [
    ('fj_jahr', 'Jahr', 8, zahl(JAHR, align='left'), None, False),                                                             # R
    ('aus_fj_km', 'Kilometer', 11, zahl(KM), f'=IF(R{{z}}="","",IF(Z{{z}}="unvollständig",SUMIFS({F("C")},{F("L")},R{{z}}),IF(AND(ISNUMBER(AB{{z}}),ISNUMBER(AC{{z}})),AC{{z}}-AB{{z}}+N(AD{{z}}),IF(N(AD{{z}})=0,"",AD{{z}}))))', False),  # S
    ('aus_fj_schnitt', 'Ø km je Monat', 11, zahl(KM), f'=IF(R{{z}}="","",IF(COUNTIFS({F("L")},R{{z}},{F("M")},">=0")=0,"",SUMIFS({F("M")},{F("L")},R{{z}})/COUNTIFS({F("L")},R{{z}},{F("M")},">=0")))', False),  # T
    ('aus_fj_stark', 'stärkster Monat', 13, zahl('mmmm'), f'=IF(T{{z}}="","",_xlfn.AGGREGATE(15,6,{F("A")}/(({F("L")}=R{{z}})*({F("M")}=AF{{z}})),1))', False),  # U
    ('aus_fj_schwach', 'schwächster Monat', 13, zahl('mmmm'), f'=IF(T{{z}}="","",_xlfn.AGGREGATE(14,6,{F("A")}/(({F("L")}=R{{z}})*({F("M")}=AG{{z}})),1))', False),  # V
    ('aus_fj_vorjahr', 'gegenüber Vorjahr', 12, zahl('+#,##0;-#,##0;0'), f'=IF(AND(ISNUMBER(R{{z}}),N(R{{v}})=N(R{{z}})-1,{voll("{z}")},{voll("{v}")},ISNUMBER(S{{z}}),ISNUMBER(S{{v}})),S{{z}}-S{{v}},"")', False),  # W
    ('aus_fj_prognose', 'Prognose', 11, zahl(KM), '=IF(AND(Z{z}="läuft",N(AE{z})>=30,ISNUMBER(AB{z}),ISNUMBER(AC{z})),(AC{z}-AB{z})/AE{z}*(DATE(R{z}+1,1,1)-DATE(R{z},1,1)),"")', False),  # X
    ('aus_fj_art', 'Hinweis', 27, GRAUTEXT, "=IF(X{z}=\"\",IF(Z{z}=\"läuft\",\"noch keine Prognose\",\"\"),IF('Übersicht'!$B$6-AE{z}>DATE(R{z},1,1),\"hochgerechnet auf 12 Monate\",\"\"))", False),  # Y
    ('fj_kennzeichen', 'Kennzeichen', 13, GRAUTEXT, None, False),                                                              # Z
], 17)
fd.set_column(26, 26, 3)
spalten(fd, SK, JAHRE, [
    ('fj_anfang', 'Anfang', 9, TEXT, None, True),                                                                              # AB
    ('fj_ende', 'Ende', 9, TEXT, None, True),                                                                                  # AC
    ('fj_zusatz', 'Zusatz', 9, TEXT, None, True),                                                                              # AD
    ('fj_tage', 'Tage', 9, TEXT, None, True),                                                                                  # AE
    ('aus_fj_starkkm', 'stark km', 9, TEXT, f'=IF(N(T{{z}})=0,IF(T{{z}}="","",0),_xlfn.AGGREGATE(14,6,{F("M")}/({F("L")}=R{{z}}),1))', True),   # AF
    ('aus_fj_schwachkm', 'schwach km', 9, TEXT, f'=IF(N(T{{z}})=0,IF(T{{z}}="","",0),_xlfn.AGGREGATE(15,6,{F("M")}/({F("L")}=R{{z}}),1))', True),  # AG
    (None, 'D gemessen', 9, TEXT, '=IF(AND(ISNUMBER(S{z}),Z{z}=""),S{z},NA())', True),                                          # AH
    (None, 'D geschätzt', 9, TEXT, '=IF(AND(ISNUMBER(S{z}),Z{z}="geschätzt"),S{z},NA())', True),                                # AI
    (None, 'D unvollständig', 9, TEXT, '=IF(AND(ISNUMBER(S{z}),Z{z}<>"",Z{z}<>"geschätzt"),S{z},NA())', True),                  # AJ
], 27)
schraeg = f(italic=True, font_color=GRAU)
fd.conditional_format(SK + 1, 0, SK + MONATE, 6, {'type': 'formula', 'criteria': f'=$G{a}="geschätzt"', 'format': wb.add_format({'italic': True, 'font_color': GRAU})})
fd.conditional_format(SK + 1, 17, SK + JAHRE, 25, {'type': 'formula', 'criteria': f'=$Z{ja}="geschätzt"', 'format': wb.add_format({'italic': True, 'font_color': GRAU})})

# ---------- Ausgaben ----------
AK = 6                                     # Kopfzeile, Daten ab Zeile 8
A_ = lambda c: f"${c}${AK + 2}:${c}${AK + 1 + MONATE}"
von, bis = f'MIN({T("U")},{F("A")})', f'MAX({T("U")},{F("A")})'
gesamtschnitt = f'IF(SUM({T("X")})=0,"",SUM({T("Y")})/SUM({T("X")})*100)'
spalten(au, AK, MONATE, [
    ('aus_am_zeitraum', 'Monat', 18, zahl(MON, align='left'), lambda i: f'=IF(COUNT({T("U")},{F("A")})=0,"",{von})' if i == 0 else
     f'=IF(N(A{{v}})=0,"",IF(A{{v}}>={bis},"",EDATE(A{{v}},1)))', False),                                                       # A
    ('aus_am_kosten', 'ausgegeben', 16, zahl(EUR), f'=IF(A{{z}}="","",IF(COUNTIFS({T("U")},A{{z}})=0,"",SUMIFS({T("I")},{T("U")},A{{z}})))', False),   # B
    ('aus_am_liter', 'getankt', 14, zahl('#,##0.00 "l"'), f'=IF(A{{z}}="","",IF(COUNTIFS({T("U")},A{{z}})=0,"",SUMIFS({T("G")},{T("U")},A{{z}})))', False),   # C
    ('aus_am_verbraucht', 'verbraucht', 14, zahl('#,##0.0 "l"'), '=IF(OR(A{z}="",E{z}="",F{z}=""),"",E{z}*F{z}/100)', False),    # D
    (None, 'km', 9, TEXT, f'=IF(A{{z}}="","",IF(COUNTIFS({F("A")},A{{z}},{F("C")},">=0")=0,"",SUMIFS({F("C")},{F("A")},A{{z}})))', True),   # E
    (None, 'l/100 km', 9, TEXT, f'=IF(A{{z}}="","",IF(COUNTIFS({F("A")},A{{z}},{F("E")},">=0")>0,SUMIFS({F("E")},{F("A")},A{{z}}),IF(A{{z}}<{STG},"",{gesamtschnitt})))', True),   # F
    (None, 'Jahr', 9, TEXT, '=IF(A{z}="","",YEAR(A{z}))', True),                                                                # G
])
jsumme = lambda c: f'=IF(I{{z}}="","",IF(COUNTIFS({A_("G")},I{{z}},{A_(c)},">=0")=0,"",SUMIFS({A_(c)},{A_("G")},I{{z}})))'
spalten(au, AK, JAHRE, [
    ('aus_aj_zeitraum', 'Jahr', 12, zahl(JAHR, align='left'), lambda i: f'=IF(COUNT({A_("G")})=0,"",MIN({A_("G")}))' if i == 0 else
     f'=IF(N(I{{v}})=0,"",IF(I{{v}}>=MAX({A_("G")}),"",I{{v}}+1))', False),                                                    # I
    ('aus_aj_kosten', 'ausgegeben', 16, zahl(EUR), jsumme('B'), False),                                                         # J
    ('aus_aj_liter', 'getankt', 14, zahl('#,##0.00 "l"'), jsumme('C'), False),                                                  # K
    ('aus_aj_verbraucht', 'verbraucht', 14, zahl('#,##0.0 "l"'), jsumme('D'), False),                                           # L
], 8)
au.set_column(7, 7, 3)
au.freeze_panes(AK + 1, 0)
au.repeat_rows(AK)
fett = lambda fmt: f(num_format=fmt, bold=True, font_size=14, align='right', bg_color=FLAECHE)
au.write(4, 0, 'Gesamt', f(bold=True, font_size=14, bg_color=FLAECHE))
for c, name, spalte, fmt in ((1, 'aus_ag_kosten', 'B', EUR), (2, 'aus_ag_liter', 'C', '#,##0.00 "l"'), (3, 'aus_ag_verbraucht', 'D', '#,##0.0 "l"')):
    au.write_formula(4, c, f'=IF(COUNT({A_(spalte)})=0,"",SUM({A_(spalte)}))', fett(fmt), '')
    wb.define_name(name, f"='Ausgaben'!${spalte}$5")

# ---------- Monatsstände, Cupra-Daten ----------
spalten(ms, TK, MS, [('ms_datum', 'Datum', 13, zahl(TAG, align='left'), None, False), ('ms_km', 'Kilometerstand', 16, zahl(KM), None, False)])
ms.freeze_panes(TK + 1, 0)
spalten(cu, TK, CU, [
    ('cu_datum', 'Datum', 13, zahl(TAG, align='left'), None, False), ('cu_km', 'Kilometerstand', 15, zahl(KM), None, False),
    ('cu_quelle', 'Quelle', 14, TEXT, None, False), ('cu_ignoriert', 'Hinweis', 13, GRAUTEXT, None, False)])
spalten(cu, TK, CU, [
    ('cz_von', 'von', 13, zahl(TAG, align='left'), None, False), ('cz_bis', 'bis', 13, zahl(TAG, align='left'), None, False),
    ('cz_km', 'Strecke km', 12, zahl(KM1), None, False), ('cz_verbrauch', 'l/100 km', 11, zahl(V1), None, False), ('cz_quelle', 'Quelle', 14, TEXT, None, False)], 5)
cu.set_column(4, 4, 3)
cu.freeze_panes(TK + 1, 0)
cu.hide()

# ---------- Diagramme ----------


def dynamisch(ws, name, spalte, start, anzahl, zaehlspalte):
    n = ws.get_name()
    ersteZelle = f"'{n}'!${spalte}${start}"
    zaehler = f"COUNT('{n}'!${zaehlspalte}${start}:${zaehlspalte}${start + anzahl - 1})"
    wb.define_name(f"'{n}'!{name}", f'=OFFSET({ersteZelle},0,0,MAX(1,{zaehler}),1)')
    return f"='{n}'!{name}"


d_tag, d_preis = dynamisch(tb, 'd_datum', 'A', TK + 2, TB, 'A'), dynamisch(tb, 'd_preis', 'H', TK + 2, TB, 'A')
d_sm, d_kosten, d_verbrauch = (dynamisch(st, n, c, a, MONATE, 'A') for n, c in (('d_monat', 'A'), ('d_kosten', 'AB'), ('d_verbrauch', 'AC')))
d_fm, d_fn, d_fo, d_fp = (dynamisch(fd, n, c, a, MONATE, 'A') for n, c in (('d_monat', 'A'), ('d_gemessen', 'N'), ('d_geschaetzt', 'O'), ('d_angebrochen', 'P')))
d_jahr, d_jn, d_jo, d_jp = (dynamisch(fd, n, c, ja, JAHRE, 'R') for n, c in (('d_jahr', 'R'), ('d_jgemessen', 'AH'), ('d_jgeschaetzt', 'AI'), ('d_junvollstaendig', 'AJ')))
SCHRIFT = {'name': 'Arial', 'size': 9, 'color': GRAU, 'bold': False}
VOLL = {'fill': {'color': BLAU}, 'border': {'none': True}}
SCHAETZ = {'pattern': {'pattern': 'wide_upward_diagonal', 'fg_color': BLAU, 'bg_color': '#FFFFFF'}, 'border': {'color': BLAU, 'width': 0.75}}
TEIL = {'fill': {'color': HELL}, 'border': {'none': True}}


def diagramm(art, titel, reihen, y_fmt, datum=True, breite=600, x_fmt='mmm yy'):
    d = wb.add_chart({'type': art})
    for name, kat, w, stil in reihen:
        r = {'name': name, 'categories': kat, 'values': w, **stil}
        if art == 'column':
            r.update(gap=60, overlap=100)
        d.add_series(r)
    d.set_title({'name': titel, 'name_font': {'name': 'Arial', 'size': 12, 'bold': True, 'color': TINTE}, 'overlay': False})
    x = {'num_font': SCHRIFT, 'line': {'color': LINIE}, 'major_tick_mark': 'none', 'minor_tick_mark': 'none'}
    d.set_x_axis({**x, 'date_axis': True, 'num_format': x_fmt, 'num_format_linked': False} if datum else {**x, 'text_axis': True})
    d.set_y_axis({'num_font': SCHRIFT, 'num_format': y_fmt, 'line': {'none': True}, 'major_gridlines': {'visible': True, 'line': {'color': LINIE, 'width': 0.5}},
                  **({'min': 0} if art == 'column' else {})})
    d.set_legend({'none': True} if len(reihen) == 1 else {'position': 'bottom', 'font': SCHRIFT})
    d.set_chartarea({'border': {'color': LINIE}, 'fill': {'color': '#FFFFFF'}})
    d.show_hidden_data()
    d.show_na_as_empty_cell()
    d.show_blanks_as('gap')
    d.set_size({'width': breite, 'height': 330})
    return d


PUNKTE = {'line': {'color': BLAU, 'width': 2}, 'marker': {'type': 'circle', 'size': 6, 'fill': {'color': BLAU}, 'border': {'color': '#FFFFFF'}}}


def km_monat(breite=600):
    return diagramm('column', 'Kilometer je Monat', [('gemessen', d_fm, d_fn, VOLL), ('geschätzt', d_fm, d_fo, SCHAETZ), ('angebrochen', d_fm, d_fp, TEIL)], KM, breite=breite)


def kosten_monat(breite=600):
    return diagramm('column', 'Tankkosten je Monat in €', [('Kosten', d_sm, d_kosten, VOLL)], KM, breite=breite)


fd.insert_chart(2, 0, km_monat(640), {'x_offset': 0, 'y_offset': 8, 'object_position': 3})
fd.insert_chart(2, 17, diagramm('column', 'Kilometer je Jahr', [('gemessen', d_jahr, d_jn, VOLL), ('geschätzt', d_jahr, d_jo, SCHAETZ), ('noch unvollständig', d_jahr, d_jp, TEIL)], KM, datum=False, breite=640),
                {'x_offset': 0, 'y_offset': 8, 'object_position': 3})
st.insert_chart(2, 0, diagramm('line', 'Preis je Liter in €', [('Preis', d_tag, d_preis, PUNKTE)], '0.00', breite=640, x_fmt='dd.mm.yy'), {'y_offset': 8, 'object_position': 3})
st.insert_chart(2, 10, kosten_monat(640), {'y_offset': 8, 'object_position': 3})
st.insert_chart(2, 20, diagramm('line', 'Verbrauch je Monat in l/100 km', [('Verbrauch', d_sm, d_verbrauch, PUNKTE)], '0.0', breite=600), {'y_offset': 8, 'object_position': 3})

# ---------- Übersicht ----------
ue.set_column(0, 0, 12)
ue.set_column(1, 1, 30)
ue.set_column(2, 2, 3)
ue.set_column(3, 3, 30)
ue.set_column(4, 4, 3)
ue.set_column(5, 5, 30)
JL = "YEAR($B$6)"
jwert = lambda c: f"IFERROR(INDEX(Fahrdaten!${c}${ja}:${c}${je},MATCH({JL},Fahrdaten!$R${ja}:$R${je},0)),\"\")"
kacheln = [
    (3, 1, 'Kilometerstand', 'ue_stand', None, '#,##0 "km"', ('ue_datum', None, '"Stand "dd.mm.yyyy')),
    (3, 3, 'Kilometer dieses Jahr', 'aus_kmJahr', f'=IF($B$6="","",{jwert("S")})', '#,##0 "km"', (None, f'=IF($B$6="","",{JL})', '"Jahr "0')),
    (3, 5, 'Prognose fürs Jahr', 'aus_prognose', f'=IF($B$6="","",{jwert("X")})', '#,##0 "km"', ('aus_prognoseArt', f'=IF($B$6="","",{jwert("Y")}&"")', '@')),
    (7, 1, 'Ø Verbrauch', 'aus_verbrauch', f'=IF(SUM({T("R")})=0,"",SUM({T("S")})/SUM({T("R")})*100)', '0.0 "l/100 km"', (None, '="von voll zu voll"', '@')),
    (7, 3, 'Ø Literpreis', 'aus_schnittpreis', f'=IF(SUM({T("G")})=0,"",SUM({T("I")})/SUM({T("G")}))', '0.000 "€"', (None, '="alle Tankvorgänge"', '@')),
    (7, 5, 'Kosten je 100 km', 'aus_kosten100', f'=IF(SUM({T("R")})=0,"",SUM({T("T")})/SUM({T("R")})*100)', EUR, (None, '="von voll zu voll"', '@')),
    (11, 1, 'Kosten gesamt', 'aus_kosten', f'=IF(COUNT({T("E")})=0,"",SUM({T("I")}))', EUR, (None, f'=IF(COUNT({T("E")})=0,"",COUNT({T("E")}))', '#,##0 "Tankvorgänge"')),
    (11, 3, 'Kosten dieses Jahr', 'aus_kostenJahr', f'=IF(COUNT({T("E")})=0,"",IF($B$6="",0,SUMIFS({T("I")},{T("V")},{JL})))', EUR, (None, f'=IF($B$6="","",{JL})', '"Jahr "0')),
    (11, 5, 'Getankt', 'aus_liter', f'=IF(COUNT({T("E")})=0,"",SUM({T("G")}))', '#,##0.00 "l"', (None, '="alle Tankvorgänge"', '@')),
]
for z, c, titel, name, formel, fmt, (uname, uformel, ufmt) in kacheln:
    ue.write(z, c, titel, f(font_color=GRAU, bg_color=FLAECHE, indent=1))
    gross = f(num_format=fmt, bold=True, font_size=20, bg_color=FLAECHE, align='left', indent=1)
    klein = f(num_format=ufmt, font_color=GRAU, font_size=9, bg_color=FLAECHE, align='left', indent=1)
    for zeile, fo, form, n in ((z + 1, formel, gross, name), (z + 2, uformel, klein, uname)):
        if fo is None:
            ue.write_blank(zeile, c, None, form)
        else:
            ue.write_formula(zeile, c, fo, form, '')
        if n:
            wb.define_name(n, f"='Übersicht'!${sp(c)}${zeile + 1}")
    ue.set_row(z + 1, 30)
ue.insert_chart(15, 1, km_monat(480), {'y_offset': 6, 'object_position': 3})
ue.insert_chart(15, 4, kosten_monat(480), {'x_offset': 8, 'y_offset': 6, 'object_position': 3})
for z, text in ((33, 'Stichtag'), (34, 'Aktualisiert')):
    ue.write(z, 0, text, GRAUTEXT)
ue.write_datetime(33, 1, datetime.datetime.combine(STICHTAG, datetime.time()), zahl(TAG, align='left', font_color=GRAU))
ue.write(33, 3, 'Ab diesem Tag zählen die Einträge in der App.', NOTIZ)
ue.write_blank(34, 1, None, zahl('dd.mm.yyyy hh:mm', align='left', font_color=GRAU))
wb.define_name('ue_aktualisiert', "='Übersicht'!$B$35")
ue.write(35, 3, 'Die App schreibt nur die Daten. Eigene Blätter, Formate und Notizen außerhalb der Datenspalten bleiben erhalten.', NOTIZ)
ue.activate()
wb.close()
print('geschrieben:', os.path.normpath(ZIEL), os.path.getsize(ZIEL), 'Byte')
