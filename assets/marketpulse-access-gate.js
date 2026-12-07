/* marketpulse-access-gate.js — Connexion OBLIGATOIRE, SANS SKIP, sur MarketPulse
 * (Steve, 2026-12-07). Adapte omega-access-gate v1.1 (OMEGA AI, commits
 * 9a6f619 / ad6b4d6 / befd45d) au vrai MarketPulse : la section #fame-pin
 * deja en place (assets/fame-pin.js, init app:"marketpulse") est montee
 * dans la boite, donc creation de compte, connexion et double PIN
 * (PIN 1 + PIN 2, modale FamePin, elevate) passent par FamePin — ce
 * fichier ne lit, ne stocke et n’envoie aucun identifiant ni PIN.
 *
 * REGLES :
 * 1. CONNEXION OBLIGATOIRE : la boite s’ouvre AUTOMATIQUEMENT a
 *    l’ouverture quand le compte n’est pas verifie cote serveur
 *    (GET /api/pin/status avec X-Login-Session). Si le serveur ne
 *    repond pas, l’acces reste BLOQUE — aucune connexion inventee.
 * 2. PLUS DE SKIP : aucun bouton « Passer », « Skip », « Continuer sans
 *    connexion », « Plus tard », ni contournement. Fermer la boite la
 *    rouvre avec « Connexion requise ». (Le lien d’accessibilite
 *    « Aller au contenu » de la page n’est PAS un contournement : il
 *    pointe vers #main, masque tant que la boite est ouverte.)
 * 3. SESSION 1 H (comme OMEGA AI) : tant qu’il y a utilisation (clic,
 *    touche, envoi, navigation), la session reste active SANS LIMITE.
 *    Apres 1 HEURE SANS AUCUNE ACTIVITE : DECONNEXION AUTOMATIQUE
 *    (FamePin.logout() — jeton efface) et la boite de RECONNEXION
 *    MANUELLE reapparait a la prochaine ouverture / activite. Aucune
 *    reconnexion automatique silencieuse n’est tentee : seul le clic
 *    sur « Se reconnecter » (ou la reconnexion dans le formulaire)
 *    relance la verification. Seul l’horodatage de derniere activite
 *    est garde en localStorage — jamais un jeton ni un secret.
 * 4. UNE SEULE CONNEXION PAR COMPTE ET PAR APPLICATION (Steve,
 *    2026-12-07) : option choisie = LA PLUS RECENTE GAGNE, LA PREMIERE
 *    EST DECONNECTEE. C’est la plus sure (une session volee / oubliee
 *    meurt des qu’une nouvelle connexion reussit — pas de verrouillage
 *    « zombie ») et la plus simple a verifier cote serveur : une
 *    connexion reussie revoque les jetons precedents du meme compte sur
 *    la meme application, et la verification periodique (60 s) de
 *    l’ancienne session echoue -> boite de reconnexion.
 *    - DEJA EN PLACE ICI (meme navigateur, plusieurs onglets) : chaque
 *      onglet connecte revendique la session (localStorage + canal
 *      BroadcastChannel) ; l’onglet deplace se deconnecte tout seul
 *      avec « Ce compte est déjà connecté sur cette application ».
 *    - PAS ENCORE GARANTI COTE SERVEUR (limite honnete) : le stockage
 *      reel des sessions n’est pas confirme (blocage B2 : table D1
 *      `sessions` ou KV `session:<jeton>` a confirmer par Kit1), la
 *      connexion ne transmet pas l’application et rien ne revoque les
 *      sessions precedentes a la connexion. Tant que le serveur ne
 *      revoque pas, deux appareils / navigateurs differents peuvent
 *      rester connectes en meme temps. TRAVAIL BACKEND RESTANT (Kit1) :
 *      a la connexion, revoquer les sessions non expirees du meme
 *      compte pour la meme application (ou, variante refusee : 409
 *      already_connected — mais elle verrouille l’utilisateur jusqu’a
 *      15 min apres un plantage) ; idealement renvoyer
 *      error:"session_replaced" sur /api/pin/status quand le jeton a
 *      ete remplace — ce gate l’affiche deja tel quel (voir verify()).
 * 5. LIMITE SERVEUR 1 H (honnete) : les sessions serveur durent 15 min
 *    et le jeton vit en sessionStorage (voir assets/fame-pin.js) ; il
 *    n’existe pas d’endpoint de rafraichissement documente. La regle
 *    « actif sans limite tant qu’il y a utilisation » est donc appliquee
 *    par ce gate cote client, mais si le serveur rejette le jeton apres
 *    15 min, la boite de reconnexion reapparait — c’est le comportement
 *    ferme voulu. TRAVAIL BACKEND RESTANT (Kit1) : session d’1 h ou
 *    rafraichissement glissant tant qu’il y a activite verifiee.
 * 6. LIMITE HONNETE (comme OMEGA AI) : le blocage est cote client
 *    seulement — le serveur doit aussi refuser les appels
 *    /api/ndax/* et /api/pin/* sans session (travail backend, Kit1).
 *    Ce fichier ne touche a aucun code trading (assets/ndax.js,
 *    assets/marketpulse.js) : il ne leve aucun plafond, ne deblocage
 *    rien, ne change aucune limite.
 */
