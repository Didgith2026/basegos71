/* BaseGOS71 WEB — formation « Implantation et tracé » (S.7.1) avec accès des élèves et suivi de la formation.
 *
 * Reprend le fonctionnement de la version web de Testwin03 (TESTWEB) : accueil, code d'accès donné par le
 * formateur, identification, bilan de l'élève, espace formateur (récapitulatif, codes d'accès, import / export CSV)
 * et envoi automatique des résultats vers Google Sheets.
 *
 * Reprend les règles de la fenêtre WinDev FEN_Question (BaseGOS71) :
 *  - bonne réponse : +1 bonne réponse, la question est terminée ;
 *  - mauvaise réponse : +1 erreur, le bouton est barré ; quand il ne reste plus que la bonne réponse,
 *    elle est affichée et la question est terminée SANS point ;
 *  - le bouton « Aide » ouvre la page de cours indiquée dans la colonne Aide de questions.txt.
 *
 * Suivi : pour chaque élève et chaque question, le site retient si elle a été faite, si la dernière réponse était
 * juste et combien d'erreurs ont été commises ; il retient aussi les pages de cours consultées.
 * Par thème : Faites, Justes, Erreurs, Note /20 (= Justes ÷ Faites × 20), Aides lues, Date de dernière activité.
 */
