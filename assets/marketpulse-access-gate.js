/* marketpulse-access-gate.js — Connexion OBLIGATOIRE, SANS SKIP, sur MarketPulse
 * v1.2 (2026-12-07) : boite SIMPLE et COMPACTE, style Zeta (Bunkers OS Zeta Secure Login)
 * — fond noir, bordure fine rouge, coins coupes (clip-path), 340 px max, en-tete court
 * (bouclier Fame Software, MARKETPULSE, Login required / Connexion requise), champs
 * sombres a icones, double PIN, inscription repliee par defaut (« Creer un compte »),
 * case « Rester connecte » (comportement existant, sans effet sur la regle d'1 h),
 * pied « Encrypted Session - Quantum TLS 1.4 - Do not share your access credentials ».
 * Regles inchangees : connexion obligatoire sans skip, comptes unifies, deconnexion
 * auto apres 1 h sans utilisation, une seule connexion par compte (la plus recente
 * gagne, specifique a MarketPulse), appareil de confiance de Steve intact.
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
 * v1.3 (2026-12-08) — accueil sans connexion (Safe Browsing) : quand
 *    window.MP_DEFER_LOGIN est vrai, la boite ne s'ouvre PLUS
 *    automatiquement a l'arrivee. La page d'accueil neutre reste
 *    visible, l'application (#main) reste masquee (classe
 *    marketpulse-landing) et la boite n'apparait qu'apres le clic sur
 *    « Se connecter » (MarketPulseGate.openLogin), une fois les
 *    formulaires injectes. Session active : ouverture normale, sans
 *    boite, comme avant. Regles inchangees.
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
  var locked = true, verifiedOnce = false, overlay = null, pinSection = null, pinPlaceholder = null, reconnectMode = false, landingMode = false;

  /* Phase 0.1 (2026-12-08) — sondage PIN allege : plus de minuteur fixe
     a 60 s vers le Worker (GET /api/pin/status). Onglet visible : la
     verification serveur part sur activite seulement (au plus 1x / 5 min).
     Onglet masque : 1 verification / 5 min. Trafic Worker divise par 5.
     Le battement du verrou local (localStorage, 0 requete Worker) garde
     son rythme : il ne depend pas du sondage. */
  var VERIFY_IDLE_MS = 5 * 60 * 1000;       // 5 min : onglet inactif
  var VERIFY_ACTIVE_MIN_MS = 5 * 60 * 1000; // 5 min : delai minimal entre 2 verifications sur activite
  var lastServerVerifyAt = 0;               // horodatage de la derniere verification serveur

  function periodicServerCheck() {
    if (!verifiedOnce) return;
    if (locked && reconnectMode) return; // boite manuelle : on attend le clic « Se reconnecter »
    if (checkExpiry()) return;
    if (window.FameTrustedDevice) FameTrustedDevice.maybeRefresh(); // appareil de confiance : rafraîchissement anticipé (404 tant que le backend ne l'offre pas)
    lastServerVerifyAt = Date.now();
    verify(false);
  }

  function serverCheckOnActivity() {
    if (document.hidden || !verifiedOnce) return;
    var now = Date.now();
    if (now - lastServerVerifyAt < VERIFY_ACTIVE_MIN_MS) return;
    periodicServerCheck();
  }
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
      forgotPw: "Mot de passe oublié", forgotPin: "PIN oublié", reconnectLink: "Se reconnecter",
      forgotPwMsg: "Mot de passe oublié : contactez l'administrateur (Steve) pour le réinitialiser.",
      forgotPinMsg: "PIN oubliés : seul l'administrateur (Steve) peut les réinitialiser. Contactez-le par votre canal habituel.",
      signupShow: "Créer un compte", signupHide: "Masquer l'inscription", stay: "Rester connecté",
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
      forgotPw: "Forgot password", forgotPin: "Forgot PIN", reconnectLink: "Reconnect",
      forgotPwMsg: "Forgot your password? Contact the administrator (Steve) to reset it.",
      forgotPinMsg: "Forgot your PINs? Only the administrator (Steve) can reset them. Contact him through your usual channel.",
      signupShow: "Create an account", signupHide: "Hide sign-up", stay: "Stay signed in",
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
      /* Boite compacte Zeta : fond noir, bordure rouge, coins coupes, 340 px max. */
      "#mp-access-gate-overlay{position:fixed;inset:0;background:rgba(0,0,0,.88);z-index:9995;display:flex;align-items:flex-start;justify-content:center;padding:20px 12px;box-sizing:border-box;overflow-y:auto}" +
      "#mp-access-gate-overlay[hidden]{display:none!important}" +
      "#mp-access-gate-overlay .mp-gate-modal{background:#070707;color:#f2f2f2;border:1px solid #e5484d;border-radius:0;clip-path:polygon(14px 0,100% 0,100% calc(100% - 14px),calc(100% - 14px) 100%,0 100%,0 14px);max-width:340px;width:100%;padding:16px 18px;box-sizing:border-box}" +
      "#mp-access-gate-overlay .mp-gate-brand{display:flex;align-items:center;justify-content:center;gap:8px;color:#e5484d;font-weight:700;font-size:.98rem}" +
      "#mp-access-gate-overlay .mp-gate-brand svg{flex:0 0 auto}" +
      "#mp-access-gate-overlay .mp-gate-app{text-align:center;color:#fff;font-weight:800;letter-spacing:.16em;font-size:1.3rem;line-height:1.2;margin:10px 0 2px;text-transform:uppercase}" +
      "#mp-access-gate-overlay .mp-gate-required{text-align:center;color:#e5484d;font-size:.85rem;margin:0 0 12px}" +
      "#mp-access-gate-overlay .mp-gate-modal h3{margin:0 0 4px;font-size:.92rem;text-align:center;color:#f2f2f2}" +
      "#mp-access-gate-overlay .mp-gate-lede{color:#bdbdbd;font-size:.82rem;margin:0 0 10px;text-align:center}" +
      "#mp-access-gate-overlay[data-mode=\"default\"] .mp-gate-modal h3{display:none}" +
      "#mp-access-gate-overlay[data-mode=\"default\"] .mp-gate-lede{display:none}" +
      "#mp-access-gate-overlay .mp-gate-status{color:#2fbf8f;font-size:.85rem;margin:0 0 10px;min-height:1.2em;text-align:center}" +
      "#mp-access-gate-overlay .mp-gate-status.error{color:#ff6b61}" +
      "#mp-access-gate-overlay #fame-pin{display:block!important;position:static!important;margin:0!important;max-width:none!important;width:100%!important;background:transparent!important;border:0!important;padding:0!important;color:#f2f2f2!important}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-title{display:none}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-lede{display:none}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-panel{margin-top:0;padding-top:0;border-top:0}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-subtitle{font-size:.92rem;margin:0 0 8px;color:#f2f2f2}" +
      "#mp-access-gate-overlay #fame-pin-login .fame-pin-subtitle{display:none}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-label{display:block;font-size:.82rem;font-weight:700;color:#cfcfcf;margin-bottom:6px}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-input{display:block;width:100%;max-width:none;padding:10px 12px;margin-bottom:8px;border:1px solid #3a3a3a;border-radius:6px;background:#141414;color:#f2f2f2;font:inherit;box-sizing:border-box}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-input:focus{outline:none;border-color:#e5484d;box-shadow:0 0 0 1px #e5484d}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-input::placeholder{color:#777}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-btn{appearance:none;padding:10px 16px;border:1px solid #3a3a3a;border-radius:6px;background:#1a1a1a;color:#f2f2f2;font:inherit;font-weight:700;font-size:.92rem;cursor:pointer}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-btn-primary{background:#e5484d;color:#fff;border-color:#e5484d;border-radius:6px}" +
      "#mp-access-gate-overlay #fame-pin-login-btn{width:100%;padding:12px;font-size:1rem}" +
      "#mp-access-gate-overlay #fame-pin-create-account-btn{width:100%;padding:12px}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-note{font-size:.82rem;color:#9a9a9a;margin:8px 0 0}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-status{margin:10px 0 0;font-size:.85rem;color:#2fbf8f}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-status.error{color:#ff6b61}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-group{display:flex;gap:4px;margin-bottom:8px}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-group-label{font-size:.82rem;font-weight:700;color:#cfcfcf;margin:10px 0 6px}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-box{width:32px;height:38px;text-align:center;font-size:1.05rem;padding:4px 0;border:1px solid #3a3a3a;border-radius:6px;background:#141414;color:#f2f2f2;font:inherit}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-box:focus{outline:none;border-color:#e5484d;box-shadow:0 0 0 1px #e5484d}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-keypad{display:grid;grid-template-columns:repeat(3,52px);gap:6px;margin:4px 0 10px}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-key{appearance:none;height:44px;border:1px solid #3a3a3a;border-radius:6px;background:#1a1a1a;color:#f2f2f2;font:inherit;font-weight:700;font-size:1.05rem;cursor:pointer}" +
      "#mp-access-gate-overlay #fame-pin .fame-pin-server-note{border:1px solid #e5484d;border-radius:6px;padding:10px 12px;margin:0 0 12px;font-size:.85rem;background:#1a0b0b;color:#f2f2f2}" +
      "#mp-access-gate-overlay #fame-pin-create-account{display:none}" +
      "#mp-access-gate-overlay.mp-show-signup #fame-pin-create-account{display:block}" +
      "#mp-access-gate-overlay .mp-gate-signup{margin:12px 0 0;padding-top:12px;border-top:1px solid #2a2a2a}" +
      "#mp-access-gate-overlay .mp-gate-signup-toggle{display:block;width:100%;padding:10px 12px;background:transparent;color:#f2f2f2;border:1px solid #3a3a3a;border-radius:6px;font:inherit;font-weight:700;cursor:pointer}" +
      "#mp-access-gate-overlay .mp-gate-signup-toggle:hover{border-color:#e5484d;color:#fff}" +
      "#mp-access-gate-overlay .mp-field{position:relative;margin-bottom:8px}" +
      "#mp-access-gate-overlay .mp-field .fame-pin-input{margin-bottom:0;padding-left:36px;padding-right:36px}" +
      "#mp-access-gate-overlay .mp-field-icon{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:#e5484d;pointer-events:none;display:flex}" +
      "#mp-access-gate-overlay .mp-eye{position:absolute;right:6px;top:50%;transform:translateY(-50%);background:none;border:0;color:#9a9a9a;cursor:pointer;padding:4px;display:flex}" +
      "#mp-access-gate-overlay .mp-eye:hover{color:#f2f2f2}" +
      "#mp-access-gate-overlay .mp-stay{display:flex;align-items:center;gap:8px;color:#cfcfcf;font-size:.88rem;margin:2px 0 10px;cursor:pointer}" +
      "#mp-access-gate-overlay .mp-stay input{accent-color:#e5484d;width:16px;height:16px;margin:0}" +
      "#mp-access-gate-overlay .mp-gate-actions{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}" +
      "#mp-access-gate-overlay .mp-gate-actions .fame-pin-btn{flex:1;padding:9px 10px}" +
      "#mp-access-gate-overlay .mp-gate-links{display:flex;justify-content:center;flex-wrap:wrap;gap:4px 10px;margin-top:12px}" +
      "#mp-access-gate-overlay .mp-gate-links button{background:none;border:0;padding:0;color:#9a9a9a;font:inherit;font-size:.82rem;cursor:pointer;text-decoration:underline}" +
      "#mp-access-gate-overlay .mp-gate-links button:hover{color:#fff}" +
      "#mp-access-gate-overlay .mp-gate-secure{text-align:center;color:#8a8a8a;font-size:.78rem;margin:12px 0 0;line-height:1.4}" +
      "body.marketpulse-locked #main,body.marketpulse-locked .statusbar,body.marketpulse-locked #fame-nav-btn,body.marketpulse-locked #fame-nav-panel,body.marketpulse-locked #fame-nav-overlay,body.marketpulse-locked #fame-pin-modal-open{display:none!important}" +
      "body.marketpulse-landing #main,body.marketpulse-landing .statusbar,body.marketpulse-landing #fame-nav-btn,body.marketpulse-landing #fame-nav-panel,body.marketpulse-landing #fame-nav-overlay,body.marketpulse-landing #fame-pin-modal-open{display:none!important}" +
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
      '<div class="mp-gate-brand"><svg width="22" height="26" viewBox="0 0 24 28" aria-hidden="true"><path d="M12 1 L22 5 V14 C22 21 17.5 25.5 12 27 C6.5 25.5 2 21 2 14 V5 Z" fill="none" stroke="#e5484d" stroke-width="2"/><path d="M12 6 L18 8.5 V14 C18 18.5 15.5 21.5 12 22.5 C8.5 21.5 6 18.5 6 14 V8.5 Z" fill="#e5484d" opacity="0.25"/><path d="M10 9h5M10 13h4M10 9v9" fill="none" stroke="#e5484d" stroke-width="2" stroke-linecap="round"/></svg><span>Fame Software</span></div>' +
      '<div class="mp-gate-app">MARKETPULSE</div>' +
      '<p class="mp-gate-required">Login required \u00b7 Connexion requise</p>' +
      '<h3 id="mp-gate-title"></h3><p class="mp-gate-lede"></p>' +
      '<p class="mp-gate-status" id="mp-gate-status" role="status" aria-live="polite"></p>' +
      '<div id="mp-gate-pin-slot"></div>' +
      '<div class="mp-gate-actions">' +
      '<button type="button" class="fame-pin-btn fame-pin-btn-primary" id="mp-gate-retry"></button>' +
      '<button type="button" class="fame-pin-btn" id="mp-gate-close"></button>' +
      '</div>' +
      '<div class="mp-gate-links"><button type="button" id="mp-gate-forgot-pw"></button><span aria-hidden="true">\u00b7</span><button type="button" id="mp-gate-forgot-pin"></button><span aria-hidden="true">\u00b7</span><button type="button" id="mp-gate-reconnect-link"></button></div>' +
      '<p class="mp-gate-secure">Encrypted Session \u2022 Quantum TLS 1.4 \u2022 Do not share your access credentials</p>' +
      "</div>";
    document.body.appendChild(overlay);
    overlay.querySelector("#mp-gate-retry").addEventListener("click", function () { verify(true); });
    overlay.querySelector("#mp-gate-forgot-pw").addEventListener("click", function () { setStatus(t("forgotPwMsg"), true); });
    overlay.querySelector("#mp-gate-forgot-pin").addEventListener("click", function () { var b = $("fame-pin-forgot-btn"); if (b) { b.click(); } else { setStatus(t("forgotPinMsg"), true); } });
    overlay.querySelector("#mp-gate-reconnect-link").addEventListener("click", function () { verify(true); });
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
    o.dataset.mode = mode || "default";
    reconnectMode = (mode === "reconnect" || mode === "replaced");
    o.classList.remove("mp-show-signup");
    var tg = o.querySelector("#mp-gate-signup-toggle");
    if (tg) { tg.setAttribute("aria-expanded", "false"); tg.textContent = t("signupShow"); }
    var fpw = o.querySelector("#mp-gate-forgot-pw"); if (fpw) fpw.textContent = t("forgotPw");
    var fpin = o.querySelector("#mp-gate-forgot-pin"); if (fpin) fpin.textContent = t("forgotPin");
    var rl = o.querySelector("#mp-gate-reconnect-link"); if (rl) rl.textContent = t("reconnectLink");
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
    decorateLoginBox();
  }

  /* Boite compacte : icones des champs, oeil mot de passe, case « Rester connecte »,
     inscription repliee. Ne touche a aucune logique de fame-pin.js : les champs gardent
     leurs id, la case ne modifie aucune regle (session maintenue pendant l'utilisation,
     deconnexion auto apres 1 h sans activite — elle ne contourne jamais cette regle). */
  var EYE_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  var USER_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  var LOCK_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  function wrapField(input, iconSvg, isPw) {
    if (!input || input.dataset.mpDecorated) return;
    input.dataset.mpDecorated = "1";
    var wrap = document.createElement("div"); wrap.className = "mp-field";
    input.parentNode.insertBefore(wrap, input); wrap.appendChild(input);
    var ic = document.createElement("span"); ic.className = "mp-field-icon"; ic.setAttribute("aria-hidden", "true"); ic.innerHTML = iconSvg; wrap.appendChild(ic);
    if (isPw) {
      var eye = document.createElement("button"); eye.type = "button"; eye.className = "mp-eye";
      eye.setAttribute("aria-label", lang() === "en" ? "Show password" : "Afficher le mot de passe");
      eye.innerHTML = EYE_SVG;
      eye.addEventListener("click", function () { input.type = (input.type === "password") ? "text" : "password"; });
      wrap.appendChild(eye);
    }
  }
  function decorateLoginBox() {
    wrapField($("fame-pin-email"), USER_SVG, false);
    wrapField($("fame-pin-password"), LOCK_SVG, true);
    var loginBtn = $("fame-pin-login-btn");
    if (loginBtn && !$("mp-gate-stay")) {
      var lab = document.createElement("label"); lab.className = "mp-stay";
      var cb = document.createElement("input"); cb.type = "checkbox"; cb.id = "mp-gate-stay"; cb.checked = true;
      lab.appendChild(cb);
      var sp = document.createElement("span"); sp.textContent = t("stay"); lab.appendChild(sp);
      loginBtn.parentNode.parentNode.insertBefore(lab, loginBtn.parentNode);
    }
    var createPanel = $("fame-pin-create-account");
    if (createPanel && !$("mp-gate-signup-toggle")) {
      var wrap = document.createElement("div"); wrap.className = "mp-gate-signup";
      var btn = document.createElement("button"); btn.type = "button"; btn.className = "mp-gate-signup-toggle";
      btn.id = "mp-gate-signup-toggle"; btn.setAttribute("aria-expanded", "false");
      btn.setAttribute("aria-controls", "fame-pin-create-account"); btn.textContent = t("signupShow");
      btn.addEventListener("click", function () {
        var open = overlay.classList.toggle("mp-show-signup");
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        btn.textContent = t(open ? "signupHide" : "signupShow");
        if (open) { var em = $("fame-pin-email-new"); if (em) em.focus(); }
      });
      wrap.appendChild(btn);
      createPanel.parentNode.insertBefore(wrap, createPanel);
    }
  }
  function unmountPinSection() {
    if (pinSection && pinPlaceholder && pinPlaceholder.parentNode) pinPlaceholder.parentNode.insertBefore(pinSection, pinPlaceholder);
  }

  function openLogin() {
    buildOverlay(); applyLabels(); mountPinSection();
    overlay.hidden = false;
    var email = $("fame-pin-email") || $("fame-pin-email-new"); // connexion en haut : le focus va au champ de connexion, pas à l'inscription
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
    landingMode = false;
    document.body.classList.remove("marketpulse-landing");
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
    landingMode = false;
    document.body.classList.remove("marketpulse-landing");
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
    /* Cache client v1.0.0 (fame-cache.js, 8 déc. 2026) : le statut PIN est
       mis en cache 10 min et les appels simultanés sont dédupliqués — le
       gate et FamePin partagent la même vérification au lieu d'en faire
       deux. Les vérifications manuelles (openIfLocked) forcent une
       lecture fraîche ; les vérifications périodiques utilisent le cache.
       Sans fame-cache.js, repli sur l'appel direct (comportement d'avant). */
    var pinStatusPromise = (window.FameCache && FameCache.getPinStatus)
      ? FameCache.getPinStatus(email, headers, openIfLocked)
      : fetch(SERVER + "/api/pin/status?email=" + encodeURIComponent(email), { headers: headers })
          .then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); });
    return pinStatusPromise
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
    if (locked || landingMode) return false;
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
    if (landingMode) return;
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
    if (window.MP_DEFER_LOGIN && !(pinApi() && pinApi().isLoggedIn && pinApi().isLoggedIn())) {
      landingMode = true;
      document.body.classList.add("marketpulse-landing");
    }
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
      lastServerVerifyAt = Date.now(); verify(false);
    });
        /* Phase 0.1 (2026-12-08) — sondage PIN allege : le minuteur fixe
       a 60 s est remplace. Onglet visible : la verification serveur
       part sur activite seulement (serverCheckOnActivity, au plus
       1x / 5 min). Onglet masque : 1 verification / 5 min. */
    setInterval(function () {
      if (!document.hidden) return; // onglet visible : l'activite pilote la verification
      periodicServerCheck();
    }, VERIFY_IDLE_MS);

    /* Battement du verrou local seul (localStorage, 0 requete Worker) :
       rythme inchange (60 s) — la session unique ne depend pas du sondage. */
    setInterval(function () {
      if (!verifiedOnce) return;
      if (locked && reconnectMode) return; // boite manuelle : on attend le clic « Se reconnecter »
      heartbeatClaim();
    }, 60000);
    /* Activite = clic, touche, envoi, navigation. Tant qu’il y en a, la
       session reste active sans limite ; 1 h sans aucune activite ->
       deconnexion automatique. En mode verrouille, l’activite ne
       reconnecte jamais toute seule (boite manuelle). */
    function onActivity() {
      if (locked || landingMode) return;
      if (checkExpiry()) return;
      touchActivity(false);
      serverCheckOnActivity();
    }
    document.addEventListener("pointerdown", onActivity);
    document.addEventListener("keydown", onActivity);
    document.addEventListener("submit", onActivity, true);
    window.addEventListener("hashchange", onActivity);
  }
  /* Accueil sans connexion (2026-12-08) : ouverture de la boite
     seulement apres le clic « Se connecter » (formulaires injectes
     d'abord par la page). Mode reconnexion si une session a deja
     existe ici (expiration 1 h). */
  function openLoginDeferred() {
    landingMode = false;
    document.body.classList.remove("marketpulse-landing");
    lock(hadSession() || lsGet(LS_EXPIRED) === "1" ? "session-expired" : "not-logged-in");
  }
  window.MarketPulseGate = { openLogin: openLoginDeferred };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
