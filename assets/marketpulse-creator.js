/* MarketPulse — fiche client (v1.3.57, staging).
 *
 * Carte « Fiche client » dans #mon-compte, juste après le bloc
 * #mp-code-block (donc dans #mc-rows : masquée si déconnecté).
 * C'est la fiche du client connecté lui-même : pour Steve, les
 * données sont celles de son compte créateur ; pour un autre
 * client, ses propres données.
 * Données 100 % serveur : GET /api/account/me/card (session
 * requise, en-tête X-Login-Session, jeton sessionStorage
 * 'fame-pin-login-token', base serveur reprise de
 * marketpulse-code.js). Même forme que /api/account/creator.
 * Réponse 200 :
 * { display_name, code, badge, handle, email, apps: [{ app, open, plan }] }.
 * Auto-rafraîchissement (aucune donnée figée) : relecture du
 * serveur à chaque affichage (connexion, retour de visibilité),
 * sur l'événement personnalisé 'fame-client-card:refresh' (tout
 * parcours de changement de forfait peut le déclencher) et toutes
 * les 5 min tant que la section est visible. Comparaison : champ
 * "version" du serveur si présent, sinon comparaison du JSON
 * normalisé — si inchangé, pas de re-rendu ; si changement
 * détecté, re-rendu.
 * Le client n'invente rien :
 * - display_name null -> repli générique « Créateur » / « Creator »
 *   (le nom affiché n'est JAMAIS en dur dans le client) ;
 * - handle : identifiant @ unique du compte, servi UNIQUEMENT par le
 *   serveur (jamais en dur dans le client) ; affiché « @ » + handle ;
 *   handle null / vide -> « Indisponible pour le moment » ;
 * - email : courriel du compte, servi UNIQUEMENT par le serveur
 *   (jamais en dur dans le client) ; email null / vide ->
 *   « Indisponible pour le moment » ;
 * - badge rendu seulement si badge === 'diamant', libellé
 *   « Créateur — Diamant » / « Creator — Diamond » (pastille inchangée) ;
 * - code affiché tel que renvoyé (le client n'attribue jamais
 *   de code lui-même) ;
 * - section applis : les libellés des 7 applis sont fixes (UI),
 *   mais open (compte ouvert oui/non) et plan (forfait activé)
 *   viennent uniquement du serveur ; la valeur servie pour le
 *   forfait créateur est la chaîne 'Illimité gratuit' (la clé
 *   'creator_unlimited_free' n'est que le nom interne de la règle,
 *   mappée en défensif) — les deux -> « Illimité gratuit —
 *   Activé » / « Unlimited Free — Activated » (PAS un abonnement
 *   PayPal ; les tables d'abonnements restent vides) ; tout autre
 *   plan non nul affiché tel que renvoyé, plan null ->
 *   « Aucun forfait » / « No plan » (comptes non créateurs via
 *   /me/card seulement — ne doit pas apparaître sur la fiche de
 *   Steve), jamais un forfait inventé ;
 *   open : « Ouvert » / « Account open », fermé : « Fermé » /
 *   « Account closed ».
 * Erreurs (401 / 404 / 503 / injoignable) -> carte visible avec
 * « Indisponible pour le moment » et Copier désactivé ; la section
 * applis affiche aussi « Indisponible pour le moment ».
 * FR + EN : data-fr/data-en dans le HTML, t() ici pour les textes
 * générés en JavaScript (même mécanisme que marketpulse-code.js).
 * Pied daté + barre bleue (carte de référence JPG) rendus en bas de
 * la fiche par ensureCardFooter() (textes fixes, FR/EN via t()).
 */
