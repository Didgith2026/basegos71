# BaseGOS71 WEB : formation « Implantation et tracé » (S.7.1), accès élèves et suivi

Version web de BaseGOS71 (`BaseGOTOPOV28.exe`), avec le même fonctionnement que la version web de testwin3 (**TESTWEB**) :
accueil, code d'accès donné par le formateur, identification de l'élève, bilan, espace formateur (récapitulatif, codes d'accès,
import / export CSV) et envoi automatique des résultats vers Google Sheets. Aucun serveur, aucune installation :
HTML / CSS / JavaScript pur, utilisable sur ordinateur, tablette et téléphone.

## Ce que voit l'élève : les fenêtres de BaseGOS71

L'interface reprend les fenêtres de `BaseGOTOPOV28.exe` (fonds, boutons A / B / C, presse-papiers à pastilles verte et jaune, mascotte « AIDE »,
barres grises du bas, coche « SUIVANT »), dans une scène de 1210 × 654 pixels **étirée sur tout l'écran** (bouton ⛶ en haut à droite pour le plein écran du navigateur).

| Fenêtre | Contenu |
|---|---|
| **Charte** (fenêtre de démarrage) | texte à accepter, QUITTER / VALIDER |
| Code d'accès | seulement si le formateur en a publié (sinon accès libre) |
| Identification | nom, prénom, classe, établissement ; sur un appareil déjà utilisé : clic sur son nom |
| **C8 – Relever et implanter un ouvrage** | diapositive de présentation, compteurs (questions faites, erreurs, bonnes réponses), « Suivant » |
| **Menu** | *Dossier ressource* · *Questions à choix multiple* · *Quitter* |
| **Dossier ressource** | le PDF « Ouvrage de topographie » (`ressources/Ouvrage-topo.pdf`) |
| **Question** (`FEN_QUESTION`) | consigne, question, illustration (clic = agrandir), réponses A / B / C, ronds vert / jaune, compteurs, mascotte AIDE, SUIVANT, « 01/115 » |
| **Aide** (`FEN_AIDE`) | l'image d'aide de la question (S71B1 à S71B24), FERMER |
| **Fin de série** | note /20, bonnes réponses, erreurs, thèmes à revoir ; revoir les erreurs / recommencer / menu |
| **Mon suivi** (en plus) | progression par thème, dernières séries, téléchargement CSV (clic sur les compteurs du menu ou « Mon suivi » en bas) |

**Règles des questions** (identiques à BaseGOS71) : 115 questions dans un ordre aléatoire. Une bonne réponse rapporte 1 point (rond vert) et termine la question ;
une mauvaise réponse est marquée d'un rond jaune et compte 1 erreur ; quand il ne reste que la bonne réponse, elle est affichée sans point. Au clavier : A, B, C, Entrée.

