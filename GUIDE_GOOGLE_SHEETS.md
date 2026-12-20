# Récupérer les résultats des élèves dans Google Sheets

Une fois en place : chaque élève voit ses résultats partir tout seuls vers **votre** feuille Google, et le
**Récapitulatif des élèves** de l'Espace formateur les affiche, quel que soit l'appareil de l'élève.
Sans cette mise en place, le site fonctionne comme avant (bilans CSV à importer).

Durée : environ 15 minutes, une seule fois. Il faut un compte Google.

## 1. Créer la feuille et le script

1. Sur https://sheets.google.com, créez une feuille vide, nommée par exemple **BaseGOS71 suivi**.
2. Menu **Extensions > Apps Script**.
3. Supprimez le code d'exemple, puis collez **tout le contenu** du fichier `outils/google_sheet.gs`.
4. Ligne `const CLE_LECTURE = "..."` : remplacez le texte par **un mot de passe long** de votre choix (20 caractères
   ou plus). C'est la clé que vous taperez une fois dans l'Espace formateur. **Tant que vous ne la changez pas, la
   lecture est refusée.** Ne la communiquez pas aux élèves.
5. Cliquez sur l'icône 💾 (Enregistrer).

## 2. Autoriser le script

1. Dans la barre du haut, choisissez la fonction **tester**, puis cliquez sur **▶ Exécuter**.
2. Google demande l'autorisation : **Examiner les autorisations**, choisissez votre compte. Si un écran dit
   « Google n'a pas validé cette application » : **Paramètres avancés**, puis **Accéder à … (non sécurisé)**, puis
   **Autoriser**. (C'est votre propre script : il n'a accès qu'à cette feuille et à internet pour lire la liste des
   codes du site.)
3. Dans le journal d'exécution, vous devez lire « Codes lus sur le site : N » et « Feuille : Résultats ».

## 3. Publier le script

1. **Déployer > Nouveau déploiement**, puis la roue ⚙ à côté de « Sélectionner le type » : **Application Web**.
2. **Exécuter en tant que : Moi.** **Qui a accès : Tout le monde.**
   (Les élèves n'ont pas de compte Google : l'adresse doit être joignable par tous. Le script, lui, n'accepte un
   envoi qu'avec un **code d'accès valable** de votre liste.)
3. **Déployer**, puis copiez l'**URL de l'application Web** (elle se termine par `/exec`).
4. Collez-la dans le navigateur : vous devez voir `{"ok":true,"message":"BaseGOS71 prêt"}`.

## 4. Brancher le site

1. Ouvrez `js/sync.js` et collez l'adresse entre les guillemets : `url: "https://script.google.com/macros/s/…/exec",`
2. Double-cliquez sur **`Publier sur GitHub.bat`** (liste, **O**, attente du « ✔ EN LIGNE ET VÉRIFIÉ »).

## 5. Vérifier

1. Sur le site, faites quelques questions comme élève (avec un code d'accès valable) : sur le tableau de bord, on lit
   « ☁ Ton suivi est envoyé au formateur ✔ ». Une ligne apparaît dans l'onglet **Résultats** de la feuille.
2. Espace formateur : le récapitulatif demande la **clé de lecture** (la valeur de `CLE_LECTURE`) à la première
   ouverture, puis la retient sur ce navigateur. Bouton **☁ Recharger** pour actualiser, **🔑 clé** pour la changer.

## À savoir

- **Si vous modifiez le script** plus tard : **Déployer > Gérer les déploiements > ✏ > Version : Nouvelle version**
  (sinon l'ancienne version reste en ligne). L'adresse ne change pas.
- **Les élèves doivent retaper leur code d'accès une fois** après l'activation : le site doit le conserver pour
  prouver au script qu'il est valable. Ensuite, plus rien à faire.
- **Rien ne se perd** : si l'élève n'a pas de réseau ou si Google est en panne, les thèmes non envoyés
  (« ☁ N résultat(s) pas encore envoyé(s) ») repartent automatiquement toutes les minutes, et à chaque connexion.
  Les résultats déjà faits **avant** l'activation sont envoyés à la première connexion de l'élève.
- **Un nouvel envoi remplace l'ancien** pour le même élève et le même thème (jamais de doublon) ; un envoi plus
  ancien que celui déjà reçu est ignoré.
- **Retirer un code** dans l'Espace formateur empêche aussi les envois faits avec ce code (le script relit la liste
  des codes toutes les 5 minutes).
- **Données personnelles** : la feuille contient les noms, prénoms, classes et résultats des élèves, chez Google.
  Elle n'est visible que de votre compte (ne la partagez qu'avec des personnes autorisées). Les élèves sont
  prévenus sur l'écran « Identification ». Vérifiez ce que votre établissement autorise (RGPD) ; pour les mineurs,
  vous pouvez demander des pseudonymes ou des initiales à la place du nom.
- **Protection** : l'adresse du script est publique mais exige un code d'accès valable ; ce n'est pas une
  sécurité forte (quelqu'un qui connaît un code valable pourrait envoyer de faux résultats). Pour couper l'envoi :
  videz `url` dans `js/sync.js` et republiez, ou retirez tous les codes.