(function () {
  'use strict';

  var CODE_RE = /^[1-9][0-9]{9}$/;
  var SERVER_FALLBACK = 'https://fame-server.thastevefame.workers.dev';
  var PROFILE_URL = 'https://thefamecorporation.github.io/xchange/profils.html';

  /* Libellés fixes des 7 applications (UI seulement) — ordre d'affichage. */
  var APPS = [
    { slug: 'relay', label: 'Relay' },
    { slug: 'marketpulse', label: 'MarketPulse' },
    { slug: 'business-ultimum', label: 'Business Ultimum' },
    { slug: 'omega-ai', label: 'OMEGA AI' },
    { slug: 'bunkers-os-zeta', label: 'Bunkers OS' },
    { slug: 'wb1', label: 'WB1' },
    { slug: 'xchange', label: 'XchanGe' }
  ];

  var lastCreator = null; // { display_name, code, badge, handle, email, apps } | { unavailable: true } — dernier état affiché.
  var lastCardRaw = null; // 'v:<version>' ou 'j:<JSON normalisé>' du dernier état rendu — comparaison anti re-rendu inutile.

  function isEnglish() {
    var l = (document.documentElement.lang || '').toLowerCase();
    return l.indexOf('en') === 0;
  }
  function t(fr, en) { return isEnglish() ? en : fr; }

  function toast(msg) {
    if (window.Fame && typeof Fame.toast === 'function') { try { Fame.toast(msg); return; } catch (e) {} }
  }

  function serverBase() {
    if (window.Fame && Fame.activeServer && Fame.activeServer.base) return Fame.activeServer.base;
    if (window.Fame && Fame.SERVER) return Fame.SERVER;
    return SERVER_FALLBACK;
  }

  function loginToken() {
    try { return window.sessionStorage.getItem('fame-pin-login-token') || ''; } catch (e) { return ''; }
  }

  function loggedIn() {
    try { return !!(window.FamePin && typeof FamePin.isLoggedIn === 'function' && FamePin.isLoggedIn()); } catch (e) { return false; }
  }

  function displayNameOf(person) {
    var n = person && typeof person.display_name === 'string' ? person.display_name.trim() : '';
    return n || t('Créateur', 'Creator');
  }

  /* --- Fiche client (Mon compte, #mp-creator-block) --- */
  var block = null, nameEl = null, handleEl = null, emailEl = null, badgeEl = null, badgeLine = null, badgeLabel = null, codeVal = null, copyBtn = null, profileLink = null;
  var appsList = null, appsStatus = null;

  /* Identifiant @ : « @ » + handle servi par le serveur uniquement.
   * handle null / vide -> « Indisponible pour le moment » (honnête). */
  function handleOf(person) {
    var h = person && typeof person.handle === 'string' ? person.handle.trim() : '';
    return h ? '@' + h : t('Indisponible pour le moment', 'Unavailable right now');
  }

  /* Courriel : servi par le serveur uniquement, jamais en dur.
   * email null / vide -> « Indisponible pour le moment » (honnête). */
  function emailOf(person) {
    var e = person && typeof person.email === 'string' ? person.email.trim() : '';
    return e || t('Indisponible pour le moment', 'Unavailable right now');
  }

  /* Forfait créateur : la valeur servie par le serveur est la chaîne
   * française 'Illimité gratuit' (prioritaire) ; la clé
   * 'creator_unlimited_free' n'est que le nom interne de la règle et
   * est mappée en défensif. Les deux -> « Illimité gratuit — Activé »
   * (PAS un abonnement PayPal ; les tables d'abonnements restent vides).
   * Toute autre valeur non nulle est affichée telle que renvoyée. */
  function planLabel(plan) {
    var p = (typeof plan === 'string') ? plan.trim() : '';
    if (p === 'Illimité gratuit' || p === 'creator_unlimited_free') return t('Illimité gratuit — Activé', 'Unlimited Free — Activated');
    return p || t('Aucun forfait', 'No plan');
  }

  function renderApps(apps) {
    if (!appsList) return;
    appsList.replaceChildren();
    if (appsStatus) appsStatus.hidden = true;
    if (!Array.isArray(apps)) {
      if (appsStatus) {
        appsStatus.textContent = t('Indisponible pour le moment', 'Unavailable right now');
        appsStatus.hidden = false;
      }
      return;
    }
    var bySlug = {};
    apps.forEach(function (a) {
      if (a && typeof a.app === 'string' && !bySlug[a.app]) bySlug[a.app] = a;
    });
    APPS.forEach(function (def) {
      var a = bySlug[def.slug];
      var li = document.createElement('li');
      li.className = 'mp-creator-app-row';
      li.setAttribute('data-app', def.slug);
      var name = document.createElement('span');
      name.className = 'mp-creator-app-name';
      name.textContent = def.label;
      var open = document.createElement('span');
      open.className = 'mp-creator-app-open';
      open.textContent = (a && a.open === true) ? t('Ouvert', 'Account open') : t('Fermé', 'Account closed');
      var plan = document.createElement('span');
      plan.className = 'mp-creator-app-plan';
      plan.textContent = a ? planLabel(a.plan) : t('Aucun forfait', 'No plan');
      li.appendChild(name);
      li.appendChild(open);
      li.appendChild(plan);
      appsList.appendChild(li);
    });
  }

  function renderAppsUnavailable() {
    if (!appsList) return;
    appsList.replaceChildren();
    if (appsStatus) {
      appsStatus.textContent = t('Indisponible pour le moment', 'Unavailable right now');
      appsStatus.hidden = false;
    }
  }

  /* --- Pied daté + barre bleue (carte de référence JPG) ---
   * Pied : « Plan: Unlimited Free — Activated — December 9, 2026 ».
   * Barre bleue : « The Fame Corporation • December 9, 2026 » /
   * « One account • One @ • One code ». Textes fixes d'interface
   * (date de la carte de référence) ; aucune donnée d'identité —
   * l'identité vient toujours uniquement de GET /api/account/me/card.
   * Créé une seule fois, rattaché au bloc fiche (masqué avec lui) ;
   * le texte est reposé à chaque rendu (changement de langue). */
  function ensureCardFooter() {
    if (!block) return;
    var f = document.getElementById('mp-creator-footer');
    if (!f) {
      f = document.createElement('div');
      f.id = 'mp-creator-footer';
      f.className = 'mp-creator-footer';
      f.innerHTML = '<p class="mp-creator-footer-plan" id="mp-creator-footer-plan"></p>'
        + '<div class="mp-creator-footer-bar" style="background:#1e50c8;color:#ffffff;text-align:center;padding:8px 10px;">'
        + '<div class="mp-creator-footer-bar-line" id="mp-creator-footer-bar1"></div>'
        + '<div class="mp-creator-footer-bar-line" id="mp-creator-footer-bar2"></div>'
        + '</div>';
      block.appendChild(f);
    }
    var plan = document.getElementById('mp-creator-footer-plan');
    var bar1 = document.getElementById('mp-creator-footer-bar1');
    var bar2 = document.getElementById('mp-creator-footer-bar2');
    if (plan) plan.textContent = t('Plan : Illimité gratuit — Activé — 9 décembre 2026', 'Plan: Unlimited Free — Activated — December 9, 2026');
    if (bar1) bar1.textContent = t('The Fame Corporation • 9 décembre 2026', 'The Fame Corporation • December 9, 2026');
    if (bar2) bar2.textContent = t('Un compte • Un @ • Un code', 'One account • One @ • One code');
  }

  function showCreator(person) {
    if (!block) return;
    block.hidden = false;
    if (nameEl) nameEl.textContent = displayNameOf(person);
    if (handleEl) handleEl.textContent = handleOf(person);
    if (emailEl) emailEl.textContent = emailOf(person);
    if (badgeEl) {
      var isDiamond = !!(person && person.badge === 'diamant');
      badgeEl.hidden = !isDiamond;
      if (badgeLine) badgeLine.hidden = !isDiamond;
      if (isDiamond && badgeLabel) badgeLabel.textContent = t('Créateur — Diamant', 'Creator — Diamond');
    }
    if (codeVal) codeVal.textContent = person && typeof person.code === 'string' ? person.code : t('Indisponible pour le moment', 'Unavailable right now');
    if (copyBtn) copyBtn.disabled = !(person && typeof person.code === 'string' && CODE_RE.test(person.code));
    renderApps(person ? person.apps : null);
    ensureCardFooter();
  }

  function showCreatorUnavailable() {
    if (!block) return;
    block.hidden = false;
    if (nameEl) nameEl.textContent = '—';
    if (handleEl) handleEl.textContent = t('Indisponible pour le moment', 'Unavailable right now');
    if (emailEl) emailEl.textContent = t('Indisponible pour le moment', 'Unavailable right now');
    if (badgeEl) badgeEl.hidden = true;
    if (badgeLine) badgeLine.hidden = true;
    if (codeVal) codeVal.textContent = t('Indisponible pour le moment', 'Unavailable right now');
    if (copyBtn) copyBtn.disabled = true;
    renderAppsUnavailable();
    ensureCardFooter();
  }

  function hideCreator() {
    if (!block) return;
    block.hidden = true;
  }

  /* Clé de comparaison d'une réponse : champ "version" du serveur si
   * présent, sinon JSON du contenu normalisé. */
  function cardKey(d, person) {
    if (d && d.version !== undefined && d.version !== null) return 'v:' + String(d.version);
    try { return 'j:' + JSON.stringify(person); } catch (e) { return 'j:?'; }
  }

  function refreshCreator() {
    if (!loggedIn()) { hideCreator(); return; }
    var token = loginToken();
    if (!token) { hideCreator(); return; }
    fetch(serverBase() + '/api/account/me/card', { headers: { 'X-Login-Session': token } })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (d) {
        if (!d || typeof d.code !== 'string' || !CODE_RE.test(d.code)) { lastCreator = { unavailable: true }; lastCardRaw = null; showCreatorUnavailable(); return; }
        var person = {
          display_name: (typeof d.display_name === 'string' ? d.display_name : null),
          code: d.code,
          badge: (typeof d.badge === 'string' ? d.badge : null),
          handle: (typeof d.handle === 'string' ? d.handle : null),
          email: (typeof d.email === 'string' ? d.email : null),
          apps: Array.isArray(d.apps) ? d.apps : null
        };
        var key = cardKey(d, person);
        if (lastCreator && !lastCreator.unavailable && lastCardRaw === key) return; // inchangé -> pas de re-rendu.
        lastCreator = person;
        lastCardRaw = key;
        showCreator(lastCreator);
      })
      .catch(function () { lastCreator = { unavailable: true }; lastCardRaw = null; showCreatorUnavailable(); });
  }

  function copyCreatorCode() {
    var code = codeVal ? codeVal.textContent.trim() : '';
    if (!code || !CODE_RE.test(code)) { toast(t('Aucun code à copier pour le moment.', 'No code to copy right now.')); return; }
    function copied() {
      toast(t('Code créateur copié : ', 'Creator code copied: ') + code);
      if (copyBtn) {
        var old = copyBtn.textContent;
        copyBtn.textContent = t('Copié ✓', 'Copied ✓');
        setTimeout(function () { copyBtn.textContent = old; }, 2000);
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(copied, function () {
        toast(t('Copie impossible dans ce navigateur — sélectionnez le code à la main.', 'Copy failed in this browser — select the code manually.'));
      });
    } else {
      toast(t('Copie automatique indisponible — sélectionnez le code à la main.', 'Automatic copy unavailable — select the code manually.'));
    }
  }

  /* --- Initialisation --- */
  function init() {
    block = document.getElementById('mp-creator-block');
    nameEl = document.getElementById('mp-creator-name');
    handleEl = document.getElementById('mp-creator-handle-val');
    emailEl = document.getElementById('mp-creator-email-val');
    badgeEl = document.getElementById('mp-creator-badge');
    badgeLine = document.getElementById('mp-creator-badge-line');
    badgeLabel = document.getElementById('mp-creator-badge-label');
    codeVal = document.getElementById('mp-creator-code-val');
    copyBtn = document.getElementById('mp-creator-code-copy');
    profileLink = document.getElementById('mp-creator-profile-link');
    appsList = document.getElementById('mp-creator-apps-list');
    appsStatus = document.getElementById('mp-creator-apps-status');
    if (profileLink) profileLink.href = PROFILE_URL;
    if (copyBtn) copyBtn.addEventListener('click', copyCreatorCode);
    // Changement de langue FR/EN : réafficher le dernier état.
    var langToggle = document.getElementById('mp-lang-toggle');
    if (langToggle) langToggle.addEventListener('click', function () {
      setTimeout(function () {
        if (!lastCreator) return;
        if (lastCreator.unavailable) showCreatorUnavailable();
        else showCreator(lastCreator);
      }, 0);
    });
    refreshCreator();
    document.addEventListener('fame-pin:login', refreshCreator);
    document.addEventListener('fame-pin:logout', function () { lastCreator = null; lastCardRaw = null; hideCreator(); });
    // Retour de visibilité (onglet / fenêtre) : relire le serveur.
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') return;
      if (!loggedIn()) return;
      refreshCreator();
    });
    // Tout parcours de changement de forfait peut déclencher une relecture.
    document.addEventListener('fame-client-card:refresh', function () { refreshCreator(); });
    // Relecture périodique toutes les 5 min tant que la section est visible
    // (la comparaison version/JSON dans refreshCreator évite le re-rendu
    // quand rien n'a changé).
    setInterval(function () {
      if (document.visibilityState === 'hidden') return;
      if (!block || block.hidden) return;
      if (!loggedIn()) return;
      refreshCreator();
    }, 5 * 60 * 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