**Ajouts par rapport à l'application d'origine** (nécessaires à l'accès des élèves et au suivi) : identification, code d'accès, fenêtre « Mon suivi », espace formateur.
Le **texte de la charte** est de moi (la fenêtre d'origine n'affichait aucun texte) : à adapter dans `js/app.js` (fonction `vueCharte`).

## Le suivi de la formation

Le site enregistre pour chaque élève, **question par question** : faite ou non, dernière réponse juste ou non, erreurs cumulées ;
et les **aides consultées**. Il en tire un résumé par thème :

| Donnée | Sens |
|---|---|
| Faites | questions du thème déjà traitées au moins une fois |
| Justes | parmi elles, celles dont la **dernière** réponse a donné le point |
| Erreurs | total des erreurs commises sur le thème |
| **Note /20** | Justes ÷ Faites × 20 (une décimale). Vert ≥ 14, jaune de 10 à 14, rouge < 10 (seuils `SEUIL_BON` / `SEUIL_MOYEN` en tête de `js/app.js`) |
| Séries | séries de questions terminées sur ce thème |
| Aides lues | images d'aide du thème déjà ouvertes (bouton AIDE) |

Les données restent dans le navigateur de l'élève (`localStorage`). Elles partent aussi chez le formateur si l'envoi Google est branché.

## Espace formateur

Lien « 🔒 Espace formateur » en bas de page. **Le code formateur est dans le fichier `code formateur.txt`** (de ce dossier, jamais publié) ;
le site ne contient que son empreinte SHA-256. Pour en choisir un autre : double-clic sur **`Changer le code formateur.bat`**, puis publier.

- **📊 Suivi des élèves** : une ligne par élève (classe, avancement sur 115 questions, taux de réussite, aides lues) et une colonne par
  thème avec la note /20 et le nombre de questions faites. Filtre par classe, ligne de moyenne, clic sur un nom pour le détail.
  Boutons : importer des suivis (.csv), exporter tout (Excel), effacer les données du poste.
- **🔑 Codes d'accès** : le formateur crée un code par classe ou par session (date de fin facultative), clique sur « Copier le contenu »,
  puis double-clique sur `Publier sur GitHub.bat`. Le site ne contient que des empreintes. **Aucun code en ligne = accès libre** (état actuel).
- **Envoi automatique vers Google Sheets** (facultatif) : voir `GUIDE_GOOGLE_SHEETS.md`. Sans cela, les élèves téléchargent leur suivi
  (CSV) et le formateur l'importe.

## Contenu du dossier

| | |
|---|---|
| `index.html` | page unique |
| `css/style.css` | mise en forme (adaptée au téléphone, thème sombre automatique) |
| `js/app.js` | moteur : connexion, séries, suivi, cours, espace formateur, codes d'accès, envoi Google |
| `js/questions.js` | **les 115 questions** (généré) |
| `js/acces.js` | codes d'accès (empreintes). Liste vide = accès libre |
| `js/sync.js` | adresse du script Google. Vide = pas d'envoi automatique |
| `images/` | illustrations des questions (`Qnnn.png`) et images d'aide (`aide/S71Bn.webp`) |
| `fonds/`, `assets/` | fonds de fenêtres et éléments graphiques de l'application d'origine |
| `ressources/` | le PDF « Ouvrage de topographie » |
| `outils/` | `build_questions.py`, `build_aide.py`, `google_sheet.gs`, `publier.ps1`, `changer_code_formateur.ps1` |
| `Lancer BaseGOS71 WEB.bat` | ouvre le site en local (http://localhost:8790) |
| `Publier sur GitHub.bat` | publie le site (voir « Mise en ligne ») |

## Mettre à jour les questions ou le cours

Sources lues par défaut : `D:\LMBF\TEST WINDEV\BASEGOS71\Creation\Refonte\questions.txt` (+ `Images\`), `...\Refonte\Aides\` et
`...\Creation\BASEGOS72026.pptx` (autre emplacement : variable d'environnement `BASEGOS71_CREATION` = dossier `Creation`). Python 3 avec Pillow.

| Quand | Commande (depuis ce dossier) |
|---|---|
| `questions.txt` a changé (texte, bonne réponse, colonne Aide…) | `python outils\build_questions.py` |
| Les images `Aides\S71Bn.png` ont changé | `python outils\build_aide.py` |

Les thèmes (suivi par thème) sont définis par plages de numéros de questions dans `outils/build_questions.py` (liste `THEMES`). Après une régénération, augmenter les numéros `?v=` des fichiers dans `index.html`.
**Attention** : le suivi déjà enregistré par les élèves est lié au numéro de question.

## Mise en ligne (à faire une fois, elle n'est pas faite)

Rien n'a été publié : le site n'existe pour l'instant que dans ce dossier.

1. Créer un dépôt GitHub public, par exemple `basegos71`.
2. Dans ce dossier : `git init`, `git add -A`, `git commit -m "BaseGOS71 WEB"`, puis `git remote add origin …` et `git push -u origin main`.
3. Dépôt > **Settings > Pages** > *Deploy from a branch* > `main` / `/ (root)`.
4. Adapter `$SITE` et `$DEPOT_GH` en tête de `outils/publier.ps1` (et `URL_ACCES` dans `outils/google_sheet.gs` si vous branchez Google).
5. Ensuite : codes d'accès créés dans l'espace formateur, **📋 Copier le contenu**, puis `Publier sur GitHub.bat`.

Les images pèsent ≈ 12 Mo. Les fichiers `code formateur.txt`, `cle de lecture.txt` et `outils/google_sheet_PRET.gs` sont exclus de git (`.gitignore`).
Pour tester en local : `Lancer BaseGOS71 WEB.bat`.

## À savoir

- **Un élève = un appareil.** Le suivi détaillé (question par question) est stocké sur l'appareil de l'élève. S'il travaille sur deux appareils,
  la feuille Google garde le résumé le plus récent, pas la somme des deux.
- **Les données de l'élève restent sur son appareil** tant que l'envoi Google n'est pas branché ; vider les données du navigateur les efface.
- **Le code formateur et les codes d'accès sont une barrière légère**, pas une sécurité forte : tout le site est public, les codes ne protègent
  que l'accès « normal » et l'envoi des résultats.
- **Données personnelles** (nom, prénom, classe) : vérifier ce que votre établissement autorise (RGPD) ; pour des mineurs, vous pouvez
  demander des initiales ou un pseudonyme.
- **Mise à jour du 19/12/2026** : les questions 114 et 115 (diapositives 112 et 113 du PowerPoint 2026) sont incluses, ainsi que les libellés corrigés
  des questions 78 (symboles α β γ, bonne réponse « 200 gon ») et 86 (formule Dh = √(Di² − ΔH²)) ; `Import_Questions_MAJ_20261219.csv` les marquait « A CONFIRMER » :
  le site reprend la bonne réponse de `questions.txt`, à vérifier une dernière fois.
