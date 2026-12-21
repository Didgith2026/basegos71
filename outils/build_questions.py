#!/usr/bin/env python3
"""Génère js/questions.js (et copie les images) à partir de questions.txt.

Usage :
    python outils/build_questions.py [dossier_source]

dossier_source : dossier contenant questions.txt et le sous-dossier Images
                 (par défaut : BASEGOS71\\Creation\\Refonte).
À relancer chaque fois que questions.txt change, puis commit + push.
"""
import csv
import json
import re
import shutil
import sys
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
SOURCE = Path(sys.argv[1]) if len(sys.argv) > 1 else CREATION / "Refonte"

# Thèmes : (première question, dernière question, titre)
THEMES = [
    (1, 2, "Le métier de traceur"),
    (3, 9, "Prérequis"),
    (10, 69, "Matériels topographiques"),
    (70, 82, "Outils mathématiques"),
    (83, 87, "Distances horizontales"),
    (88, 90, "Angles verticaux"),
    (91, 93, "Angles horizontaux"),
    (94, 96, "Nivellement direct"),
    (97, 99, "Nivellement indirect"),
    (100, 104, "Levé topographique"),
    (105, 115, "Implantation topographique"),
]


def theme_de(ordre):
    for i, (debut, fin, _titre) in enumerate(THEMES):
        if debut <= ordre <= fin:
            return i
    return len(THEMES) - 1


def main():
    fichier = SOURCE / "questions.txt"
    with open(fichier, encoding="utf-8", newline="") as f:
        lignes = list(csv.reader(f, delimiter="\t", quoting=csv.QUOTE_NONE))
    entetes = lignes[0]

    # Consigne officielle de chaque thème = la plus fréquente (corrige les coquilles isolées)
    brut = []
    for ligne in lignes[1:]:
        if not any(ligne):
            continue
        brut.append(dict(zip(entetes, ligne + [""] * (len(entetes) - len(ligne)))))

    consigne_theme = {}
    for q in brut:
        t = theme_de(int(q["Ordre"]))
        consigne_theme.setdefault(t, {}).setdefault(q["Consigne"].strip(), 0)
        consigne_theme[t][q["Consigne"].strip()] += 1
    consigne_theme = {t: max(c, key=c.get) for t, c in consigne_theme.items()}

    dossier_img = RACINE / "images"
    dossier_img.mkdir(exist_ok=True)

    questions = []
    manquantes = []
    for q in brut:
        ordre = int(q["Ordre"])
        reponses = [q["RepA"].strip(), q["RepB"].strip(), q["RepC"].strip()]
        reponses = [r for r in reponses if r]
        bonne = "ABC".index(q["BonneRep"].strip().upper()) if q["BonneRep"].strip() else -1
        if bonne < 0 or bonne >= len(reponses):
            manquantes.append(ordre)
            continue  # pas de bonne réponse : la question ne peut pas être jouée

        image = q["Image"].strip()
        if image:
            source_img = SOURCE / "Images" / image
            if source_img.exists():
                shutil.copy2(source_img, dossier_img / image)
            else:
                image = ""

        # Colonne Aide : S71B9 -> 9, S71B5A -> "5A" (image images/aide/S71B9.webp) ; 0 = pas d'aide
        m = re.fullmatch(r"S71B(\d+)([A-Z]?)", q.get("Aide", "").strip().upper())
        aide = (int(m.group(1)) if not m.group(2) else m.group(1) + m.group(2)) if m else 0

        t = theme_de(ordre)
        remarque = q["Remarque"].strip()
        # On ne garde que les remarques utiles à l'élève (corrigés de calcul)
        note = remarque if "=" in remarque else ""

        questions.append({
            "id": ordre,
            "theme": t,
            "consigne": consigne_theme[t],
            "question": q["Libelle"].strip(),
            "reponses": reponses,
            "bonne": bonne,
            "competence": q["Competence"].strip().upper(),
            "image": image,
            "aide": aide,
            "note": note,
        })

    contenu = (
        "// Fichier généré par outils/build_questions.py : ne pas modifier à la main.\n"
        "window.THEMES = " + json.dumps([t[2] for t in THEMES], ensure_ascii=False) + ";\n"
        "window.QUESTIONS = " + json.dumps(questions, ensure_ascii=False, indent=1) + ";\n"
    )
    (RACINE / "js").mkdir(exist_ok=True)
    (RACINE / "js" / "questions.js").write_text(contenu, encoding="utf-8")

    print(f"{len(questions)} questions écrites dans js/questions.js")
    if manquantes:
        print("Ignorées (bonne réponse absente) :", manquantes)


if __name__ == "__main__":
    main()
