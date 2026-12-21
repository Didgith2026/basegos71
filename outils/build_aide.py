#!/usr/bin/env python3
"""Convertit les images d'aide de BaseGOS71 (Creation\\Refonte\\Aides\\S71B1.PNG ... S71B24.PNG)
en images web légères : images/aide/S71B1.webp ...

Usage : python outils/build_aide.py [dossier_des_aides]
"""
import sys
from pathlib import Path
from PIL import Image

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
SOURCE = Path(sys.argv[1]) if len(sys.argv) > 1 else CREATION / "Refonte" / "Aides"
SORTIE = RACINE / "images" / "aide"
SORTIE.mkdir(parents=True, exist_ok=True)
n = 0
for f in sorted(SOURCE.glob("S71B*.PNG")) + sorted(SOURCE.glob("S71B*.png")):
    im = Image.open(f).convert("RGB")
    im.save(SORTIE / (f.stem.upper() + ".webp"), quality=90, method=6)
    n += 1
print(f"{n} images d'aide écrites dans {SORTIE}")
