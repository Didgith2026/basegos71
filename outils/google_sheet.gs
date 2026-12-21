/**
 * BaseGOTOPO WEB - réception du suivi des élèves dans Google Sheets.
 * À coller dans Extensions > Apps Script d'une feuille Google (voir GUIDE_GOOGLE_SHEETS.md), puis
 * Déployer > Nouveau déploiement > Application Web (exécuter en tant que : moi ; accès : tout le monde).
 *
 * Ce que fait le script :
 *  - doPost {action:"envoi", code, lignes}  : un élève envoie ses résultats. Le script vérifie le CODE D'ACCÈS
 *    (il relit la liste des empreintes publiée sur le site, comme le fait le site lui-même) : sans code valable,
 *    rien n'est écrit. Une ligne = un élève + un thème de la formation ; un nouvel envoi remplace l'ancien s'il est plus récent.
 *  - doPost {action:"lire", cle}            : le formateur relit tous les résultats (protégé par CLE_LECTURE).
 *  - doGet                                  : simple test (affiche « BaseGOS71 prêt »).
 */

// ===== À MODIFIER =====
// Choisissez un mot de passe long (ex. 20 caractères). Vous le taperez une fois dans l'Espace formateur.
const CLE_LECTURE = "CHANGEZ-MOI-par-un-mot-de-passe-long";
// ======================

// Adresse du fichier des codes d'accès sur le site publié (à adapter à votre adresse GitHub Pages)
const URL_ACCES = "https://didgith2026.github.io/basegos71/js/acces.js";
const NOM_FEUILLE = "Résultats";
const FUSEAU = "Europe/Paris";
// Mêmes colonnes que l'export CSV du site, plus la date de réception.
const ENTETE = ["Nom", "Prénom", "Classe", "Code", "Thème", "Questions", "Faites", "Justes", "Erreurs",
  "Note /20", "Séries", "Aides lues", "Date", "Établissement", "Reçu le"];
const NB_COL = 14;          // colonnes envoyées par le site (la 15e est ajoutée ici)
const MAX_LIGNES = 60;      // par envoi
const MAX_TEXTE = 80;       // longueur maximale d'un champ texte

function doGet() {
  return json({ ok: true, message: "BaseGOS71 prêt" });
}

function doPost(e) {
  let corps;
  try { corps = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, erreur: "format" }); }
  if (corps.action === "lire") return lire(corps);
  if (corps.action === "envoi") return envoi(corps);
  return json({ ok: false, erreur: "action" });
}

// ---------- lecture par le formateur ----------
function lire(corps) {
  if (String(corps.cle || "") !== CLE_LECTURE || CLE_LECTURE.indexOf("CHANGEZ-MOI") === 0) {
    Utilities.sleep(1500);   // ralentit les essais au hasard
    return json({ ok: false, erreur: "cle" });
  }
  const f = feuille();
  const n = f.getLastRow();
  const valeurs = n > 1 ? f.getRange(2, 1, n - 1, NB_COL).getValues() : [];
  const lignes = [ENTETE.slice(0, NB_COL)].concat(valeurs.map(function (l) { return l.map(texte); }));
  return json({ ok: true, lignes: lignes });
}