(() => {
  "use strict";

  const QUESTIONS = window.QUESTIONS || [];
  const THEMES = window.THEMES || [];
  const SYNC = window.SYNC || {};          // js/sync.js : adresse du script Google (vide = pas d'envoi des résultats)
  const ACCES = window.ACCES || null;      // js/acces.js : empreintes des codes d'accès (liste vide = accès libre)
  const LETTRES = ["A", "B", "C"];

  const P = "basegos71.";
  const CLE_ELEVES = P + "eleves";         // tous les élèves connus sur cet appareil et leur suivi
  const CLE_COURANT = P + "eleve";         // élève actuellement identifié
  const CLE_SERIE = P + "serie.";          // série de questions en cours (une par élève)
  const CLE_ACCES = P + "acces";           // code d'accès validé sur cet appareil
  const CLE_CODES = P + "codes";           // brouillon du formateur : codes à publier / à retirer
  const CLE_LECTURE = P + "cle";           // clé de lecture du script Google, retenue sur le poste du formateur
  const CLE_FORMATEUR = P + "formateur";   // session de l'espace formateur (fermée avec l'onglet)

  // Code de l'espace formateur : seule son empreinte SHA-256 est écrite ici, le code lui-même n'apparaît nulle part.
  // Pour en choisir un autre : double-clic sur « Changer le code formateur.bat » (voir README.md).
  const EMPREINTE_CODE = "d6daa6cf98e1722bd0aaa04d9526cc6e0970456aa447eb6ecc1c85d2498ffbed";
  // Seuils de couleur des notes /20 dans les tableaux (à ajuster si besoin)
  const SEUIL_BON = 14, SEUIL_MOYEN = 10;

  /* ======================================================================
     Outils
     ====================================================================== */

  const $ = (s, r = document) => r.querySelector(s);

  function h(tag, attrs, ...enfants) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k of Object.keys(attrs)) {
        const v = attrs[k];
        if (v === false || v === null || v === undefined) continue;
        if (k === "class") el.className = v;
        else if (k === "text") el.textContent = v;
        else if (k === "html") el.innerHTML = v;
        else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? "" : v);
      }
    }
    for (const c of enfants) {
      if (c === null || c === undefined || c === false) continue;
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return el;
  }

  const melanger = (tab) => {
    const a = tab.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const pluriel = (n, mot) => n + " " + mot + (n > 1 ? "s" : "");
  const norm = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const echappe = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const sansAccent = (s) => norm(s).trim().replace(/\s+/g, " ");
  const majuscule = (s) => s.trim().toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase());
  const fmtNote = (n) => String(n).replace(".", ",");
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  function icone(nom) {
    const chemins = {
      livre: "M4 5.5C4 4.7 4.7 4 5.5 4H11v15H5.5C4.7 19 4 18.3 4 17.5v-12zM20 5.5c0-.8-.7-1.5-1.5-1.5H13v15h5.5c.8 0 1.5-.7 1.5-1.5v-12z",
      loupe: "M10.5 3a7.5 7.5 0 105.2 12.9l4.2 4.2 1.4-1.4-4.2-4.2A7.5 7.5 0 0010.5 3zm0 2a5.5 5.5 0 110 11 5.5 5.5 0 010-11z",
      fermer: "M5.3 4l6.7 6.7L18.7 4 20 5.3 13.3 12 20 18.7 18.7 20 12 13.3 5.3 20 4 18.7 10.7 12 4 5.3z",
    };
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "20");
    svg.setAttribute("height", "20");
    svg.setAttribute("aria-hidden", "true");
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", chemins[nom]);
    p.setAttribute("fill", "currentColor");
    svg.appendChild(p);
    return svg;
  }

  // SHA-256 en JavaScript pur (fonctionne aussi en ouvrant index.html depuis une clé USB)
  function sha256(texte) {
    const K = [], H = [];
    const premier = (n) => { for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return true; };
    for (let n = 2, i = 0; i < 64; n++) if (premier(n)) {
      if (i < 8) H[i] = (Math.pow(n, 1 / 2) * 2 ** 32) | 0;
      K[i++] = (Math.pow(n, 1 / 3) * 2 ** 32) | 0;
    }
    const o = Array.from(new TextEncoder().encode(texte));
    const l = o.length * 8;
    o.push(0x80);
    while (o.length % 64 !== 56) o.push(0);
    for (let s = 56; s >= 0; s -= 8) o.push(s >= 32 ? 0 : (l >>> s) & 255);
    const r = (x, n) => (x >>> n) | (x << (32 - n));
    for (let i = 0; i < o.length; i += 64) {
      const w = [];
      for (let t = 0; t < 64; t++) {
        if (t < 16) w[t] = (o[i + 4 * t] << 24) | (o[i + 4 * t + 1] << 16) | (o[i + 4 * t + 2] << 8) | o[i + 4 * t + 3];
        else {
          const s0 = r(w[t - 15], 7) ^ r(w[t - 15], 18) ^ (w[t - 15] >>> 3);
          const s1 = r(w[t - 2], 17) ^ r(w[t - 2], 19) ^ (w[t - 2] >>> 10);
          w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
        }
      }
      let [a, b, c, d, e, f, g, hh] = H;
      for (let t = 0; t < 64; t++) {
        const t1 = (hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + w[t]) | 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        [hh, g, f, e, d, c, b, a] = [g, f, e, (d + t1) | 0, c, b, a, (t1 + t2) | 0];
      }
      [a, b, c, d, e, f, g, hh].forEach((v, k) => { H[k] = (H[k] + v) | 0; });
    }
    return H.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
  }
  const codeFormateurOk = (saisie) => sha256(saisie.trim().toUpperCase()) === EMPREINTE_CODE;

  // Stockage dans le navigateur (localStorage)
  const lit = (cle, defaut) => { try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; } catch { return defaut; } };
  const ecrit = (cle, v) => {
    try {
      if (v === null || v === undefined) localStorage.removeItem(cle); else localStorage.setItem(cle, JSON.stringify(v));
    } catch { /* navigation privée ou stockage plein : l'appli reste utilisable */ }
  };

  const p2 = (n) => String(n).padStart(2, "0");
  const maintenant = () => {
    const d = new Date();
    return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
  };
  const aujourdhui = () => maintenant().slice(0, 10);
  const dateFr = (d) => (d ? d.replace(/^(\d{4})-(\d\d)-(\d\d).*$/, "$3/$2/$1") : "");
  const dateHeure = (d) => (d ? d.replace(/^(\d{4})-(\d\d)-(\d\d)(?: (\d\d:\d\d))?.*$/, (_, a, m, j, hm) => `${j}/${m}/${a}` + (hm ? " " + hm : "")) : "");
  const hms = (t) => new Date(t).toLocaleTimeString("fr-FR");
  const duree = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + " s" : Math.floor(s / 60) + " min " + p2(s % 60) + " s"; };

  /* ======================================================================
     Données : thèmes, questions, cours
     ====================================================================== */

  const parId = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));
  const codeDe = (i) => "T" + p2(i + 1);                                  // thème 0 -> T01
  const LISTE = THEMES.map((titre, i) => ({ i, titre, code: codeDe(i), nb: QUESTIONS.filter((q) => q.theme === i).length }))
    .filter((t) => t.nb);
  const parCode = Object.fromEntries(LISTE.map((t) => [t.code, t]));

  // Aides : la colonne Aide de questions.txt (S71B9 -> 9) donne l'image images/aide/S71B9.webp
  const aidesDuTheme = (i) => [...new Set(QUESTIONS.filter((q) => q.theme === i && q.aide).map((q) => q.aide))];
  const themesDeAide = (n) => [...new Set(QUESTIONS.filter((q) => q.aide === n).map((q) => q.theme))];
  const NB_AIDES = new Set(QUESTIONS.filter((q) => q.aide).map((q) => q.aide)).size;

  /* ======================================================================
     Élèves et suivi, enregistrés dans le navigateur
     ======================================================================
     eleve = { nom, prenom, classe, etab, vu,
               q: { idQuestion: { n: nb de fois faite, ok: dernière réponse juste (1/0), p: du premier coup (1/0),
                                  e: erreurs cumulées, d: date } },
               cours: { idPage: date }, s: { codeTheme: séries terminées }, hist: [ séries terminées ],
               resultats: { codeTheme: { faites, vert, jaune, note, essais, cours, date, sync } } }
     « resultats » est le résumé par thème : c'est lui que l'on affiche, exporte et envoie au formateur. */

  const eleves = () => lit(CLE_ELEVES, {});
  const idEleve = (nom, prenom, classe) => [nom, prenom, classe].map(sansAccent).join("|");
  const nomComplet = (e) => `${e.prenom} ${e.nom}${e.classe ? " (" + e.classe + ")" : ""}`;
  let courant = lit(CLE_COURANT, null);
  const eleveCourant = () => (courant && eleves()[courant]) || null;
  const classeNote = (n) => (n >= SEUIL_BON ? "c0" : n >= SEUIL_MOYEN ? "c1" : "c3");

  // Modifie l'élève courant et l'enregistre
  function majEleve(fn) {
    const tous = eleves();
    const e = tous[courant];
    if (!e) return null;
    fn(e);
    ecrit(CLE_ELEVES, tous);
    return e;
  }

  function calculeTheme(e, t) {
    let faites = 0, vert = 0, jaune = 0;
    QUESTIONS.forEach((q) => {
      if (q.theme !== t.i) return;
      const s = e.q && e.q[q.id];
      if (s && s.n) { faites++; if (s.ok) vert++; jaune += s.e || 0; }
    });
    const cours = aidesDuTheme(t.i).filter((n) => e.cours && e.cours[n]).length;
    return { faites, vert, jaune, note: faites ? Math.round((vert / faites) * 200) / 10 : 0, essais: (e.s && e.s[t.code]) || 0, cours };
  }
  // Recalcule le résumé des thèmes touchés (la date change : le résumé sera renvoyé au formateur)
  function recalcule(e, themes) {
    e.resultats = e.resultats || {};
    for (const i of themes) {
      const t = LISTE.find((x) => x.i === i);
      if (!t) continue;
      const c = calculeTheme(e, t);
      if (!c.faites && !c.cours && !c.essais) { delete e.resultats[t.code]; continue; }
      e.resultats[t.code] = Object.assign(e.resultats[t.code] || {}, c, { date: maintenant() });
    }
  }
  const resumeEleve = (e) => {
    let faites = 0, vert = 0, jaune = 0, cours = 0, date = "";
    for (const t of LISTE) {
      const r = e.resultats && e.resultats[t.code];
      if (!r) continue;
      faites += r.faites || 0; vert += r.vert || 0; jaune += r.jaune || 0; cours += r.cours || 0;
      if ((r.date || "") > date) date = r.date;
    }
    return { faites, vert, jaune, cours, date, note: faites ? Math.round((vert / faites) * 200) / 10 : 0 };
  };

  function enregistreQuestion(q, r) {
    majEleve((e) => {
      e.q = e.q || {};
      const s = e.q[q.id] || (e.q[q.id] = { n: 0, ok: 0, p: 0, e: 0 });
      s.n++;
      s.ok = r.ok ? 1 : 0;
      s.p = r.ok && !r.err.length ? 1 : 0;
      s.e += r.err.length;
      s.d = maintenant();
      recalcule(e, [q.theme]);
    });
    planifieEnvoi();
  }
  function marqueAide(n) {
    const e0 = eleveCourant();
    if (!e0 || (e0.cours && e0.cours[n])) return;
    majEleve((e) => {
      e.cours = e.cours || {};
      e.cours[n] = maintenant();
      recalcule(e, themesDeAide(n));
    });
    planifieEnvoi();
  }
  function termineSerie(etat) {
    const themes = [...new Set(etat.ids.map((id) => parId[id].theme))];
    const t = totaux(etat);
    const parfaites = etat.ids.filter((id) => { const r = etat.res[id]; return r && r.ok && !r.err.length; }).length;
    majEleve((e) => {
      e.s = e.s || {};
      themes.forEach((i) => { e.s[codeDe(i)] = (e.s[codeDe(i)] || 0) + 1; });
      e.hist = e.hist || [];
      e.hist.unshift({ d: maintenant(), nom: etat.nom || "Série", n: etat.ids.length, ok: t.ok, ko: t.ko, pf: parfaites });
      e.hist = e.hist.slice(0, 40);
      recalcule(e, themes);
    });
    planifieEnvoi(true);
  }

  /* ======================================================================
     Code d'accès aux tests (créé et donné par le formateur)
     ======================================================================
     js/acces.js liste les codes valables sous forme d'empreintes SHA-256 : { h, groupe, fin }.
     Liste vide = accès libre. Le formateur gère la liste dans « Espace formateur > Codes d'accès ». */

  const codesPublies = () => (ACCES && Array.isArray(ACCES.codes) ? ACCES.codes : []);
  const normCode = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const empreinteCode = (s) => sha256("BASEGOS71-ACCES|" + normCode(s));
  const expire = (c) => !!c.fin && c.fin < aujourdhui();       // valable jusqu'à la fin du jour indiqué
  const accesLibre = () => !!ACCES && codesPublies().length === 0;
  const syncActive = () => !!SYNC.url;
  // Le code retenu sur cet appareil est-il toujours en ligne et valable ? (sinon le formateur l'a retiré ou il a expiré)
  function accesValide() {
    const m = lit(CLE_ACCES, null);
    const c = m && codesPublies().find((x) => x.h === m.h);
    // l'envoi des résultats prouve le code au script Google : un appareil qui n'a gardé que l'empreinte le retape une fois
    if (c && syncActive() && !m.c) return null;
    return c && !expire(c) ? c : null;
  }
  const accesOk = () => accesLibre() || !!accesValide();
  const groupeAcces = () => (accesValide() || {}).groupe || "";

  /* ======================================================================
     Envoi des résultats au formateur (Google Sheets)
     ======================================================================
     Chaque résumé de thème porte « sync » = la date de son dernier envoi réussi. Ce qui n'a pas été envoyé
     (pas de réseau, script en panne, code refusé…) est simplement renvoyé plus tard : rien ne se perd.
     Le script remplace la ligne déjà reçue (même élève, même thème) : renvoyer deux fois ne crée pas de doublon. */

  let envoiEnCours = false, erreurEnvoi = "", dernierEnvoi = 0, minuteurEnvoi = 0;
  const aEnvoyer = (e) => LISTE.filter((t) => { const r = e.resultats && e.resultats[t.code]; return r && r.sync !== r.date; });
  async function postSync(corps) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 25000);
    try {
      const r = await fetch(SYNC.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(corps), signal: ctl.signal });
      return await r.json();
    } finally { clearTimeout(t); }
  }
  const messageErreur = (err) => {
    const m = (err && err.message) || "";
    if (err && err.name === "AbortError") return "serveur trop lent";
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return "pas de connexion";
    return { code: "code d'accès refusé", format: "format refusé", lignes: "format refusé", colonnes: "format refusé", vide: "format refusé" }[m] || m || "échec";
  };
  function majEtatEnvoi() {
    document.querySelectorAll(".sync-etat").forEach((el) => {
      if (!syncActive()) { el.hidden = true; return; }
      const e = eleveCourant(), n = e ? aEnvoyer(e).length : 0;
      el.hidden = false;
      el.className = "sync-etat " + (erreurEnvoi ? "ko" : envoiEnCours || n ? "cours" : "ok");
      el.textContent = envoiEnCours ? "☁ Envoi de ton suivi au formateur…"
        : erreurEnvoi ? `☁ ${pluriel(n, "thème")} pas encore envoyé(s) : ${erreurEnvoi}. Nouvel essai automatique.`
        : n ? `☁ ${pluriel(n, "thème")} à envoyer…`
        : dernierEnvoi ? "☁ Ton suivi est envoyé au formateur ✔" : "☁ Ton suivi sera envoyé au formateur";
    });
  }
  function planifieEnvoi(vite) {
    majEtatEnvoi();
    if (!syncActive()) return;
    clearTimeout(minuteurEnvoi);
    minuteurEnvoi = setTimeout(envoieResultats, vite ? 800 : 5000);
  }
  async function envoieResultats() {
    if (!syncActive() || envoiEnCours || !courant) return;
    const id = courant, e = eleves()[id];
    if (!e) return;
    const themes = aEnvoyer(e);
    if (!themes.length) { majEtatEnvoi(); return; }
    const acces = lit(CLE_ACCES, null);
    envoiEnCours = true; majEtatEnvoi();
    try {
      const reduit = { ...e, resultats: Object.fromEntries(themes.map((t) => [t.code, e.resultats[t.code]])) };
      const rep = await postSync({ action: "envoi", code: (acces && acces.c) || "", lignes: lignesEleve(reduit) });
      if (!rep || !rep.ok) throw new Error((rep && rep.erreur) || "réponse inattendue");
      const tous = eleves(), e2 = tous[id];
      if (e2) {
        themes.forEach((t) => { const r = e2.resultats[t.code]; if (r && r.date === e.resultats[t.code].date) r.sync = r.date; });
        ecrit(CLE_ELEVES, tous);
      }
      erreurEnvoi = ""; dernierEnvoi = Date.now();
    } catch (err) { erreurEnvoi = messageErreur(err); }
    envoiEnCours = false; majEtatEnvoi();
  }
  setInterval(envoieResultats, 60000);                    // renvoi automatique de ce qui n'est pas parti
  addEventListener("online", envoieResultats);

  /* ======================================================================
     Export / import CSV (ouvrable dans Excel)
     ====================================================================== */

  const COLONNES = ["Nom", "Prénom", "Classe", "Code", "Thème", "Questions", "Faites", "Justes", "Erreurs",
    "Note /20", "Séries", "Aides lues", "Date", "Établissement"];
  function lignesEleve(e) {
    return LISTE.filter((t) => e.resultats && e.resultats[t.code]).map((t) => {
      const r = e.resultats[t.code];
      return [e.nom, e.prenom, e.classe || "", t.code, t.titre, t.nb, r.faites || 0, r.vert || 0, r.jaune || 0,
        r.note || 0, r.essais || 0, r.cours || 0, r.date || "", e.etab || ""];
    });
  }
  function telechargeTexte(nomFichier, texte, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([texte], { type }));
    a.download = nomFichier.replace(/[^\w.-]+/g, "_");
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function telecharge(nomFichier, lignes) {
    // notes décimales avec une virgule : l'Excel français les lit alors comme des nombres (et non comme des dates)
    const cell = (v) => {
      const s = typeof v === "number" && !Number.isInteger(v) ? String(v).replace(".", ",") : String(v ?? "");
      return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const texte = "﻿" + [COLONNES, ...lignes].map((l) => l.map(cell).join(";")).join("\r\n");
    telechargeTexte(nomFichier, texte, "text/csv;charset=utf-8");
  }
  function lisCSV(texte) {
    texte = texte.replace(/^﻿/, "");
    const premiere = texte.split(/\r?\n/)[0];
    const sep = (premiere.match(/;/g) || []).length >= (premiere.match(/,/g) || []).length ? ";" : ",";
    const lignes = [];
    let ligne = [], champ = "", guill = false;
    for (let i = 0; i < texte.length; i++) {
      const c = texte[i];
      if (guill) {
        if (c === '"' && texte[i + 1] === '"') { champ += '"'; i++; } else if (c === '"') guill = false; else champ += c;
      } else if (c === '"') guill = true;
      else if (c === sep) { ligne.push(champ); champ = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && texte[i + 1] === "\n") i++;
        ligne.push(champ); lignes.push(ligne); ligne = []; champ = "";
      } else champ += c;
    }
    if (champ || ligne.length) { ligne.push(champ); lignes.push(ligne); }
    return lignes.filter((l) => l.some((c) => c.trim()));
  }
  const nombre = (s) => parseFloat(String(s ?? "").replace(",", "."));
  // Fusionne des lignes de bilan dans les élèves de ce poste (le résultat le plus récent l'emporte)
  function importe(lignes) {
    const tete = lignes.shift().map((x) => sansAccent(x));
    const col = (nom) => tete.indexOf(sansAccent(nom));
    const c = Object.fromEntries(COLONNES.map((n) => [n, col(n)]));
    if (c.Nom < 0 || c.Code < 0 || c.Erreurs < 0 || c["Note /20"] < 0) throw new Error("ce fichier n'est pas un suivi BaseGOS71");
    const tous = eleves();
    let n = 0;
    for (const l of lignes) {
      const nom = (l[c.Nom] || "").trim().toUpperCase(), prenom = majuscule(l[c["Prénom"]] || "");
      const classe = (l[c.Classe] || "").trim().toUpperCase(), code = (l[c.Code] || "").trim();
      if (!nom || !parCode[code]) continue;
      const id = idEleve(nom, prenom, classe);
      const e = tous[id] || (tous[id] = { nom, prenom, classe, resultats: {} });
      e.resultats = e.resultats || {};
      if (c["Établissement"] >= 0 && l[c["Établissement"]]) e.etab = l[c["Établissement"]].trim();
      const faites = +l[c.Faites] || 0, vert = +l[c.Justes] || 0, jaune = +l[c.Erreurs] || 0;
      const note = Number.isNaN(nombre(l[c["Note /20"]])) ? (faites ? Math.round((vert / faites) * 200) / 10 : 0) : nombre(l[c["Note /20"]]);
      const r = { faites, vert, jaune, note, essais: +l[c["Séries"]] || 0, cours: +l[c["Aides lues"]] || 0, date: (l[c.Date] || "").trim() };
      const ancien = e.resultats[code];
      if (!ancien || (r.date || "") >= (ancien.date || "")) { e.resultats[code] = r; n++; }
    }
    ecrit(CLE_ELEVES, tous);
    return n;
  }

  /* ======================================================================
     Série de questions : sauvegarde et totaux
     ====================================================================== */

  function chargeSerie() {
    if (!courant) return null;
    const s = lit(CLE_SERIE + courant, null);
    if (!s || !Array.isArray(s.ids)) return null;
    s.ids = s.ids.filter((id) => parId[id]);
    if (!s.ids.length) return null;
    s.res = s.res || {};
    return s;
  }
  function sauver() { if (courant) ecrit(CLE_SERIE + courant, etat); }
  const enCours = () => !!etat && !etat.fini;
  function totaux(s = etat) {
    let ok = 0, ko = 0;
    if (!s) return { ok, ko };
    s.ids.forEach((id) => {
      const r = s.res[id];
      if (!r) return;
      if (r.ok) ok++;
      ko += r.err.length;
    });
    return { ok, ko };
  }

  /* ======================================================================
     La scène : 1210 x 654 pixels, la taille d'une fenêtre de l'application WinDev d'origine.
     Les positions ci-dessous sont celles relevées dans BaseGOTOPOV28.exe (fenêtre BASEGO, BaseGO100…,
     FEN_QUESTION, FEN_AIDE, S71AFIN), à l'échelle 1.
     ====================================================================== */

  const scene = $("#scene");
  // Plein écran : la scène est étirée sur toute la fenêtre (le rapport 1210 x 654 est presque celui d'un écran 16:9)
  const ajuste = () => { scene.style.transform = `scale(${innerWidth / 1210}, ${innerHeight / 654})`; };
  addEventListener("resize", ajuste);
  ajuste();
  const bpe = $("#plein-ecran");
  if (bpe) {
    const actif = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const maj = () => { bpe.textContent = actif() ? "✕" : "⛶"; bpe.title = actif() ? "Quitter le plein écran" : "Plein écran"; };
    bpe.addEventListener("click", () => {
      const d = document.documentElement;
      if (actif()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else (d.requestFullscreen || d.webkitRequestFullscreen || (() => {})).call(d);
    });
    document.addEventListener("fullscreenchange", maj);
    document.addEventListener("webkitfullscreenchange", maj);
    if (!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)) bpe.hidden = true;   // ex. iPhone : pas d'API plein écran
    maj();
  }

  const CLE_ACCUEIL = P + "accueil";          // sessionStorage : page de démarrage déjà passée pendant cette visite
  const CLE_CHARTE = P + "charte";            // sessionStorage : charte acceptée pendant cette visite
  const CLE_INTRO = P + "intro";              // sessionStorage : écran « C8 » déjà vu pendant cette visite
  const BANDEAU = "C8 – Relever et implanter un ouvrage";
  let etat = null;                            // série de questions en cours
  let modifIdent = false;
  let ecranCourant = "";
  let pageClavier = null;
  const REPONSES_TOP = [180, 265, 350];       // position verticale des boutons A, B, C

  const fondQ = (src) => [h("div", { class: "blanc" }), h("img", { class: "fond", src, alt: "" })];
  const fondL = (src) => [h("img", { class: "fond-large", src, alt: "" })];
  const pos = (x, y, extra) => `left:${x}px;top:${y}px;` + (extra || "");
  function montre(nom, titre, ...enfants) {
    ecranCourant = nom;
    pageClavier = null;
    const sec = h("section", { class: "ecran", "data-ecran": nom }, ...enfants.flat().filter(Boolean));
    scene.textContent = "";
    scene.appendChild(sec);
    document.title = (titre ? titre + " · " : "") + "BaseGOS71";
    majEtatEnvoi();
    return sec;
  }
  const lettres = (mot) => h("div", { class: "lettres", style: `--t:${Math.min(64, Math.floor(480 / (mot.length * (mot.length > 9 ? 1.1 : 1.45))))}px;--i:${mot.length > 9 ? 1.1 : 1.45}` },
    ...mot.split("").map((c) => h("span", { text: c })));
  const pilule = (texte, x, y, onclick, opts = {}) => h("button", { class: "pilule", type: opts.submit ? "submit" : "button", form: opts.form,
    style: pos(x, y), disabled: opts.disabled, onclick }, texte);
  const barre = (cls, texte, onclick) => onclick
    ? h("button", { class: "barre " + cls, type: "button", onclick }, texte)
    : h("div", { class: "barre " + cls }, texte);
  function pied(suivi = true) {
    const e = eleveCourant();
    if (!e) return null;
    return h("div", { class: "pied" }, "👤 " + nomComplet(e) + " · ",
      h("button", { type: "button", onclick: changerEleve }, "Changer d'élève"),
      suivi ? " · " : null, suivi ? h("a", { href: "#/suivi" }, "Mon suivi") : null,
      h("span", { class: "sync-etat pied-sync", hidden: true }));
  }
  function changerEleve() {
    courant = null;
    ecrit(CLE_COURANT, null);
    etat = null;
    sessionStorage.removeItem(CLE_INTRO);
    sessionStorage.removeItem(CLE_CHARTE);       // un autre élève : identification puis charte
    route();
  }
  function zoom(src, alt) {
    const z = h("div", { id: "zoom", role: "dialog", "aria-label": "Image agrandie", onclick: () => z.remove() }, h("img", { src, alt: alt || "" }));
    scene.appendChild(z);
  }
  addEventListener("keydown", (e) => { if (e.key === "Escape") { const z = $("#zoom"); if (z) z.remove(); const d = $("#detail"); if (d) d.remove(); } });

  /* ---------- Page de démarrage (BASE0 : « GROS OEUVRE ») ---------- */

  function vueAccueil() {
    const entrer = () => { sessionStorage.setItem(CLE_ACCUEIL, "1"); route(); };
    montre("accueil", "", fondL("fonds/accueil.jpg"),
      pilule("ENTRER", 538, 607, entrer),
      h("a", { class: "discret", href: "#/formateur", style: pos(1010, 624) }, "🔒 Espace formateur"));
    pageClavier = (e) => { if (e.key === "Enter") { entrer(); e.preventDefault(); } };
    scene.querySelector(".pilule").focus({ preventScroll: true });
  }

  /* ---------- Charte ---------- */

  function vueCharte() {
    const coche = h("input", { type: "checkbox", id: "j-accepte" });
    const valider = pilule("VALIDER", 1062, 607, () => { sessionStorage.setItem(CLE_CHARTE, "1"); route(); }, { disabled: true });
    coche.addEventListener("change", () => { valider.disabled = !coche.checked; });
    montre("charte", "Charte", fondL("fonds/charte.jpg"),
      h("div", { class: "panneau charte-texte", style: pos(130, 112, "width:1040px;height:405px") },
        h("h2", { text: "Charte d'utilisation" }),
        h("ul", null,
          h("li", { text: "Cette application sert à m'entraîner : je réponds seul(e), sans aide extérieure." }),
          h("li", { text: "Je donne mon nom, mon prénom et ma classe pour que mon formateur puisse suivre ma progression." }),
          h("li", { text: "Mes résultats (questions faites, réponses justes, erreurs, aides consultées) sont enregistrés et transmis à mon formateur." }),
          h("li", { text: "Je ne communique pas le code d'accès qui m'a été donné." }),
          h("li", { text: "Je respecte les consignes de mon formateur." }))),
      h("label", { class: "accepte", style: pos(1050, 540) }, coche, "J'accepte"),
      pilule("RETOUR", 15, 607, changerEleve),
      valider);
  }
  // Quitter : retour à la page de démarrage (l'élève est déconnecté de cet appareil)
  function quitter() {
    courant = null;
    ecrit(CLE_COURANT, null);
    etat = null;
    sessionStorage.removeItem(CLE_ACCUEIL);
    sessionStorage.removeItem(CLE_CHARTE);
    sessionStorage.removeItem(CLE_INTRO);
    location.hash = "#/";
    route();
  }
  function vueAuRevoir() {
    sessionStorage.removeItem(CLE_ACCUEIL);
    sessionStorage.removeItem(CLE_CHARTE);
    sessionStorage.removeItem(CLE_INTRO);
    montre("revoir", "À bientôt", fondL("fonds/charte.jpg"),
      h("div", { class: "panneau", style: pos(330, 230, "width:560px;height:150px;text-align:center") },
        h("h2", { text: "À bientôt !" }), h("p", { class: "aide-txt", text: "Tu peux fermer cette page." })),
      pilule("RETOUR", 538, 400, route));
  }

  /* ---------- Code d'accès et identification ---------- */

  let echecsCode = 0, bloqueJusqua = 0;
  function vueAcces() {
    const err = h("p", { class: "erreur", role: "alert" }, ACCES ? "" : "Le fichier des codes d'accès est introuvable. Préviens ton formateur.");
    const champ = h("input", { id: "i-acces", maxlength: "30", autocapitalize: "characters", autocomplete: "off", spellcheck: "false", style: "text-transform:uppercase;letter-spacing:.12em;font-weight:700" });
    const form = h("form", { id: "f-acces", class: "formulaire", autocomplete: "off", onsubmit: (ev) => {
      ev.preventDefault();
      const attente = Math.ceil((bloqueJusqua - Date.now()) / 1000);
      if (attente > 0) { err.textContent = `Trop d'essais. Patiente ${attente} seconde(s).`; return; }
      const saisie = normCode(champ.value);
      if (!saisie) return;
      const hh = empreinteCode(saisie);
      const c = codesPublies().find((x) => x.h === hh);
      if (!c) {
        if (++echecsCode % 5 === 0) bloqueJusqua = Date.now() + 15000;
        err.textContent = "Code incorrect. Vérifie auprès de ton formateur.";
        return;
      }
      if (expire(c)) { err.textContent = `Ce code n'est plus valable (jusqu'au ${dateFr(c.fin)}). Demande un nouveau code à ton formateur.`; return; }
      echecsCode = 0;
      ecrit(CLE_ACCES, { h: hh, c: saisie });
      route();
    } }, h("label", null, "Code ", champ), err);
    montre("acces", "Code d'accès", fondL("fonds/vide.jpg"), lettres("ACCÈS"),
      h("div", { class: "panneau", style: pos(130, 112, "width:1040px;height:405px") },
        h("h2", { text: "Code d'accès" }),
        h("p", { class: "aide-txt", text: "Tape le code que ton formateur t'a donné pour accéder à l'application." }), form),
      pilule("RETOUR", 15, 607, () => { sessionStorage.removeItem(CLE_ACCUEIL); route(); }),
      pilule("VALIDER", 1062, 607, null, { submit: true, form: "f-acces" }));
    champ.focus();
  }

  function vueIdent(eleve) {
    modifIdent = !!eleve;
    const err = h("p", { class: "erreur", role: "alert" });
    const champ = (id, libelle, valeur, requis, facultatif, max, fige) => {
      const i = h("input", { id, maxlength: String(max || 40), required: requis, autocomplete: "off", readonly: fige });
      if (valeur) i.value = valeur;
      return [h("label", null, libelle, facultatif ? h("span", { class: "facultatif", text: " (facultatif)" }) : null, i), i];
    };
    const [lNom, iNom] = champ("i-nom", "Nom", eleve && eleve.nom, true, false, 40, !!eleve);
    const [lPre, iPre] = champ("i-prenom", "Prénom", eleve && eleve.prenom, true, false, 40, !!eleve);
    const [lCla, iCla] = champ("i-classe", "Classe ou groupe", eleve ? eleve.classe : groupeAcces(), false, true, 20, !!eleve);   // la classe vient du code d'accès (modifiable)
    const [lEta, iEta] = champ("i-etab", "Établissement", eleve && eleve.etab, false, true, 60);
    const form = h("form", { id: "f-ident", class: "formulaire", autocomplete: "off", onsubmit: (ev) => {
      ev.preventDefault();
      const nom = iNom.value.trim().toUpperCase(), prenom = majuscule(iPre.value);
      const classe = iCla.value.trim().toUpperCase(), etab = iEta.value.trim();
      if (!nom || !prenom) return;
      const id = idEleve(nom, prenom, classe);
      const tous = eleves();
      if (!tous[id]) tous[id] = { nom, prenom, classe, q: {}, cours: {}, s: {}, hist: [], resultats: {} };
      tous[id].etab = etab;
      ecrit(CLE_ELEVES, tous);
      connecte(id);
    } }, lNom, lPre, lCla, lEta, err);
    const tous = eleves();
    const ids = eleve ? [] : Object.keys(tous).sort((a, b) => (tous[b].vu || "").localeCompare(tous[a].vu || "")).slice(0, 10);
    const connus = ids.length ? h("div", { class: "connus" },
      h("p", { class: "aide-txt", text: "Déjà venu sur cet appareil ? Clique sur ton nom :" }),
      ...ids.map((id) => h("button", { class: "puce", type: "button", onclick: () => connecte(id) }, nomComplet(tous[id])))) : null;
    montre("ident", "Identification", fondL("fonds/vide.jpg"), lettres("IDENTIFICATION"),
      h("div", { class: "panneau", style: pos(128, 100, "width:1050px;height:440px") },
        h("h2", { text: modifIdent ? "Mon établissement" : "Identification" }),
        h("p", { class: "aide-txt", text: modifIdent ? "Nom, prénom et classe ne se modifient pas : ils identifient ton suivi." : "Ton suivi sera enregistré à ton nom." }),
        h("div", { style: "display:flex;gap:30px;align-items:flex-start" }, form, connus ? h("div", { style: "flex:1" }, connus) : null),
        syncActive() ? h("p", { class: "aide-txt", text: "☁ Ton suivi (nom, classe, questions faites, notes) est envoyé automatiquement à ton formateur." }) : null),
      pilule("RETOUR", 15, 607, () => { if (modifIdent) { location.hash = "#/suivi"; route(); } else { sessionStorage.removeItem(CLE_ACCUEIL); route(); } }),
      pilule("VALIDER", 1062, 607, null, { submit: true, form: "f-ident" }));
    iNom.focus();
  }
  function connecte(id) {
    const tous = eleves();
    tous[id].vu = maintenant();
    ecrit(CLE_ELEVES, tous);
    courant = id;
    ecrit(CLE_COURANT, id);
    etat = chargeSerie();
    if (modifIdent) { modifIdent = false; location.hash = "#/suivi"; route(); return; }
    location.hash = "#/";
    route();
    envoieResultats();             // renvoie ce qui n'était pas encore parti (résultats faits hors connexion)
  }

  /* ---------- Fenêtres C8 et menu ---------- */

  function compteurs() {
    const s = resumeEleve(eleveCourant());
    const ouvre = () => { location.hash = "#/suivi"; };
    return [
      h("button", { class: "cpt-gris", type: "button", title: "Questions faites · cliquer pour voir mon suivi", style: "", onclick: ouvre }, String(s.faites)),
      h("button", { class: "cpt-jaune", type: "button", title: "Erreurs · cliquer pour voir mon suivi", onclick: ouvre }, String(s.jaune)),
      h("button", { class: "cpt-vert", type: "button", title: "Bonnes réponses · cliquer pour voir mon suivi", onclick: ouvre }, String(s.vert)),
      h("img", { class: "mascotte-menu", src: "assets/mascotte_menu.png", alt: "" }),
    ];
  }
  // Fenêtres d'introduction : BaseGO100 (activités et tâches support), BaseGO101 (connaissances associées) ; BaseGO102 (critères d'évaluation) est le menu
  const INTRO_FONDS = ["fonds/menu.png", "fonds/c8_connaissances.png"];
  const etapeIntro = () => Number(sessionStorage.getItem(CLE_INTRO) || 0);
  function vueIntro(n) {
    const suite = () => { sessionStorage.setItem(CLE_INTRO, String(n + 1)); route(); };
    montre("intro", "C8", fondQ(INTRO_FONDS[n]), compteurs(),
      h("button", { class: "pilule petite", type: "button", style: pos(1056, 597), onclick: suite }, "SUIVANT"));
    pageClavier = (e) => { if (e.key === "Enter") { suite(); e.preventDefault(); } };
  }
  // Petite pastille du bandeau du bas (même format que SUIVANT) ; x = position, l = largeur
  const petite = (texte, x, l, onclick) => h("button", { class: "pilule petite", type: "button", style: pos(x, 597, `width:${l}px`), onclick }, texte);
  function vueMenu() {
    montre("menu", "Menu", fondQ("fonds/c8_criteres.png"), compteurs(),
      petite("DOSSIER RESSOURCE", 340, 150, () => { location.hash = "#/dossier"; }),
      petite("QUESTIONS À CHOIX MULTIPLE", 752, 184, lanceQcm),
      petite("QUITTER", 1056, 54, quitter), pied());
  }
  function lanceQcm() {
    if (enCours()) {
      const faites = etat.ids.filter((id) => etat.res[id] && etat.res[id].fait).length;
      if (confirm(`Une série est en cours (${faites} / ${etat.ids.length} questions).\n\nOK : reprendre cette série.\nAnnuler : commencer une nouvelle série.`)) { location.hash = "#/qcm"; route(); return; }
    }
    demarrer("all", true);
  }

  /* ---------- Dossier ressource (le PDF « Ouvrage de topographie ») ---------- */

  function vueDossier() {
    montre("dossier", "Dossier ressource", fondL("fonds/cours.png"),
      h("a", { class: "selectable", href: "ressources/Ouvrage-topo.pdf", target: "_blank", rel: "noopener", style: pos(96, 100, "display:flex;gap:6px;align-items:flex-start;width:130px;font:700 15px/1.1 Arial,sans-serif;color:#111;text-decoration:none") },
        h("img", { src: "assets/icone_dossier.png", alt: "", style: "width:32px;height:32px;object-fit:contain" }), "Ouvrage de topographie"),
      h("iframe", { class: "pdf", title: "Ouvrage de topographie", src: "ressources/Ouvrage-topo.pdf#view=FitH", style: pos(238, 106, "width:922px;height:470px") }),
      pilule("RETOUR", 1062, 607, () => { location.hash = "#/"; }));
  }

  /* ---------- Fenêtre de question (FEN_QUESTION) ---------- */

  function demarrer(theme, alea, idsImposes) {
    const ids = idsImposes || (() => {
      const l = QUESTIONS.filter((q) => theme === "all" || String(q.theme) === String(theme)).map((q) => q.id);
      return alea ? melanger(l) : l;
    })();
    const nom = idsImposes ? "Mes erreurs à revoir" : theme === "all" ? "Toutes les questions" : THEMES[Number(theme)];
    etat = { ids, idx: 0, res: {}, fini: false, theme, alea: !!alea, imposes: !!idsImposes, nom };
    sauver();
    if (location.hash === "#/qcm") route(); else location.hash = "#/qcm";
  }

  function vueQcm() {
    if (!etat) { location.hash = "#/"; return; }
    if (etat.fini || etat.idx >= etat.ids.length) { location.hash = "#/fin"; return; }
    const q = parId[etat.ids[etat.idx]];
    const r = etat.res[q.id] || (etat.res[q.id] = { err: [], ok: false, fait: false });
    const nb = etat.ids.length;

    const boutons = [], ronds = [];
    const reps = q.reponses.flatMap((t, i) => {
      const b = h("button", { class: "abc", type: "button", style: pos(1034, REPONSES_TOP[i]), "aria-label": "Réponse " + LETTRES[i], onclick: () => choisir(i) }, LETTRES[i]);
      const rond = h("img", { class: "rond", src: "assets/rond_vert.png", alt: "", hidden: true, style: pos(1116, REPONSES_TOP[i]) });
      boutons.push(b); ronds.push(rond);
      // « Donnez la lettre… » : la réponse est la lettre elle-même, inutile de la répéter à côté du bouton
      return [h("div", { class: "texte-rep", style: pos(573, REPONSES_TOP[i]) }, t === LETTRES[i] ? "" : t), b, rond];
    });
    const nbVert = h("div", { class: "nb", style: pos(59, 191) });
    const nbJaune = h("div", { class: "nb", style: pos(59, 264) });
    const suivant = h("button", { class: "suivant", type: "button", hidden: true, "aria-label": "Question suivante", onclick: suite },
      h("img", { src: "assets/coche0.png", alt: "" }), h("span", { text: "SUIVANT" }));
    const aide = q.aide ? h("button", { class: "bouton-aide", type: "button", title: "Besoin d'aide ?", "aria-label": "Aide", onclick: () => { location.hash = "#/aide"; } }) : null;
    const compteur = barre("b3 ctr", pos2(etat.idx + 1) + "/" + nb);

    function peindre() {
      boutons.forEach((b, i) => {
        const faux = r.err.includes(i);
        const juste = r.fait && i === q.bonne && (r.ok || r.err.length >= q.reponses.length - 1);
        b.disabled = r.fait || faux;
        ronds[i].hidden = !(faux || juste);
        ronds[i].src = juste ? "assets/rond_vert.png" : "assets/rond_jaune.png";
      });
      const t = totaux();
      nbVert.textContent = t.ok || "";
      nbJaune.textContent = t.ko || "";
      suivant.hidden = !r.fait;
      if (aide) aide.hidden = r.fait;
    }
    function choisir(i) {
      if (r.fait || r.err.includes(i)) return;
      if (i === q.bonne) { r.ok = true; r.fait = true; }
      else {
        r.err.push(i);
        // il ne reste plus que la bonne réponse : on la montre, sans point
        if (r.err.length >= q.reponses.length - 1) { r.ok = false; r.fait = true; }
      }
      sauver();
      peindre();
      if (r.fait) { enregistreQuestion(q, r); suivant.focus({ preventScroll: true }); }
    }
    function suite() {
      etat.idx++;
      if (etat.idx >= etat.ids.length) { etat.fini = true; termineSerie(etat); }
      sauver();
      route();
    }

    const cadre = q.image ? h("button", { class: "cadre-image", type: "button", title: "Agrandir l'image", style: "", onclick: () => zoom("images/" + q.image, "Illustration") },
      h("img", { src: "images/" + q.image, alt: "Illustration de la question" })) : null;
    montre("qcm", `Question ${etat.idx + 1}/${nb}`, fondQ("fonds/question.png"),
      h("div", { class: "consigne" }, q.consigne),
      h("div", { class: "question" }, q.question),
      cadre, reps,
      h("img", { class: "pp", src: "assets/presse_papier.png", alt: "" }), nbVert, nbJaune,
      aide, suivant,
      barre("b1", BANDEAU), barre("b2", ""), compteur);
    pageClavier = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      let i = ["a", "b", "c"].indexOf(k);
      if (i === -1) i = ["1", "2", "3"].indexOf(k);
      if (i !== -1 && i < q.reponses.length && !r.fait) { choisir(i); e.preventDefault(); }
      else if (e.key === "Enter" && r.fait) { suite(); e.preventDefault(); }
    };
    peindre();
  }
  const pos2 = (n) => String(n).padStart(2, "0");

  /* ---------- Fenêtre d'aide (FEN_AIDE) ---------- */

  function vueAide() {
    if (!etat || etat.idx >= etat.ids.length) { location.hash = "#/"; return; }
    const q = parId[etat.ids[etat.idx]];
    if (!q.aide) { location.hash = "#/qcm"; return; }
    marqueAide(q.aide);
    montre("aide", "Aide", fondQ("fonds/aide.png"),
      h("div", { class: "consigne" }, q.question),
      h("button", { class: "cadre-image", type: "button", title: "Agrandir l'image", style: pos(192, 121, "width:1006px;height:468px"),
        onclick: () => zoom(`images/aide/S71B${q.aide}.webp`, "Aide") },
        h("img", { src: `images/aide/S71B${q.aide}.webp`, alt: "Aide : " + q.question })),
      barre("b1", BANDEAU), barre("b2", ""), barre("b3", ""),
      h("button", { class: "fermer", type: "button", onclick: () => { location.hash = "#/qcm"; } }, "FERMER"));
    pageClavier = (e) => { if (e.key === "Enter" || e.key === "Escape") { location.hash = "#/qcm"; e.preventDefault(); } };
  }

  /* ---------- Fenêtre de fin (S71AFIN) ---------- */

  function vueFin() {
    if (!etat) { location.hash = "#/"; return; }
    const total = etat.ids.length;
    const t = totaux();
    const note = calculeNote(t.ok, t.ko);
    const aRevoir = etat.ids.filter((id) => { const r = etat.res[id]; return r && r.err.length; });
    const parTheme = {};
    etat.ids.forEach((id) => {
      const q = parId[id], r = etat.res[id] || { ok: false };
      const e = parTheme[q.theme] || (parTheme[q.theme] = { ok: 0, n: 0 });
      e.n++;
      if (r.ok) e.ok++;
    });
    const faibles = Object.keys(parTheme).filter((k) => pct(parTheme[k].ok, parTheme[k].n) < 80).map((k) => THEMES[k]);
    montre("fin", "Fin de la série", fondQ("fonds/fin.png"),
      h("div", { class: "fin-bloc selectable" },
        h("h2", { text: "Série terminée" }),
        h("div", { class: "fin-note " + classeNote(note) }, fmtNote(note), h("small", { text: " / 20" })),
        h("div", { class: "fin-ronds" },
          h("div", { style: "background-image:url(assets/rond_vert.png)" }, String(t.ok), h("small", { text: "bonnes réponses" })),
          h("div", { style: "background-image:url(assets/rond_jaune.png)" }, String(t.ko), h("small", { text: "erreurs" }))),
        h("div", { class: "aide-txt" }, `${t.ok} sur ${total} questions réussies (${pct(t.ok, total)} %).`),
        faibles.length ? h("div", { class: "fin-theme" }, h("b", { text: "À revoir : " }), faibles.join(", ")) : null,
        h("p", { class: "aide-txt", style: "margin-top:8px", text: "✔ Série enregistrée dans ton suivi." }),
        h("p", { class: "sync-etat", hidden: true })),
      barre("b1 ctr bleu", aRevoir.length ? `Revoir mes erreurs (${aRevoir.length})` : "Mon suivi",
        aRevoir.length ? () => demarrer("all", false, melanger(aRevoir)) : () => { location.hash = "#/suivi"; }),
      barre("b2 ctr vert", "Recommencer une série", () => (etat.imposes ? demarrer("all", true) : demarrer(etat.theme || "all", true))),
      barre("b3", "Menu", () => { etat = null; sauver(); location.hash = "#/"; }), pied());
  }
  function calculeNote(vert, jaune) { return vert + jaune ? Math.round((vert / (vert + jaune)) * 200) / 10 : 0; }

  /* ---------- Mon suivi ---------- */

  const tuile = (valeur, libelle, detail, cls) => h("div", { class: "tuile" + (cls ? " " + cls : "") },
    h("b", { text: valeur }), h("span", { text: libelle }), detail ? h("small", { text: detail }) : null);
  function tuilesEleve(e) {
    const s = resumeEleve(e), nbSeries = (e.hist || []).length;
    return h("div", { class: "tuiles" },
      tuile(`${s.faites} / ${QUESTIONS.length}`, "questions faites", pct(s.faites, QUESTIONS.length) + " % du questionnaire"),
      tuile(s.faites ? pct(s.vert, s.faites) + " %" : "—", "réussite", s.faites ? `${s.vert} juste${s.vert > 1 ? "s" : ""} sur ${s.faites} faites` : "pas encore de réponse", s.faites ? classeNote(s.note) : ""),
      tuile(`${s.cours} / ${NB_AIDES}`, "aides consultées", pct(s.cours, NB_AIDES) + " % des aides"),
      tuile(String(nbSeries), "séries terminées", nbSeries ? "dernière le " + dateFr(e.hist[0].d) : "aucune pour l'instant"));
  }
  // Tableau des thèmes d'un élève : « Mon suivi » (avec boutons) et détail du formateur
  function tableauThemes(e, avecBoutons) {
    const tab = h("table", { class: "tableau" });
    tab.appendChild(h("thead", null, h("tr", null,
      h("th", { class: "g", text: "Thème" }), h("th", { text: "Faites" }), h("th", { text: "Justes" }), h("th", { text: "Erreurs" }),
      h("th", { text: "Note /20" }), h("th", { text: "Aides lues" }), h("th", { text: "Activité" }), avecBoutons ? h("th") : null)));
    const corps = h("tbody");
    for (const t of LISTE) {
      const r = (e.resultats && e.resultats[t.code]) || null;
      const nbAides = aidesDuTheme(t.i).length;
      const barreProg = h("div", { class: "bar2", title: r ? `${r.faites} faites, ${r.vert} justes sur ${t.nb}` : "pas encore commencé" },
        h("span", { class: "f", style: "width:" + pct(r ? r.faites : 0, t.nb) + "%" }),
        h("span", { class: "j", style: "width:" + pct(r ? r.vert : 0, t.nb) + "%" }));
      corps.appendChild(h("tr", { class: r && r.faites ? classeNote(r.note) : "vide" },
        h("td", { class: "g" }, h("div", null, t.titre), barreProg),
        h("td", { text: r ? `${r.faites} / ${t.nb}` : `0 / ${t.nb}` }),
        h("td", { text: r ? String(r.vert) : "" }), h("td", { text: r ? String(r.jaune) : "" }),
        h("td", { class: "nt", text: r && r.faites ? fmtNote(r.note) : "" }),
        h("td", { text: nbAides ? `${r ? r.cours || 0 : 0} / ${nbAides}` : "" }),
        h("td", { text: r ? dateFr(r.date) : "", title: r ? dateHeure(r.date) : null }),
        avecBoutons ? h("td", { class: "actions-ligne" },
          h("button", { class: "mini", type: "button", onclick: () => demarrer(String(t.i), true) }, "S'entraîner")) : null));
    }
    tab.appendChild(corps);
    return h("div", { class: "defile" }, tab);
  }
  function vueSuivi() {
    const e = eleveCourant();
    const hist = e.hist || [];
    const manquees = QUESTIONS.filter((q) => { const s = e.q && e.q[q.id]; return s && s.n && !s.ok; }).map((q) => q.id);
    const tabHist = hist.length ? h("div", { class: "defile" }, h("table", { class: "tableau" },
      h("thead", null, h("tr", null, h("th", { text: "Date" }), h("th", { class: "g", text: "Série" }), h("th", { text: "Questions" }),
        h("th", { text: "Bonnes réponses" }), h("th", { text: "Du premier coup" }), h("th", { text: "Erreurs" }))),
      h("tbody", null, ...hist.slice(0, 10).map((s) => h("tr", { class: classeNote(Math.round((s.ok / s.n) * 200) / 10) },
        h("td", { text: dateHeure(s.d) }), h("td", { class: "g", text: s.nom }), h("td", { text: String(s.n) }),
        h("td", { class: "nt", text: `${s.ok} (${pct(s.ok, s.n)} %)` }), h("td", { text: String(s.pf) }), h("td", { text: String(s.ko) })))))) :
      h("p", { class: "aide-txt", text: "Aucune série terminée pour l'instant." });
    montre("suivi", "Mon suivi", fondL("fonds/vide.jpg"), lettres("SUIVI"),
      h("div", { class: "panneau selectable", style: pos(128, 96, "width:1050px;height:444px;padding:12px 20px") },
        h("h2", { style: "font-size:24px;margin:0", text: "Mon suivi : " + nomComplet(e) + (e.etab ? " · " + e.etab : "") }),
        tuilesEleve(e),
        h("p", { class: "legende-tab" }, h("span", { class: "c0", text: "≥ 14" }), " bon ", h("span", { class: "c1", text: "10 à 14" }), " moyen ",
          h("span", { class: "c3", text: "< 10" }), " à retravailler. Note /20 = questions faites dont la dernière réponse est juste ÷ questions faites × 20."),
        tableauThemes(e, true),
        h("h3", { text: "Mes dernières séries" }), tabHist,
        h("p", { class: "sync-etat", hidden: true })),
      pilule("RETOUR", 15, 607, () => { location.hash = "#/"; }),
      manquees.length ? h("button", { class: "bt-texte vert", type: "button", style: pos(300, 614), onclick: () => demarrer("all", false, melanger(manquees)) },
        `Revoir mes erreurs (${manquees.length})`) : null,
      h("button", { class: "bt-texte", type: "button", style: pos(560, 614), onclick: () => {
        if (!lignesEleve(e).length) return alert("Tu n'as encore rien fait : pas de suivi à télécharger.");
        telecharge(`suivi_BaseGOS71_${e.nom}_${e.prenom}_${aujourdhui()}.csv`, lignesEleve(e));
      } }, "⬇ Télécharger mon suivi"),
      h("button", { class: "bt-texte", type: "button", style: pos(790, 614), onclick: () => vueIdent(e) }, "Modifier mon établissement"));
  }

  /* ======================================================================
     Espace formateur
     ====================================================================== */

  let formateurOuvert = sessionStorage.getItem(CLE_FORMATEUR) === "1";
  let vueForm = "recap";                      // "recap" (suivi des élèves) ou "codes" (codes d'accès)
  let filtreClasse = "";

  function vueFormateur() {
    if (!formateurOuvert) return vueFormateurCode();
    const contenu = h("div");
    const onglet = (id, txt, go) => h("button", { class: "bt-texte", type: "button", "aria-selected": String(vueForm === id), onclick: go }, txt);
    montre("formateur", "Espace formateur", fondL("fonds/vide.jpg"), lettres("FORMATEUR"),
      h("div", { class: "panneau selectable", style: pos(128, 92, "width:1062px;height:500px;padding:12px 18px") },
        h("h2", { style: "font-size:24px;margin:0 0 6px", text: "Espace formateur" }),
        h("div", { class: "onglets" },
          onglet("recap", "📊 Suivi des élèves", () => { vueForm = "recap"; vueFormateur(); chargeDepuisSheet(false, true); }),
          onglet("codes", "🔑 Codes d'accès", () => { vueForm = "codes"; vueFormateur(); })),
        contenu),
      pilule("QUITTER", 15, 607, () => { formateurOuvert = false; sessionStorage.removeItem(CLE_FORMATEUR); location.hash = "#/"; if (ecranCourant === "formateur") route(); }));
    if (vueForm === "codes") vueCodes(contenu); else vueRecap(contenu);
    // première ouverture de cette page : relit la feuille Google (si une clé de lecture est déjà retenue sur ce poste)
    if (vueForm === "recap" && !cloudAutoFait) { cloudAutoFait = true; chargeDepuisSheet(false, true); }
  }
  function vueFormateurCode() {
    const err = h("p", { class: "erreur", role: "alert" });
    const champ = h("input", { id: "i-code", type: "password", autocomplete: "off" });
    montre("formateur", "Espace formateur", fondL("fonds/vide.jpg"), lettres("FORMATEUR"),
      h("div", { class: "panneau", style: pos(128, 130, "width:700px;height:250px") },
        h("h2", { text: "Espace formateur" }),
        h("form", { id: "f-code", class: "formulaire", autocomplete: "off", onsubmit: (ev) => {
          ev.preventDefault();
          if (codeFormateurOk(champ.value)) {
            formateurOuvert = true;
            sessionStorage.setItem(CLE_FORMATEUR, "1");
            vueFormateur();
            chargeDepuisSheet(false, true);
          } else err.textContent = "Code incorrect.";
        } }, h("label", null, "Code formateur ", champ), err)),
      pilule("RETOUR", 15, 607, () => { location.hash = "#/"; }),
      pilule("VALIDER", 1062, 607, null, { submit: true, form: "f-code" }));
    champ.focus();
  }
  function ouvrirDetail(titre, contenu) {
    const d = h("div", { id: "detail", onclick: (ev) => { if (ev.target === d) d.remove(); } },
      h("div", { class: "panneau selectable" }, h("h2", { style: "font-size:22px", text: titre }), contenu,
        h("button", { class: "bt-texte", type: "button", style: "position:absolute;right:14px;top:12px", onclick: () => d.remove() }, "✕ Fermer")));
    scene.appendChild(d);
  }

  // ----- Suivi des élèves -----
  function vueRecap(zone) {
    const tous = eleves();
    const tri = (id) => (tous[id].classe || "") + "|" + tous[id].nom + "|" + tous[id].prenom;
    const tousIds = Object.keys(tous).sort((a, b) => tri(a).localeCompare(tri(b), "fr"));
    const classes = [...new Set(tousIds.map((id) => tous[id].classe || ""))].sort((a, b) => a.localeCompare(b, "fr"));
    if (filtreClasse && !classes.includes(filtreClasse)) filtreClasse = "";
    const ids = tousIds.filter((id) => !filtreClasse || (tous[id].classe || "") === filtreClasse);
    const actifs = ids.filter((id) => resumeEleve(tous[id]).faites || resumeEleve(tous[id]).cours);

    const selClasse = h("select", { id: "f-classe", "aria-label": "Filtrer par classe", onchange: (ev) => { filtreClasse = ev.target.value; vueFormateur(); } },
      h("option", { value: "", text: "Toutes les classes" }),
      ...classes.map((c) => h("option", { value: c, selected: c === filtreClasse, text: c || "(sans classe)" })));
    if (filtreClasse === "") selClasse.value = "";

    const etatCloud = h("span", { id: "cloud-etat", text: cloudMsg });
    const ligneCloud = syncActive() ? h("p", { class: "aide-txt", id: "cloud-ligne" },
      h("button", { class: "mini", id: "bt-form-cloud", type: "button", disabled: cloudEnCours, onclick: () => chargeDepuisSheet(false, false) }, "☁ Recharger les résultats des élèves (Google Sheets)"), " ",
      h("button", { class: "mini", type: "button", title: "Changer la clé de lecture", onclick: () => chargeDepuisSheet(true) }, "🔑 clé"), " ", etatCloud) : null;

    let th = "<thead><tr><th class='g'>Élève</th><th>Classe</th><th>Avancement</th><th>Réussite</th><th>Aides</th>" +
      LISTE.map((t, k) => `<th title="${echappe(t.titre)} (${t.nb} questions)">${k + 1}</th>`).join("") + "<th>Dernière activité</th></tr></thead>";
    let tb = "<tbody>";
    if (!ids.length) tb += `<tr><td colspan="${LISTE.length + 6}" class="vide">Aucun élève pour l'instant. Les élèves apparaissent ici dès qu'ils se sont identifiés sur cet appareil, ou après « Recharger » / « Importer des suivis ».</td></tr>`;
    for (const id of ids) {
      const e = tous[id], s = resumeEleve(e);
      tb += `<tr><td class="g"><button class="lien" data-id="${echappe(id)}">${echappe(e.nom)} ${echappe(e.prenom)}</button></td><td>${echappe(e.classe)}</td>` +
        `<td><div class="bar2 petite" title="${s.faites} questions faites sur ${QUESTIONS.length}"><span class="f" style="width:${pct(s.faites, QUESTIONS.length)}%"></span></div><small>${s.faites}/${QUESTIONS.length}</small></td>` +
        `<td class="${s.faites ? classeNote(s.note) : ""}">${s.faites ? pct(s.vert, s.faites) + " %" : ""}</td>` +
        `<td>${s.cours}/${NB_AIDES}</td>` +
        LISTE.map((t) => {
          const r = e.resultats && e.resultats[t.code];
          if (!r || !r.faites) return `<td${r && r.cours ? ' title="Cours lu, aucune question faite"' : ""}>${r && r.cours ? "·" : ""}</td>`;
          const tip = `${t.titre}\n${r.faites} / ${t.nb} questions faites\n${r.vert} juste(s), ${r.jaune} erreur(s) — ${fmtNote(r.note)} / 20\nAides lues : ${r.cours || 0}\nDernière activité : ${dateHeure(r.date)}`;
          return `<td class="${classeNote(r.note)}" title="${echappe(tip).replace(/\n/g, "&#10;")}">${fmtNote(r.note)}<small>${r.faites}/${t.nb}</small></td>`;
        }).join("") + `<td>${dateHeure(s.date)}</td></tr>`;
    }
    tb += "</tbody>";
    let tf = "";
    if (actifs.length) {
      tf = "<tfoot><tr class='moy'><th class='g' colspan='5'>Moyenne (élèves actifs : " + actifs.length + ")</th>" +
        LISTE.map((t) => {
          const l = actifs.map((id) => tous[id].resultats && tous[id].resultats[t.code]).filter((r) => r && r.faites);
          if (!l.length) return "<td></td>";
          const m = Math.round((l.reduce((a, r) => a + r.note, 0) / l.length) * 10) / 10;
          return `<td class="${classeNote(m)}" title="${l.length} élève(s) ont commencé ce thème">${fmtNote(m)}<small>${l.length}</small></td>`;
        }).join("") + "<td></td></tr></tfoot>";
    }
    const table = h("table", { class: "tableau matrice", html: th + tb + tf });
    table.addEventListener("click", (ev) => {
      const b = ev.target.closest("button[data-id]");
      if (!b) return;
      const e = eleves()[b.dataset.id];
      if (e) ouvrirDetail(nomComplet(e), h("div", null, tuilesEleve(e), tableauThemes(e, false)));
    });

    const legende = h("p", { class: "legende-tab" },
      "Colonnes 1 à " + LISTE.length + " = les thèmes (survoler l'en-tête pour le nom). Dans chaque case : la note /20 (justes ÷ faites × 20) et, en petit, le nombre de questions faites sur le total du thème. ",
      h("span", { class: "c0", text: "≥ 14" }), " bon ", h("span", { class: "c1", text: "10 à 14" }), " moyen ", h("span", { class: "c3", text: "< 10" }),
      " insuffisant. Cliquer sur un nom pour le détail.");
    const themes = h("ol", { class: "liste-themes" }, ...LISTE.map((t) => h("li", { text: `${t.titre} (${t.nb})` })));

    const importInput = h("input", { type: "file", accept: ".csv,text/csv", multiple: true, hidden: true, onchange: async (ev) => {
      let total = 0;
      const erreurs = [];
      for (const f of ev.target.files) {
        try { total += importe(lisCSV(await f.text())); } catch (err) { erreurs.push(`${f.name} : ${err.message}`); }
      }
      ev.target.value = "";
      vueFormateur();
      alert(`${pluriel(total, "ligne")} de suivi importée(s).` + (erreurs.length ? "\n\nFichiers ignorés :\n" + erreurs.join("\n") : ""));
    } });
    zone.appendChild(h("div", null,
      h("p", { class: "aide-txt", text: `${pluriel(tousIds.length, "élève")} enregistré(s) sur cet appareil` + (filtreClasse !== "" ? `, ${ids.length} dans la classe affichée` : "") + `, dont ${actifs.length} avec une activité${filtreClasse !== "" ? " dans cette classe" : ""}.` }),
      ligneCloud,
      h("div", { class: "barre-outils" }, h("label", { class: "inline" }, "Classe ", selClasse)),
      legende,
      h("div", { class: "defile" }, table),
      h("details", { class: "themes-liste" }, h("summary", { text: "Noms des thèmes" }), themes),
      h("div", { class: "actions" },
        h("label", { class: "bt-texte" }, "📂 Importer des suivis (.csv)", importInput),
        h("button", { class: "bt-texte", type: "button", onclick: () => {
          const lignes = Object.values(eleves()).flatMap(lignesEleve);
          if (!lignes.length) return alert("Aucun résultat à exporter.");
          telecharge(`suivi_BaseGOS71_${aujourdhui()}.csv`, lignes);
        } }, "⬇ Exporter tout (Excel)"),
        h("button", { class: "bt-texte discret", type: "button", onclick: () => {
          if (confirm("Effacer TOUS les élèves et leur suivi enregistrés sur cet appareil ?\nCette action est définitive. Pensez à exporter avant.")) {
            ecrit(CLE_ELEVES, {});
            courant = null;
            ecrit(CLE_COURANT, null);
            etat = null;
            vueFormateur();
          }
        } }, "Effacer les données du poste"))));
    majCloud();
  }

  // ----- Résultats des élèves, relus depuis la feuille Google (envoyés automatiquement par les élèves) -----
  let cloudEnCours = false, cloudMsg = "", cloudAutoFait = false;
  const recapVisible = () => formateurOuvert && vueForm === "recap" && ecranCourant === "formateur";
  function majCloud() {
    const b = $("#bt-form-cloud");
    if (b) b.disabled = cloudEnCours;
    const m = $("#cloud-etat");
    if (m) m.textContent = cloudMsg;
  }
  async function chargeDepuisSheet(redemanderCle, auto) {
    if (!syncActive() || cloudEnCours) return;
    let cle = "";
    try { cle = localStorage.getItem(CLE_LECTURE) || ""; } catch { /* navigation privée */ }
    if (!cle && auto) return;                 // chargement automatique : on ne demande la clé que sur le bouton « Recharger »
    if (!cle || redemanderCle) {
      cle = (prompt("Clé de lecture de la feuille Google (la valeur de CLE_LECTURE écrite dans le script) :") || "").trim();
      if (!cle) return;
    }
    cloudEnCours = true; cloudMsg = "Chargement depuis Google Sheets…"; majCloud();
    try {
      const rep = await postSync({ action: "lire", cle });
      if (!rep || !rep.ok) {
        if (rep && rep.erreur === "cle") { try { localStorage.removeItem(CLE_LECTURE); } catch { /* rien */ } throw new Error("clé de lecture refusée"); }
        throw new Error((rep && rep.erreur) || "réponse inattendue");
      }
      try { localStorage.setItem(CLE_LECTURE, cle); } catch { /* rien */ }
      const recus = Math.max(0, rep.lignes.length - 1);
      const maj = recus ? importe(rep.lignes) : 0;
      cloudMsg = `${recus} ligne(s) dans la feuille, ${maj} nouvelle(s) ou mise(s) à jour — ${hms(Date.now())}`;
    } catch (err) { cloudMsg = "⚠ " + messageErreur(err); }
    cloudEnCours = false;
    if (recapVisible()) vueFormateur(); else majCloud();
  }

  // ----- Codes d'accès : le formateur les crée ici, les publie dans js/acces.js, puis les donne aux élèves -----
  // Le brouillon (localStorage de ce poste) garde les codes en clair, que le site publié ne contient jamais :
  // { ajouts: [{ h, code, groupe, fin }] à publier, retraits: [h] à retirer, memo: { h: code } codes en clair }
  const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // 32 signes, sans 0/O ni 1/I (faciles à dicter)
  function codeAuHasard() {
    // 12 signes sur 32 = 32^12 (environ 1,2 x 10^18) possibilités : hors de portée d'une recherche exhaustive sur l'empreinte publiée.
    const s = Array.from(crypto.getRandomValues(new Uint8Array(12)), (v) => ALPHABET[v % 32]).join("");
    return s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8);
  }
  // Le fichier js/acces.js chargé à l'ouverture de la page reste figé : il ne dit pas ce qui est en ligne MAINTENANT.
  // On relit donc le fichier du site publié (adresse unique à chaque lecture, pour passer outre tous les caches)
  // et on le compare à ce que le formateur veut publier.
  const URL_ACCES_EN_LIGNE = /^https?:/.test(location.protocol) ? new URL("js/acces.js", location.href).href : "";
  const live = { codes: null, verifieA: 0, reussieA: 0, erreur: "", enCours: false };
  function lisAcces(txt) {                       // lecture du fichier sans l'exécuter
    if (!/window\.ACCES\s*=/.test(txt)) throw new Error("fichier inattendu");
    const re = /\{\s*h:\s*"([0-9a-f]{64})"\s*,\s*groupe:\s*("(?:[^"\\]|\\.)*")\s*,\s*fin:\s*("(?:[^"\\]|\\.)*")\s*,?\s*\}/g;
    const out = []; let m;
    while ((m = re.exec(txt))) out.push({ h: m[1], groupe: JSON.parse(m[2]), fin: JSON.parse(m[3]) });
    if (out.length !== (txt.match(/\bh:\s*"[0-9a-f]{64}"/g) || []).length) throw new Error("lecture incomplète");
    return out;
  }
  const baseCodes = () => live.codes || codesPublies();     // ce qui est réellement en ligne (à défaut : le fichier local)
  const codesVisible = () => formateurOuvert && vueForm === "codes" && ecranCourant === "formateur";
  const nbEnAttente = () => { const d = lit(CLE_CODES, {}); return (d.ajouts || []).length + (d.retraits || []).length; };
  async function verifieEnLigne() {
    if (live.enCours) return;
    live.enCours = true; majStatut();
    try {
      if (!URL_ACCES_EN_LIGNE) throw new Error("site ouvert hors ligne (fichier local)");
      const r = await fetch(URL_ACCES_EN_LIGNE + "?t=" + Date.now(), { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      live.codes = lisAcces(await r.text()); live.erreur = ""; live.reussieA = Date.now();
    } catch (e) { live.erreur = (e && e.message) || "échec"; }
    live.verifieA = Date.now(); live.enCours = false;
    if (codesVisible()) vueFormateur(); else majStatut();
  }
  function majStatut() {
    const el = $("#codes-statut");
    if (!el) return;
    const d = lit(CLE_CODES, {}), nb = (d.ajouts || []).length + (d.retraits || []).length;
    let k, titre, detail = "";
    if (live.enCours && !live.verifieA) { k = "attente"; titre = "⏳ Vérification de ce qui est en ligne…"; }
    else if (live.erreur) {
      k = "erreur"; titre = "⚠ Impossible de vérifier ce qui est en ligne";
      detail = `(${live.erreur}) ` + (live.codes
        ? `Les états ci-dessous datent de la dernière vérification réussie, à ${hms(live.reussieA)}, et peuvent être dépassés.`
        : "Les états ci-dessous viennent du fichier local et peuvent être faux.") +
        " Vérifiez la connexion : nouvel essai automatique toutes les 10 secondes.";
    } else if (nb) {
      k = "attente"; titre = `⏳ ${nb} modification(s) pas encore en ligne`;
      detail = d.copie
        ? `Contenu copié il y a ${duree(Date.now() - d.copie)}. Une fois « Publier sur GitHub.bat » terminé, comptez 30 à 90 secondes : cette page se met à jour toute seule.`
        : "Suivez les 3 étapes ci-dessous.";
    } else { k = "ok"; titre = "✔ À jour : tout ce qui est ci-dessous est bien en ligne"; }
    if (live.verifieA && !live.erreur) detail += ` Vérifié à ${hms(live.verifieA)}${live.enCours ? " (nouvelle vérification…)" : ""}.`;
    el.className = "statut " + k;
    $("#codes-statut-titre").textContent = titre;
    $("#codes-statut-detail").textContent = detail.trim();
    $("#codes-etapes").hidden = !nb;
    const bv = $("#bt-codes-verifier");
    bv.disabled = live.enCours; bv.textContent = live.enCours ? "⏳ Vérification…" : "🔄 Vérifier maintenant";
  }
  setInterval(() => { if (codesVisible()) majStatut(); }, 1000);
  setInterval(() => { if (codesVisible() && !live.enCours && (nbEnAttente() || live.erreur || !live.verifieA)) verifieEnLigne(); }, 10000);

  function lignesCodes() {
    const d = lit(CLE_CODES, {});
    d.ajouts = d.ajouts || []; d.retraits = d.retraits || []; d.memo = d.memo || {};
    const enLigne = new Set(baseCodes().map((c) => c.h));
    // ce qui est désormais en ligne n'est plus « à publier » ; un retrait effectué n'est plus « à retirer »
    d.ajouts = d.ajouts.filter((a) => { if (enLigne.has(a.h)) { d.memo[a.h] = a.code; return false; } return true; });
    d.retraits = d.retraits.filter((x) => enLigne.has(x));
    if (!d.ajouts.length && !d.retraits.length) delete d.copie;
    ecrit(CLE_CODES, d);
    const l = baseCodes().map((c) => ({ ...c, code: d.memo[c.h] || "", etat: d.retraits.includes(c.h) ? "retrait" : "ligne" }));
    d.ajouts.forEach((a) => l.push({ h: a.h, groupe: a.groupe, fin: a.fin, code: a.code, etat: "ajout" }));
    return { d, l };
  }
  // Contenu du fichier js/acces.js : codes en ligne (sauf retraits) + nouveaux codes, en empreintes seulement
  function contenuAcces() {
    const garde = lignesCodes().l.filter((c) => c.etat !== "retrait");
    const lignes = garde.map((c) => `    { h: "${c.h}", groupe: ${JSON.stringify(c.groupe || "")}, fin: ${JSON.stringify(c.fin || "")} },`);
    return "/* Codes d'accès des élèves — fichier produit par l'espace formateur le " + dateFr(aujourdhui()) + ".\n" +
      "   Il ne contient que des empreintes SHA-256 : les codes eux-mêmes n'y figurent pas.\n" +
      "   Liste vide = accès libre à la formation. */\n" +
      "window.ACCES = {\n  codes: [\n" + lignes.join("\n") + (lignes.length ? "\n" : "") + "  ],\n};\n";
  }

  function vueCodes(zone) {
    const { l } = lignesCodes();
    const nbLigne = l.filter((c) => c.etat !== "ajout").length;
    const bt = (act, hh, txt) => `<button class="mini" data-act="${act}" data-h="${hh}">${txt}</button>`;
    let tb = "<thead><tr><th class='g'>Classe ou groupe</th><th>Code à donner aux élèves</th><th>Valable jusqu'au</th><th>État</th><th></th></tr></thead><tbody>";
    if (!l.length) tb += "<tr><td colspan='5' class='vide'>Aucun code pour l'instant.</td></tr>";
    for (const c of l) {
      const etatTxt = { ligne: "En ligne", ajout: "À publier", retrait: "À retirer" }[c.etat] + (c.etat !== "ajout" && expire(c) ? " · expiré" : "");
      const code = c.code ? `<span class="code-clair">${echappe(c.code)}</span>`
        : "<span class='vide' title='Ce code a été créé sur un autre appareil : seule son empreinte est connue ici.'>inconnu sur ce poste</span>";
      tb += `<tr class="etat-${c.etat}"><td class="g">${echappe(c.groupe) || "—"}</td><td>${code}</td><td>${c.fin ? dateFr(c.fin) : "sans limite"}</td>` +
        `<td>${etatTxt}</td><td class="actions-ligne">${c.code ? bt("copier", c.h, "Copier") : bt("memo", c.h, "Saisir le code")}` +
        (c.etat === "ligne" ? bt("retirer", c.h, "Retirer") : c.etat === "retrait" ? bt("annuler", c.h, "Annuler le retrait") : bt("supprimer", c.h, "Supprimer")) + "</td></tr>";
    }
    const table = h("table", { class: "tableau", html: tb + "</tbody>" });
    table.addEventListener("click", (ev) => {
      const b = ev.target.closest("button[data-act]");
      if (!b) return;
      const { d, l: lignes } = lignesCodes(), hh = b.dataset.h, c = lignes.find((x) => x.h === hh);
      if (b.dataset.act === "memo") {      // retrouver un code créé ailleurs : on le tape, on vérifie son empreinte
        const saisie = prompt("Tapez ici le code d'accès de cette ligne pour le mémoriser sur ce poste :");
        if (!saisie) return;
        if (empreinteCode(saisie) !== hh) return alert("Ce n'est pas le code de cette ligne.");
        d.memo[hh] = saisie.trim().toUpperCase();
        ecrit(CLE_CODES, d);
        return vueFormateur();
      }
      if (b.dataset.act === "copier") {
        if (navigator.clipboard) navigator.clipboard.writeText(c.code).then(() => { b.textContent = "Copié ✓"; }, () => prompt("Copiez le code :", c.code));
        else prompt("Copiez le code :", c.code);
        return;
      }
      if (b.dataset.act === "retirer") d.retraits.push(hh);
      else if (b.dataset.act === "annuler") d.retraits = d.retraits.filter((x) => x !== hh);
      else if (b.dataset.act === "supprimer") d.ajouts = d.ajouts.filter((x) => x.h !== hh);
      ecrit(CLE_CODES, d);
      vueFormateur();
    });

    const err = h("p", { class: "erreur", role: "alert" });
    const iGroupe = h("input", { maxlength: "20", placeholder: "ex. 2BP" });
    const iCode = h("input", { maxlength: "30", placeholder: "ex. TRACE26" });
    const iFin = h("input", { type: "date" });
    const form = h("form", { class: "ligne-form", autocomplete: "off", onsubmit: (ev) => {
      ev.preventDefault();
      const groupe = iGroupe.value.trim().toUpperCase(), fin = iFin.value;
      const code = iCode.value.trim().toUpperCase() || codeAuHasard();
      if (normCode(code).length < 4) { err.textContent = "Le code doit avoir au moins 4 lettres ou chiffres."; return; }
      if (fin && fin < aujourdhui()) { err.textContent = "La date de fin est déjà passée."; return; }
      const hh = empreinteCode(code), { d, l: lignes } = lignesCodes();
      if (lignes.some((c) => c.h === hh)) { err.textContent = "Ce code existe déjà."; return; }
      d.ajouts.push({ h: hh, code, groupe, fin });
      ecrit(CLE_CODES, d);
      vueFormateur();
    } },
      h("label", null, "Classe ou groupe ", iGroupe),
      h("label", null, "Code ", h("span", { class: "facultatif", text: "(vide = tiré au hasard)" }), iCode),
      h("label", null, "Valable jusqu'au ", h("span", { class: "facultatif", text: "(facultatif)" }), iFin),
      h("button", { type: "submit", class: "bt-texte vert" }, "＋ Créer le code"));

    const statut = h("div", { id: "codes-statut", class: "statut attente" },
      h("div", { class: "statut-ligne" }, h("span", { id: "codes-statut-titre", text: "⏳ Vérification de ce qui est en ligne…" }),
        h("button", { id: "bt-codes-verifier", class: "mini", type: "button", onclick: verifieEnLigne }, "🔄 Vérifier maintenant")),
      h("p", { id: "codes-statut-detail", class: "statut-detail" }),
      h("ol", { id: "codes-etapes", class: "etapes", hidden: true },
        h("li", null, "Cliquez sur ", h("button", { id: "bt-codes-copier", class: "bt-texte vert", type: "button", onclick: copierAcces }, "📋 Copier le contenu"), " ",
          h("button", { class: "mini", type: "button", onclick: () => telechargeTexte("acces.js", contenuAcces(), "text/javascript;charset=utf-8") }, "⬇ ou télécharger acces.js")),
        h("li", null, "Sur ce PC, double-cliquez sur ", h("b", { text: "« Publier sur GitHub.bat »" }), " (dossier de l'application), vérifiez la liste affichée, puis tapez ", h("b", { text: "O" }), "."),
        h("li", null, "Attendez : cette page vérifie toute seule toutes les 10 secondes et passera au vert dès que c'est en ligne (en général 30 à 90 secondes).")));

    zone.appendChild(h("div", null,
      h("h2", { text: "Codes d'accès des élèves" }),
      h("p", { class: "aide-txt", text: nbLigne
        ? `${nbLigne} code(s) en ligne : les élèves doivent en saisir un pour entrer dans la formation.`
        : "Aucun code en ligne : pour l'instant, tout le monde peut entrer. Créez un code, puis publiez-le." }),
      form, err, statut, h("div", { class: "defile" }, table)));
    majStatut();
    if (!live.verifieA && !live.enCours) verifieEnLigne();
  }
  // Copie du contenu d'acces.js dans le presse-papiers : « Publier sur GitHub.bat » le lit directement,
  // ce qui évite les navigateurs qui bloquent ou déplacent le téléchargement d'un fichier .js
  async function copierAcces(ev) {
    const b = ev.currentTarget, texte = contenuAcces();
    let ok = false;
    try { await navigator.clipboard.writeText(texte); ok = true; } catch {
      const t = document.createElement("textarea");
      t.value = texte; document.body.appendChild(t); t.select();
      try { ok = document.execCommand("copy"); } catch { /* refusé */ }
      t.remove();
    }
    if (ok) { const { d } = lignesCodes(); d.copie = Date.now(); ecrit(CLE_CODES, d); }
    b.textContent = ok ? "Copié ✓" : "Copie impossible : utilisez Télécharger";
    setTimeout(() => { b.textContent = "📋 Copier le contenu"; }, 5000);
    majStatut();
  }

  /* ======================================================================
     Navigation
     ====================================================================== */

  function route() {
    const hash = location.hash || "#/";
    const z = $("#zoom"); if (z) z.remove();
    const d = $("#detail"); if (d) d.remove();
    if (hash === "#/formateur") return vueFormateur();
    // Déroulement : page de démarrage, code d'accès (s'il y en a un), identification, charte, puis les fenêtres de l'application
    if (!sessionStorage.getItem(CLE_ACCUEIL)) return vueAccueil();
    if (!accesOk()) return vueAcces();
    if (!eleveCourant()) return vueIdent();
    if (!sessionStorage.getItem(CLE_CHARTE)) return vueCharte();
    switch (hash) {
      case "#/qcm": return vueQcm();
      case "#/aide": return vueAide();
      case "#/fin": return vueFin();
      case "#/dossier": return vueDossier();
      case "#/suivi": return vueSuivi();
      default: return etapeIntro() >= INTRO_FONDS.length ? vueMenu() : vueIntro(etapeIntro());
    }
  }
  addEventListener("hashchange", route);
  document.addEventListener("keydown", (e) => {
    if (!pageClavier) return;
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.key === "Enter" && document.activeElement && document.activeElement.tagName === "BUTTON") return;   // le navigateur s'en charge
    pageClavier(e);
  });

  if (!QUESTIONS.length) scene.textContent = "Aucune question n'a pu être chargée.";
  else {
    if (courant && !eleves()[courant]) { courant = null; ecrit(CLE_COURANT, null); }
    etat = chargeSerie();
    route();
    if (courant) envoieResultats();
  }
})();
