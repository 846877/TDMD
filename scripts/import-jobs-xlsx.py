#!/usr/bin/env python3
"""Importe le classeur « Récolte Dofus.xlsx » (guide des métiers de la guilde) vers src/data/jobs-guide.json.

Usage : python3 scripts/import-jobs-xlsx.py "chemin/Récolte Dofus.xlsx"
Chaque cellule à formule IF(A6="… ( farm )", …) est évaluée deux fois : mode farm et mode achat/craft."""
import re
TOK=re.compile(r'\s*(?:(?P<str>"(?:[^"]|"")*")|(?P<num>\d+(?:\.\d+)?)|(?P<ref>\$?[A-Z]+\$?\d+)|(?P<name>[A-Z]+)\(|(?P<op>[(),&=<>+\-*/]))',re.S)
def tokens(s):
    i=0;out=[]
    while i<len(s):
        m=TOK.match(s,i)
        if not m:
            if s[i:].strip()=='': break
            raise ValueError('tok '+s[i:i+30])
        i=m.end()
        k=m.lastgroup;v=m.group(k)
        if k=='str': v=v[1:-1].replace('""','"')
        out.append((k,v))
    return out
class P:
    def __init__(s,f,env): s.t=tokens(f[1:]);s.i=0;s.env=env
    def peek(s): return s.t[s.i] if s.i<len(s.t) else (None,None)
    def nx(s): v=s.t[s.i];s.i+=1;return v
    def expr(s):
        a=s.cat()
        if s.peek()==('op','='):
            s.nx();b=s.cat();return str(a).lower()==str(b).lower()
        return a
    def cat(s):
        a=s.atom()
        while s.peek()==('op','&'): s.nx();a=str(a)+str(s.atom())
        return a
    def atom(s):
        k,v=s.nx()
        if k=='str': return v
        if k=='num': return float(v)
        if k=='ref': return s.env(v.replace('$',''))
        if k=='op' and v=='(':
            r=s.expr();s.nx();return r
        if k=='name':
            args=[]
            if s.peek()!=('op',')'):
                args.append(s.expr())
                while s.peek()==('op',','): s.nx();args.append(s.expr())
            s.nx()
            if v=='IF': return args[1] if args[0] else (args[2] if len(args)>2 else False)
            if v=='CHAR': return chr(int(args[0]))
            raise ValueError('fn '+v)
        raise ValueError((k,v))
def ev(f,env): return P(f,env).expr()

import json, sys, openpyxl
from pathlib import Path

JOBS = {"Alchimiste": 26, "Paysan": 28, "Mineur": 24, "Bucheron": 2, "Pêcheur": 36, "Chasseur": 41}
KEYS = {"Niveau de métier": "tier", "Ressource": "res", "Nombre ressource max": "max",
        "Moyenne du nombre de ressource récolté": "avg", "Xp/ récolte": "xp", "Craft": "craft",
        "Total Ressource": "total", "Commentaire": "steps", "Xp": "xpsteps", "Palier Xp": "palier"}
PACK_COLS = {"Paysan": "B", "Bucheron": "E", "Mineur": "H", "Alchimiste": "K", "Pêcheur": "N", "Chasseur": "Q"}


def clean(v):
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    if isinstance(v, str):
        v = "\n".join(l.rstrip() for l in v.strip().splitlines())
    return v


def sheet(ws):
    dv = ws.data_validations.dataValidation
    modes = dv[0].formula1.strip('"').split(",") if dv else [None]
    out = {}
    for mode in modes:
        env = lambda ref, m=mode: m if ref == "A6" else ws[ref].value
        hdr, rows = None, []
        for r in ws.iter_rows(max_col=10):
            a = r[0].value
            if a == "Niveau de métier":
                hdr = [KEYS.get(c.value) for c in r]
                continue
            if hdr and isinstance(a, str) and "Lvl" in a:
                row = {}
                for c, k in zip(r, hdr):
                    v = c.value
                    if not k or v is None:
                        continue
                    if isinstance(v, str) and v.startswith("="):
                        v = ev(v, env)
                    v = clean(v)
                    if v not in (None, ""):
                        row[k] = v
                rows.append(row)
        out["farm" if mode is None or "farm" in mode.lower() else "achat"] = rows
    alma = []
    for r in ws.iter_rows(min_col=18, max_col=19, values_only=True):
        if r[0] and hasattr(r[0], "month") and r[1]:
            alma.append([r[0].strftime("%m-%d"), clean(str(r[1]))])
    alma.sort()
    return out, alma


def packs(ws):
    res = {}
    for name, col in PACK_COLS.items():
        c0 = openpyxl.utils.column_index_from_string(col)
        link = ws.cell(7, c0).hyperlink.target if ws.cell(7, c0).hyperlink else None
        groups = []
        for row in range(8, ws.max_row + 1):
            cat, items = ws.cell(row, c0).value, ws.cell(row, c0 + 1).value
            if not cat or not items:
                continue
            lines = [l.strip().lstrip("-").strip() for l in str(items).splitlines()]
            groups.append({"cat": str(cat).strip(), "items": [l for l in lines if l]})
        res[name] = {"link": link, "groups": groups}
    return res


wb = openpyxl.load_workbook(sys.argv[1])
pk = packs(wb["Pack métier"])
out = {}
for name, jid in JOBS.items():
    modes, alma = sheet(wb[name])
    out[jid] = {"sheet": name, "modes": modes, "almanax": alma, "pack": pk[name]}
dest = Path(__file__).resolve().parent.parent / "src" / "data" / "jobs-guide.json"
dest.write_text(json.dumps(out, ensure_ascii=False))
for jid, d in out.items():
    print(d["sheet"], {m: len(r) for m, r in d["modes"].items()}, "almanax", len(d["almanax"]), "pack", len(d["pack"]["groups"]), bool(d["pack"]["link"]))