// ---------- envoi par un élève ----------
function envoi(corps) {
  if (!codeValide(corps.code)) return json({ ok: false, erreur: "code" });
  const lignes = corps.lignes;
  if (!Array.isArray(lignes) || !lignes.length || lignes.length > MAX_LIGNES) return json({ ok: false, erreur: "lignes" });
  const propres = [];
  for (let i = 0; i < lignes.length; i++) {
    const l = lignes[i];
    if (!Array.isArray(l) || l.length !== NB_COL) return json({ ok: false, erreur: "colonnes" });
    propres.push(l.map(nettoie));
    if (!propres[i][0] || !propres[i][3]) return json({ ok: false, erreur: "vide" });
  }
  const verrou = LockService.getScriptLock();
  verrou.waitLock(20000);
  try {
    const f = feuille();
    const n = f.getLastRow();
    const index = {};
    if (n > 1) {
      f.getRange(2, 1, n - 1, NB_COL).getValues().forEach(function (v, k) { index[cle(v)] = { ligne: k + 2, date: texte(v[12]) }; });
    }
    const recu = Utilities.formatDate(new Date(), FUSEAU, "yyyy-MM-dd HH:mm:ss");
    let ecrites = 0;
    propres.forEach(function (l) {
      const k = cle(l), ancien = index[k];
      const ligne = l.concat([recu]);
      if (ancien) {
        if (texte(l[12]) >= ancien.date) { f.getRange(ancien.ligne, 1, 1, NB_COL + 1).setValues([ligne]); ecrites++; }
      } else {
        f.appendRow(ligne);
        index[k] = { ligne: f.getLastRow(), date: texte(l[12]) };
        ecrites++;
      }
    });
    return json({ ok: true, ecrites: ecrites });
  } finally {
    verrou.releaseLock();
  }
}

// ---------- outils ----------
function feuille() {
  const classeur = SpreadsheetApp.getActiveSpreadsheet();
  let f = classeur.getSheetByName(NOM_FEUILLE);
  if (!f) {
    f = classeur.insertSheet(NOM_FEUILLE);
    f.getRange("A:O").setNumberFormat("@");            // texte brut : Sheets ne transforme pas les dates en dates
    f.getRange(1, 1, 1, ENTETE.length).setValues([ENTETE]).setFontWeight("bold");
    f.setFrozenRows(1);
  }
  return f;
}
function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function texte(v) {
  return v instanceof Date ? Utilities.formatDate(v, FUSEAU, "yyyy-MM-dd HH:mm") : String(v == null ? "" : v);
}
// Champ envoyé par le site : texte court, sans formule (un texte commençant par = + - @ serait exécuté par Sheets).
function nettoie(v) {
  if (typeof v === "number") return isFinite(v) ? v : 0;
  let s = String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().substring(0, MAX_TEXTE);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}
function sansAccent(s) {
  return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}
// identifiant d'une ligne : nom | prénom | classe | code du thème
function cle(l) {
  return [l[0], l[1], l[2], l[3]].map(function (x) { return sansAccent(texte(x)); }).join("|");
}

// ---------- vérification du code d'accès (même méthode que le site) ----------
function empreinte(code) {
  const norm = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const oct = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, "BASEGOS71-ACCES|" + norm, Utilities.Charset.UTF_8);
  return oct.map(function (b) { return ("0" + (b < 0 ? b + 256 : b).toString(16)).slice(-2); }).join("");
}
function codesEnLigne() {
  const cache = CacheService.getScriptCache();
  const memo = cache.get("codes");
  if (memo) return JSON.parse(memo);
  const txt = UrlFetchApp.fetch(URL_ACCES + "?t=" + Date.now(), { muteHttpExceptions: true }).getContentText();
  const codes = [];
  const re = /\{\s*h:\s*"([0-9a-f]{64})"\s*,\s*groupe:\s*"((?:[^"\\]|\\.)*)"\s*,\s*fin:\s*"((?:[^"\\]|\\.)*)"/g;
  let m;
  while ((m = re.exec(txt))) codes.push({ h: m[1], fin: m[3] });
  if (!/window\.ACCES\s*=/.test(txt)) throw new Error("liste des codes illisible");
  cache.put("codes", JSON.stringify(codes), 300);    // relue toutes les 5 minutes au plus
  return codes;
}
function codeValide(code) {
  const codes = codesEnLigne();
  if (!codes.length) return true;                    // aucun code en ligne : accès libre, comme sur le site
  const h = empreinte(code), aujourdhui = Utilities.formatDate(new Date(), FUSEAU, "yyyy-MM-dd");
  return codes.some(function (c) { return c.h === h && (!c.fin || c.fin >= aujourdhui); });
}

// À lancer une fois à la main (▶) pour autoriser le script et vérifier qu'il lit bien les codes du site.
function tester() {
  Logger.log("Codes lus sur le site : " + codesEnLigne().length);
  Logger.log("Feuille : " + feuille().getName());
}
