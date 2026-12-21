#!/usr/bin/env python3
"""Écrit controle_questions.csv : une ligne par question, pour contrôler la fenêtre de question,
la fenêtre d'aide et la bonne réponse.

Usage : python outils/export_controle.py
FEN_QUESTION et FEN_AIDE sont les fenêtres uniques actuelles ; S71An et S71Bn les fenêtres d'origine (une par question / par aide).
Lit js/questions.js (ce qu'affiche le site) et Creation\\Refonte\\questions.txt (fenêtre et aide d'origine).
"""
import csv, json, re
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
# Dossier des sources de BaseGOS71 (projet WinDev) : le site web n'est plus dans ce projet, on le cherche ici.
# Autre emplacement : variable d'environnement BASEGOS71_CREATION (dossier « Creation »).
import os
def dossier_creation():
    candidats = [os.environ.get("BASEGOS71_CREATION", ""),
                 r"D:\LMBF\TEST WINDEV\BASEGOS71\Creation",
                 str(RACINE.parent.parent / "Creation")]
    for c in candidats:
        if c and (Path(c) / "Refonte").is_dir():
            return Path(c)
    return Path(candidats[1])
CREATION = dossier_creation()
SRC = CREATION / "Refonte" / "questions.txt"

js = (RACINE / "js" / "questions.js").read_text(encoding="utf-8")
themes = json.loads(re.search(r"window\.THEMES = (\[.*?\]);", js, re.S).group(1))
questions = json.loads(re.search(r"window\.QUESTIONS = (\[.*\]);", js, re.S).group(1))

origine = {}
with open(SRC, encoding="utf-8", newline="") as f:
    lignes = list(csv.reader(f, delimiter="\t", quoting=csv.QUOTE_NONE))
entetes = lignes[0]
for l in lignes[1:]:
    if any(l):
        d = dict(zip(entetes, l + [""] * (len(entetes) - len(l))))
        origine[int(d["Ordre"])] = d

colonnes = ["N°", "Fenêtre WinDev de la question (actuelle)", "Fenêtre WinDev de la question (d'origine)", "Thème",
            "Consigne (haut de la fenêtre)", "Question", "Réponse A", "Réponse B", "Réponse C",
            "Bonne réponse (lettre)", "Texte de la bonne réponse", "Image de la question",
            "Fenêtre WinDev de l'aide (actuelle)", "Fenêtre WinDev de l'aide (d'origine)", "Code d'aide sur le site", "Image de l'aide",
            "Code d'aide dans questions.txt", "Aide modifiée sur le site", "Remarque", "Contrôle (à remplir)"]
sortie = RACINE / "controle_questions.csv"
with open(sortie, "w", encoding="utf-8-sig", newline="") as f:
    w = csv.writer(f, delimiter=";", quoting=csv.QUOTE_MINIMAL)
    w.writerow(colonnes)
    for q in questions:
        o = origine.get(q["id"], {})
        rep = q["reponses"] + [""] * (3 - len(q["reponses"]))
        aide_orig = o.get("Aide", "").strip()
        aide_site = f"S71B{q['aide']}" if q["aide"] else ""
        w.writerow([q["id"], "FEN_QUESTION", o.get("Fenetre", ""), themes[q["theme"]], q["consigne"], q["question"], *rep,
                    "ABC"[q["bonne"]], q["reponses"][q["bonne"]],
                    f"images/{q['image']}" if q["image"] else "",
                    "FEN_AIDE" if aide_site else "", aide_orig,                     # S71Bn d'origine (questions.txt)
                    aide_site, f"images/aide/{aide_site}.webp" if aide_site else "",
                    aide_orig, "OUI" if aide_orig != aide_site else "", o.get("Remarque", "").strip(), ""])
print(f"{len(questions)} lignes écrites dans {sortie}")