(function () {
  "use strict";
  var SERVER = "https://fame-server.thastevefame.workers.dev";
  var APP = "marketpulse";
  /* Appareil de confiance de Steve (owner) — voir assets/fame-trusted-device.js. */
  function trusted() { return window.FameTrustedDevice || null; }
  var SESSION_KEEP_MS = 3600000; // 1 heure apres le dernier travail
  var CLAIM_TTL_MS = 90000; // revendication d’onglet fraiche : 90 s
  var CLAIM_HEARTBEAT_MS = 30000;
  var LS_LAST_ACTIVITY = "mp-last-activity"; // horodatage (ms) — jamais un jeton
  var LS_HAD_SESSION = "mp-had-session"; // "1" si une session a deja ete ouverte ici
  var LS_EXPIRED = "mp-expired"; // "1" si la derniere fin de session est une expiration 1 h
  var LS_REPLACED = "mp-replaced"; // "1" si la session a ete remplacee / refusee (session unique)
  var LS_CLAIM = "mp-session-claim"; // {email, tab, ts} — onglet qui detient la session
  var ACTIVITY_THROTTLE_MS = 30000;
  var TAB_ID = "tab-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  var lastActivityWrite = 0;
  var locked = true, verifiedOnce = false, overlay = null, pinSection = null, pinPlaceholder = null, reconnectMode = false;
  var bc = null;
  try { if ("BroadcastChannel" in window) bc = new BroadcastChannel("marketpulse-session-v1"); } catch (e) { bc = null; }

  var STR = {
    fr: {
      title: "Connexion requise — MarketPulse",
      lede: "MarketPulse est réservé aux comptes inscrits. Connectez-vous ou créez un compte pour voir vos marchés, votre compte et votre connexion NDAX.",
      notLoggedIn: "Vous n’êtes pas connecté. Connectez-vous ou créez un compte ci-dessous.",
      sessionInvalid: "Votre session n’est plus valable côté serveur. Reconnectez-vous.",
      serverDown: "Vérification impossible : le serveur ne répond pas. Accès bloqué — réessayez dans un instant, aucune connexion n’est accordée sans vérification.",
      closeBlocked: "Connexion requise : MarketPulse est réservé aux comptes inscrits et actifs.",
      close: "Fermer", retry: "Revérifier ma connexion",
      reconnectTitle: "Session expirée — Reconnectez-vous",
      reconnectLede: "Votre session MarketPulse est gardée 1 heure après votre dernier travail. Ce délai est dépassé, ou la session n’est plus valable côté serveur : cliquez sur « Se reconnecter » pour reprendre. Aucune reconnexion automatique n’est faite.",
      sessionExpired: "Votre session a expiré après 1 heure sans activité (ou n’est plus valable côté serveur). Cliquez sur « Se reconnecter ».",
      reconnect: "Se reconnecter",
      replacedTitle: "Compte déjà connecté — MarketPulse",
      replacedLede: "Ce compte est déjà connecté sur MarketPulse. Une seule connexion par compte et par application est possible : la plus récente gagne, la précédente est déconnectée.",
      alreadyConnected: "Ce compte est déjà connecté sur cette application (autre onglet ou autre session). Fermez l’autre session, puis reconnectez-vous ici.",
      sessionReplaced: "Une nouvelle connexion de ce compte vient d’ouvrir MarketPulse : cette session a été déconnectée."
    },
    en: {
      title: "Sign-in required — MarketPulse",
      lede: "MarketPulse is for registered accounts only. Sign in or create an account to see your markets, your account and your NDAX connection.",
      notLoggedIn: "You are not signed in. Sign in or create an account below.",
      sessionInvalid: "Your session is no longer valid on the server. Please sign in again.",
      serverDown: "Verification impossible: the server is not answering. Access blocked — try again in a moment; no access is granted without verification.",
      closeBlocked: "Sign-in required: MarketPulse is for registered, active accounts only.",
      close: "Close", retry: "Check my sign-in again",
      reconnectTitle: "Session expired — Reconnect",
      reconnectLede: "Your MarketPulse session is kept for 1 hour after your last work. That time is over, or the session is no longer valid on the server: click “Reconnect” to resume. No automatic reconnection is attempted.",
      sessionExpired: "Your session expired after 1 hour without activity (or is no longer valid on the server). Click “Reconnect”.",
      reconnect: "Reconnect",
      replacedTitle: "Account already signed in — MarketPulse",
      replacedLede: "This account is already signed in to MarketPulse. Only one sign-in per account and per application is allowed: the newest one wins, the previous one is signed out.",
      alreadyConnected: "This account is already signed in to this application (another tab or session). Close the other session, then sign in again here.",
      sessionReplaced: "A new sign-in from this account just opened MarketPulse: this session has been signed out."
    }
  };
  function lang() { return (document.documentElement.lang || "fr").slice(0, 2) === "en" ? "en" : "fr"; }
  function t(k) { return STR[lang()][k] || STR.fr[k]; }
  function $(id) { return document.getElementById(id); }
  function pinApi() { return window.FamePin || null; }

  /* Stockage local : horodatages / marqueurs / revendication d’onglet,
     jamais un jeton, un mot de passe ou un PIN. */
  function lsGet(k) { try { return window.localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { window.localStorage.removeItem(k); } catch (e) {} }
  function hadSession() { return lsGet(LS_HAD_SESSION) === "1"; }
  function markHadSession() { lsSet(LS_HAD_SESSION, "1"); }
  function clearSessionMarkers() { lsDel(LS_HAD_SESSION); lsDel(LS_LAST_ACTIVITY); }
  function readLastActivity() { var n = parseInt(lsGet(LS_LAST_ACTIVITY), 10); return isNaN(n) ? 0 : n; }
  function touchActivity(force) {
    if (locked) return;
    var now = Date.now();
    if (!force && now - lastActivityWrite < ACTIVITY_THROTTLE_MS) return;
    lastActivityWrite = now;
    lsSet(LS_LAST_ACTIVITY, String(now));
  }
  function sessionKeptExpired() {
    if (window.FameTrustedDevice && FameTrustedDevice.isOwnerTrusted()) return false; // appareil de confiance de Steve : pas de déconnexion après 1 h
    var last = readLastActivity();
    return last > 0 && (Date.now() - last) > SESSION_KEEP_MS;
  }

  /* ---------- session unique, meme navigateur (plusieurs onglets) ----------
     La plus recente connexion gagne : l’onglet qui se connecte revendique
     la session ; les autres onglets du meme compte se deconnectent.
     Ne couvre PAS un autre appareil / navigateur : c’est le serveur qui
     doit revoquer (voir l’en-tete). */
  function readClaim() {
    try { var c = JSON.parse(lsGet(LS_CLAIM) || "null"); return (c && c.email && c.tab && c.ts) ? c : null; } catch (e) { return null; }
  }
  function currentEmail() {
    var pin = pinApi();
    return (pin && pin.getEmail && pin.getEmail()) || "";
  }
  function foreignFreshClaim(email) {
    var c = readClaim();
    if (!c || c.tab === TAB_ID) return null;
    if (email && c.email !== email) return null;
    if (Date.now() - c.ts > CLAIM_TTL_MS) return null;
    return c;
  }
  function claimSession() {
    var email = currentEmail();
    if (!email) return;
    var claim = { app: APP, email: email, tab: TAB_ID, ts: Date.now() };
    lsSet(LS_CLAIM, JSON.stringify(claim));
    if (bc) { try { bc.postMessage({ type: "mp-claim", app: APP, email: email, tab: TAB_ID, ts: claim.ts }); } catch (e) {} }
  }
  function releaseClaim() {
    var c = readClaim();
    if (c && c.tab === TAB_ID) lsDel(LS_CLAIM);
  }
  function heartbeatClaim() { if (!locked) claimSession(); }
  function displaceSelf(reason) {
    /* Un autre onglet (ou une nouvelle connexion) a pris la session :
       deconnexion locale immediate, boite « deja connecte ». */
    lsSet(LS_REPLACED, "1");
    releaseClaim();
    var pin = pinApi();
    if (pin && pin.isLoggedIn && pin.isLoggedIn() && pin.logout) { try { pin.logout(); } catch (e) {} }
    lock(reason || "session-replaced");
  }
  function onClaimMessage(msg) {
    if (!msg || msg.app !== APP || msg.type !== "mp-claim" || msg.tab === TAB_ID) return;
    if (locked) return;
    var email = currentEmail();
    if (!email || msg.email !== email) return;
    displaceSelf("session-replaced");
  }
  if (bc) bc.onmessage = function (ev) { onClaimMessage(ev && ev.data); };
  window.addEventListener("storage", function (ev) {
    if (ev.key !== LS_CLAIM || !ev.newValue) return;
    try { var v = JSON.parse(ev.newValue); onClaimMessage({ type: "mp-claim", app: APP, email: v.email, tab: v.tab }); } catch (e) {}
  });

  function injectStyle() {
    if ($("mp-access-gate-style")) return;
    var s = document.createElement("style");
    s.id = "mp-access-gate-style";
    s.textContent =
      "#mp-access-gate-overlay{position:fixed;inset:0;background:rgba(0,0,0,.88);z-index:9995;display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;box-sizing:border-box;overflow-y:auto}" +
      "#mp-access-gate-overlay[hidden]{display:none!important}" +
      "#mp-access-gate-overlay .mp-gate-modal{background:#fff;color:#111;border:1px solid #111;border-radius:16px;max-width:460px;width:100%;padding:20px;box-sizing:border-box}" +
      "#mp-access-gate-overlay .mp-gate-modal h3{margin:0 0 8px;font-size:1.1rem}" +
      "#mp-access-gate-overlay .mp-gate-lede{color:#444;font-size:.92rem;margin:0 0 12px}" +
      "#mp-access-gate-overlay .mp-gate-status{color:#0b6e4f;font-size:.92rem;margin:0 0 12px;min-height:1.2em}" +
      "#mp-access-gate-overlay .mp-gate-status.error{color:#b3261e}" +
      "#mp-access-gate-overlay #fame-pin{display:block!important;position:static!important;margin:0!important;max-width:none!important;width:100%!important}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-title{display:none}" +
      "body.marketpulse-locked #main,body.marketpulse-locked .statusbar,body.marketpulse-locked #fame-nav-btn,body.marketpulse-locked #fame-nav-panel,body.marketpulse-locked #fame-nav-overlay,body.marketpulse-locked #fame-pin-modal-open{display:none!important}" +
      "body.marketpulse-locked #mp-access-gate-overlay{pointer-events:auto;opacity:1}";
    document.head.appendChild(s);
  }

  function buildOverlay() {
    if (overlay) return overlay;
    injectStyle();
    overlay = document.createElement("div");
    overlay.id = "mp-access-gate-overlay";
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="mp-gate-modal" role="dialog" aria-modal="true" aria-labelledby="mp-gate-title">' +
      '<h3 id="mp-gate-title"></h3><p class="mp-gate-lede"></p>' +
      '<p class="mp-gate-status" id="mp-gate-status" role="status" aria-live="polite"></p>' +
      '<div id="mp-gate-pin-slot"></div>' +
      '<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">' +
      '<button type="button" class="fame-pin-btn fame-pin-btn-primary" id="mp-gate-retry"></button>' +
      '<button type="button" class="fame-pin-btn" id="mp-gate-close"></button>' +
      "</div></div>";
    document.body.appendChild(overlay);
    overlay.querySelector("#mp-gate-retry").addEventListener("click", function () { verify(true); });
    overlay.querySelector("#mp-gate-close").addEventListener("click", function () {
      if (locked) { setStatus(t("closeBlocked"), true); setTimeout(function () { if (locked) openLogin(); }, 600); }
      else hideOverlay();
    });
    overlay.addEventListener("click", function (ev) { if (ev.target === overlay && locked) setStatus(t("closeBlocked"), true); });
    return overlay;
  }

  function setStatus(msg, isError) {
    var el = $("mp-gate-status");
    if (el) { el.textContent = msg || ""; el.className = "mp-gate-status" + (isError ? " error" : ""); }
  }
  function applyLabels(mode) {
    var o = buildOverlay();
    reconnectMode = (mode === "reconnect" || mode === "replaced");
    if (mode === "reconnect") {
      o.querySelector("#mp-gate-title").textContent = t("reconnectTitle");
      o.querySelector(".mp-gate-lede").textContent = t("reconnectLede");
      o.querySelector("#mp-gate-retry").textContent = t("reconnect");
    } else if (mode === "replaced") {
      o.querySelector("#mp-gate-title").textContent = t("replacedTitle");
      o.querySelector(".mp-gate-lede").textContent = t("replacedLede");
      o.querySelector("#mp-gate-retry").textContent = t("reconnect");
    } else {
      o.querySelector("#mp-gate-title").textContent = t("title");
      o.querySelector(".mp-gate-lede").textContent = t("lede");
      o.querySelector("#mp-gate-retry").textContent = t("retry");
    }
    o.querySelector("#mp-gate-close").textContent = t("close");
  }

  function mountPinSection() {
    pinSection = $("fame-pin");
    if (!pinSection) return;
    if (!pinPlaceholder) {
      pinPlaceholder = document.createComment("mp-gate: fame-pin placeholder");
      pinSection.parentNode.insertBefore(pinPlaceholder, pinSection);
    }
    var slot = $("mp-gate-pin-slot");
    if (slot && pinSection.parentNode !== slot) slot.appendChild(pinSection);
  }
  function unmountPinSection() {
    if (pinSection && pinPlaceholder && pinPlaceholder.parentNode) pinPlaceholder.parentNode.insertBefore(pinSection, pinPlaceholder);
  }

  function openLogin() {
    buildOverlay(); applyLabels(); mountPinSection();
    overlay.hidden = false;
    var email = $("fame-pin-email-new") || $("fame-pin-email");
    if (email) setTimeout(function () { try { email.focus(); } catch (e) {} }, 100);
  }
  function hideOverlay() { if (overlay) overlay.hidden = true; }

  function setControlsDisabled(disabled) {
    var els = document.querySelectorAll("input,textarea,select,button");
    Array.prototype.forEach.call(els, function (el) {
      if (overlay && overlay.contains(el)) return;
      if (disabled) { if (!el.disabled) { el.dataset.mpGateDisabled = "1"; el.disabled = true; } }
      else if (el.dataset.mpGateDisabled === "1") { delete el.dataset.mpGateDisabled; el.disabled = false; }
    });
  }

  function lock(reason) {
    locked = true;
    document.body.classList.add("marketpulse-locked");
    setControlsDisabled(true);
    buildOverlay();
    if (reason === "session-expired") {
      applyLabels("reconnect"); mountPinSection();
      setStatus(t("sessionExpired"), true);
    } else if (reason === "session-replaced" || reason === "already-connected") {
      applyLabels("replaced"); mountPinSection();
      setStatus(t(reason === "already-connected" ? "alreadyConnected" : "sessionReplaced"), true);
    } else {
      applyLabels(); mountPinSection();
      setStatus(t(reason === "session-invalid" ? "sessionInvalid" : reason === "server-down" ? "serverDown" : "notLoggedIn"), true);
    }
    overlay.hidden = false;
  }
  function unlock() {
    locked = false;
    document.body.classList.remove("marketpulse-locked");
    setControlsDisabled(false);
    hideOverlay();
    unmountPinSection();
    markHadSession();
    lsDel(LS_EXPIRED); lsDel(LS_REPLACED);
    touchActivity(true);
    claimSession();
  }

  function verify(openIfLocked) {
    var pin = pinApi();
    if (!pin || !pin.isLoggedIn) return Promise.resolve("pending");
    if (!pin.isLoggedIn()) {
      if (lsGet(LS_REPLACED) === "1") { lock("session-replaced"); return Promise.resolve("replaced"); }
      lock(lsGet(LS_EXPIRED) === "1" || hadSession() ? "session-expired" : "not-logged-in");
      return Promise.resolve("need-login");
    }
    var email = (pin.getEmail && pin.getEmail()) || "";
    var headers = (pin.authHeaders && pin.authHeaders()) || {};
    return fetch(SERVER + "/api/pin/status?email=" + encodeURIComponent(email), { headers: headers })
      .then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); })
      .then(function (res) {
        verifiedOnce = true;
        if (res.ok && res.data && typeof res.data.role === "string") {
          /* Session unique : si un autre onglet (meme navigateur) detient
             deja une session fraiche pour ce compte, la plus recente
             gagne — cette connexion est refusee. */
          if (foreignFreshClaim(email)) { displaceSelf("already-connected"); return "already-connected"; }
          var td = trusted(); if (td) td.noteVerified(email, res.data.role);
          unlock(); return "open";
        }
        var err = (res.data && res.data.error) || "";
        if (err === "session_replaced" || err === "session_revoked" || err === "already_connected") {
          lsSet(LS_REPLACED, "1"); releaseClaim();
          /* Session rejetee par le serveur : on efface le jeton local avant
             de verrouiller, sinon la modale n'affiche plus le formulaire
             de connexion (voir branche 401/404 ci-dessous). */
          if (pin && pin.isLoggedIn && pin.isLoggedIn() && pin.logout) { try { pin.logout(); } catch (e) {} }
          lock("session-replaced"); return "session-replaced";
        }
        if (res.status === 401 || res.status === 404) {
          var td = trusted(); if (td) { td.clearMirror(); td.noteLocked(); }
          /* Session rejetee par le serveur : on efface le jeton local avant
             de verrouiller, sinon la modale n'affiche plus le formulaire
             de connexion (fame-pin.js cache le panneau compte tant qu'un
             jeton est present). Le miroir de l'appareil de confiance est
             deja efface ci-dessus : pas de restauration du jeton. */
          if (pin && pin.isLoggedIn && pin.isLoggedIn() && pin.logout) { try { pin.logout(); } catch (e) {} }
          lock(hadSession() || lsGet(LS_EXPIRED) === "1" ? "session-expired" : "session-invalid"); return "session-invalid";
        }
        lock("server-down"); return "server-down";
      })
      .catch(function () { verifiedOnce = true; lock("server-down"); return "server-down"; });
  }

  /* Expiration 1 h : DECONNEXION AUTOMATIQUE (jeton efface) puis boite
     de reconnexion MANUELLE. Jamais de reconnexion silencieuse. */
  function expireSession() {
    lsSet(LS_EXPIRED, "1");
    releaseClaim();
    var pin = pinApi();
    if (pin && pin.isLoggedIn && pin.isLoggedIn() && pin.logout) { try { pin.logout(); } catch (e) {} }
    lock("session-expired");
  }
  function checkExpiry() {
    if (locked) return false;
    if (sessionKeptExpired()) { expireSession(); return true; }
    return false;
  }

  /* Ouverture : reprise sans clic tant que la derniere activite date de
     moins d’1 h, boite de reconnexion MANUELLE sinon (session connue
     mais delai depasse / plus valable), boite de connexion automatique
     pour un visiteur jamais connecte. En mode reconnexion, AUCUNE
     verification automatique n’est tentee : seul le clic sur
     « Se reconnecter » (ou la connexion dans le formulaire) relance
     la verification. */
  function resumeOrReconnect() {
    var pin = pinApi();
    if (!pin || !pin.isLoggedIn) return;
    if (pin.isLoggedIn()) {
      if (sessionKeptExpired()) { expireSession(); return; }
      verify(true);
    } else if (hadSession() || lsGet(LS_EXPIRED) === "1") {
      lock("session-expired");
    } else {
      verify(true);
    }
  }

  function start() {
    var td = trusted(); if (td) td.init({ app: APP }); // appareil de confiance : enregistrement + restauration du miroir de session
    buildOverlay(); applyLabels();
    if (pinApi() && pinApi().isLoggedIn) { resumeOrReconnect(); }
    else {
      var tries = 0;
      var timer = setInterval(function () {
        tries++;
        if (pinApi() && pinApi().isLoggedIn) { clearInterval(timer); resumeOrReconnect(); }
        else if (tries > 40) { clearInterval(timer); lock("server-down"); }
      }, 500);
    }
    document.addEventListener("fame-pin:login", function () { setTimeout(function () { verify(true); }, 300); });
    document.addEventListener("fame-pin:logout", function () {
      var td = trusted();
      if (td && td.handleLogoutEvent()) { setTimeout(function () { verify(true); }, 400); return; } // appareil de confiance : la déconnexion est annulée, on revérifie
      releaseClaim();
      if (lsGet(LS_REPLACED) === "1" || lsGet(LS_EXPIRED) === "1") { setTimeout(function () { if (locked) return; lock(lsGet(LS_REPLACED) === "1" ? "session-replaced" : "session-expired"); }, 400); return; }
      clearSessionMarkers();
      setTimeout(function () { verify(true); }, 400);
    });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden || !verifiedOnce) return;
      if (locked && reconnectMode) return; // boite manuelle : on attend le clic « Se reconnecter »
      if (checkExpiry()) return;
      verify(false);
    });
    setInterval(function () {
      if (!verifiedOnce) return;
      if (locked && reconnectMode) return; // boite manuelle : on attend le clic « Se reconnecter »
      heartbeatClaim();
      if (checkExpiry()) return;
      if (window.FameTrustedDevice) FameTrustedDevice.maybeRefresh(); // appareil de confiance : rafraîchissement anticipé (404 tant que le backend ne l'offre pas)
      verify(false);
    }, 60000);
    /* Activite = clic, touche, envoi, navigation. Tant qu’il y en a, la
       session reste active sans limite ; 1 h sans aucune activite ->
       deconnexion automatique. En mode verrouille, l’activite ne
       reconnecte jamais toute seule (boite manuelle). */
    function onActivity() {
      if (locked) return;
      if (checkExpiry()) return;
      touchActivity(false);
    }
    document.addEventListener("pointerdown", onActivity);
    document.addEventListener("keydown", onActivity);
    document.addEventListener("submit", onActivity, true);
    window.addEventListener("hashchange", onActivity);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
