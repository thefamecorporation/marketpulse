/* fame-privacy-lockdown.js — MarketPulse — v1.0.0 (2026-12-08)
 *
 * Verrouillage vie privée — ordre de Steve (8 déc. 2026) : bloquer sur
 * MarketPulse tout accès aux informations personnelles des utilisateurs,
 * MÊME pour le compte créateur de Steve. Aucun accès administrateur ni
 * créateur aux données personnelles d'autrui.
 *
 * RÈGLE DE PORTÉE (à appliquer partout, sans exception de rôle) :
 * - BLOQUÉ : courriel, mot de passe / PIN, téléphone / appareil,
 *   localisation, date de naissance, positions / ordres / soldes /
 *   données de trading d'autrui, informations de paiement, export de
 *   données personnelles d'autrui. Aucun accès administrateur ni
 *   créateur aux données personnelles d'autrui, même le compte
 *   créateur de Steve.
 * - RESTE VISIBLE : nom public / identifiant public, le cas échéant ;
 *   cours de marché publics.
 * - RESTE POSSIBLE : chacun voit et modifie SES propres informations
 *   personnelles et SES propres positions ; statistiques agrégées
 *   anonymes sans identification.
 *
 * PRINCIPE : la règle est fondée sur l'IDENTITÉ, pas sur le rôle.
 * Le compte connecté ne voit que ses propres données. Un compte
 * « owner » / créateur qui demande les données d'un autre compte est
 * refusé exactement comme n'importe quel autre compte.
 *
 * CE QUE FAIT CE MODULE (côté client) :
 * 1. Garde « données personnelles = compte connecté seulement » :
 *    canView(owner) n'autorise que le propriétaire connecté.
 * 2. Masquage des champs privés d'autrui dans le DOM
 *    (attributs data-privacy-owner / data-privacy-field).
 * 3. Refus d'export des données personnelles d'autrui (guardExport).
 * 4. Journalisation locale des tentatives refusées (SANS contenu
 *    privé : action + motif + horodatage seulement, jamais de
 *    courriel, de valeur ni d'identifiant).
 * 5. Révocation : efface les copies locales de données personnelles
 *    d'autrui (revoke()).
 * 6. Garde sur fetch / XHR : bloque les appels aux endpoints de
 *    données personnelles qui nomment un autre compte.
 *
 * LIMITE HONNÊTE : la protection est côté client seulement — elle
 * n'empêche pas un appel direct au serveur. Le serveur doit aussi
 * refuser les lectures inter-comptes, même pour le rôle « owner »
 * (spec : vie-privee-7-apps/docs/SPEC-serveur-vie-privee.md,
 * section MarketPulse — travail backend, Kit1).
 *
 * L'exemple statique du compte de Steve, publié par Steve lui-même
 * dans cette page comme exemple daté, n'est pas une donnée
 * personnelle d'autrui consultée via l'application : il reste
 * visible. Le garde-fou porte sur les données dynamiques par
 * compte (réponses API, exports, nœuds DOM tagués).
 */
(function () {
  "use strict";

  var VERSION = "1.0.0";
  var APP = "marketpulse";

  /* Champs personnels bloqués pour autrui (rappel, voir l'en-tête). */
  var BLOCKED = [
    "courriel",
    "mot de passe / PIN",
    "téléphone / appareil",
    "localisation",
    "date de naissance",
    "positions / ordres / soldes / données de trading d'autrui",
    "informations de paiement",
    "export de données personnelles d'autrui"
  ];
  var VISIBLE = [
    "nom public / identifiant public, le cas échéant",
    "cours de marché publics"
  ];
  var ALLOWED = [
    "chacun voit et modifie SES propres informations personnelles",
    "chacun voit et modifie SES propres positions",
    "statistiques agrégées anonymes sans identification"
  ];

  var LS_DENIED_LOG = "mp-privacy-denied-log";
  var LS_MAX_LOG = 100;
  var MASK_TEXT = "••• masqué — données d’un autre compte";

  /* Préfixes de clés locales qui peuvent contenir des données
     personnelles par compte (revoke() ne touche qu'à celles-ci). */
  var PERSONAL_KEY_PREFIXES = [
    "mp-ndax-",
    "mp-account-",
    "mp-profile-",
    "mp-orders-",
    "mp-balance-",
    "mp-e2e:"
  ];

  /* Endpoints de données personnelles (la garde fetch/XHR ne porte
     que sur ceux-ci ; les endpoints d'authentification — login,
     create, verify, reset — sont exemptés : c'est par eux qu'une
     session commence). */
  var PERSONAL_API = ["/api/ndax/", "/api/accounts/", "/api/pin/"];
  var AUTH_EXEMPT = [
    "/api/accounts/login",
    "/api/accounts/create",
    "/api/pin/verify",
    "/api/pin/reset",
    "/api/pin/status"
  ];
  var OWNER_PARAMS = ["email", "owner", "account", "account_id", "user", "user_id"];

  /* ---------- utilitaires ---------- */
  function normId(v) {
    return String(v == null ? "" : v).trim().toLowerCase();
  }
  function lsGet(k) {
    try { return window.localStorage.getItem(k); } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; }
  }
  function lsRemove(k) {
    try { window.localStorage.removeItem(k); return true; } catch (e) { return false; }
  }
  function nowIso() {
    try { return new Date().toISOString(); } catch (e) { return ""; }
  }

  /* ---------- identité : le compte connecté, et rien d'autre ---------- */
  function currentUser() {
    try {
      if (window.FamePin && FamePin.getEmail) {
        var e = normId(FamePin.getEmail());
        if (e) return e;
      }
    } catch (err) {}
    /* Repli : courriel de session stocké par fame-pin.js. */
    return normId(lsGet("fame-pin-login-email"));
  }
  function isLoggedIn() {
    try {
      if (window.FamePin && FamePin.isLoggedIn) return !!FamePin.isLoggedIn();
    } catch (err) {}
    return !!currentUser();
  }
  function isOwn(owner) {
    var o = normId(owner);
    return !!o && !!currentUser() && o === currentUser();
  }
  function isOther(owner) {
    var o = normId(owner);
    return !!o && !!currentUser() && o !== currentUser();
  }
  /* canView(owner) : sans propriétaire, la donnée est publique
     (cours de marché, nom public) ; avec propriétaire, seul le
     propriétaire connecté peut la voir — le rôle « owner » ne
     change rien. */
  function canView(owner) {
    var o = normId(owner);
    if (!o) return true;
    return isOwn(o);
  }

  /* ---------- masquage ---------- */
  function maskValue(value, kind) {
    if (value == null || value === "") return MASK_TEXT;
    if (kind === "email") return "***@***";
    if (kind === "phone") return "*** *** ****";
    return MASK_TEXT;
  }
  function maskElement(el) {
    if (!el || typeof el.getAttribute !== "function") return false;
    try {
      if (!el.getAttribute("data-privacy-original")) {
        el.setAttribute("data-privacy-original", el.textContent || "");
      }
      el.textContent = MASK_TEXT;
      el.setAttribute("data-privacy-masked", "1");
      el.setAttribute("aria-label", MASK_TEXT);
      return true;
    } catch (e) { return false; }
  }
  function unmaskElement(el) {
    if (!el || typeof el.getAttribute !== "function") return false;
    try {
      if (el.getAttribute("data-privacy-masked") !== "1") return false;
      var orig = el.getAttribute("data-privacy-original");
      if (orig != null) el.textContent = orig;
      el.removeAttribute("data-privacy-masked");
      el.removeAttribute("data-privacy-original");
      el.removeAttribute("aria-label");
      return true;
    } catch (e) { return false; }
  }
  /* Masque les champs privés ([data-privacy-field]) d'un conteneur
     appartenant à un autre compte, ou à personne quand on n'est pas
     connecté. */
  function maskFieldsIn(container) {
    var count = 0;
    try {
      var fields = container.querySelectorAll
        ? container.querySelectorAll("[data-privacy-field]")
        : [];
      for (var i = 0; i < fields.length; i++) {
        if (maskElement(fields[i])) count++;
      }
    } catch (e) {}
    return count;
  }
  function unmaskFieldsIn(container) {
    var count = 0;
    try {
      var fields = container.querySelectorAll
        ? container.querySelectorAll("[data-privacy-field]")
        : [];
      for (var i = 0; i < fields.length; i++) {
        if (unmaskElement(fields[i])) count++;
      }
    } catch (e) {}
    return count;
  }

  /* ---------- balayage du DOM ---------- */
  /* Sémantique de data-privacy-owner :
     - "self"  : contenu du compte connecté seulement. Non connecté
       -> champs privés masqués. Connecté -> champs affichés.
     - "<courriel>" : contenu de ce compte précis. Autre compte
       connecté -> champs privés masqués + tentative journalisée.
     - absent  : contenu public (cours, exemple, simulation). */
  function scrubNode(el) {
    if (!el || typeof el.getAttribute !== "function") return "skip";
    var owner = el.getAttribute("data-privacy-owner");
    if (owner == null) return "public";
    owner = String(owner).trim();
    if (owner === "" || owner.toLowerCase() === "public") return "public";
    if (owner.toLowerCase() === "self") {
      if (!isLoggedIn()) { maskFieldsIn(el); return "masked-anonymous"; }
      unmaskFieldsIn(el);
      return "own";
    }
    if (isOther(owner)) {
      maskFieldsIn(el);
      logDenied("read", "read_other_denied");
      return "masked-other";
    }
    if (isOwn(owner)) { unmaskFieldsIn(el); return "own"; }
    maskFieldsIn(el);
    return "masked-anonymous";
  }
  function scrub(root) {
    var results = { public: 0, own: 0, "masked-other": 0, "masked-anonymous": 0, skip: 0 };
    try {
      var doc = root || document;
      var nodes = doc.querySelectorAll
        ? doc.querySelectorAll("[data-privacy-owner]")
        : [];
      for (var i = 0; i < nodes.length; i++) {
        var r = scrubNode(nodes[i]);
        if (results[r] != null) results[r]++;
      }
    } catch (e) {}
    return results;
  }

  /* ---------- journal des tentatives refusées (sans contenu privé) ---------- */
  /* Une entrée = { ts, app, action, reason } seulement. Jamais de
     courriel, jamais de valeur, jamais d'identifiant : le journal
     prouve le refus sans exposer la donnée convoitée. */
  function getDeniedLog() {
    try {
      var raw = lsGet(LS_DENIED_LOG);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function logDenied(action, reason) {
    var entry = {
      ts: nowIso(),
      app: APP,
      action: String(action || "unknown"),
      reason: String(reason || "denied")
    };
    try {
      var log = getDeniedLog();
      log.push(entry);
      while (log.length > LS_MAX_LOG) log.shift();
      lsSet(LS_DENIED_LOG, JSON.stringify(log));
    } catch (e) {}
    try {
      if (window.console && console.warn) {
        console.warn("[FamePrivacyLockdown] accès refusé :", action, reason);
      }
    } catch (e2) {}
    return entry;
  }
  function clearDeniedLog() {
    return lsRemove(LS_DENIED_LOG);
  }

  /* ---------- gardes lecture / export ---------- */
  function guardRead(owner, kind) {
    if (!owner || isOwn(owner)) return { allowed: true };
    logDenied("read", "read_other_denied");
    return { allowed: false, reason: "read_other_denied", kind: kind || "personal" };
  }
  /* Export : refusé dès que les données appartiennent à un autre
     compte — y compris pour le compte créateur. */
  function guardExport(owner, kind) {
    if (!owner) return { allowed: true };
    if (isOwn(owner)) return { allowed: true };
    logDenied("export", "export_other_denied");
    return { allowed: false, reason: "export_other_denied", kind: kind || "personal" };
  }

  /* ---------- révocation : efface les copies locales d'autrui ---------- */
  /* Ne supprime que les entrées dont le propriétaire stocké est
     connu ET différent du compte connecté. Les entrées du compte
     connecté et les données sans propriétaire (publiques) sont
     conservées. */
  function revokeFrom(storage) {
    var removed = [];
    var kept = 0;
    if (!storage) return { removed: removed, kept: kept };
    var keys = [];
    try {
      for (var i = 0; i < storage.length; i++) keys.push(storage.key(i));
    } catch (e) { return { removed: removed, kept: kept }; }
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j];
      var personal = false;
      for (var p = 0; p < PERSONAL_KEY_PREFIXES.length; p++) {
        if (k.indexOf(PERSONAL_KEY_PREFIXES[p]) === 0) { personal = true; break; }
      }
      if (!personal) continue;
      var raw = null;
      try { raw = storage.getItem(k); } catch (e) { continue; }
      var owner = null;
      try {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          owner = parsed.owner || parsed.email || parsed.account || null;
        }
      } catch (e) { owner = null; }
      if (owner && isOther(owner)) {
        try { storage.removeItem(k); removed.push(k); } catch (e) {}
      } else {
        kept++;
      }
    }
    return { removed: removed, kept: kept };
  }
  function revoke() {
    var out = { removed: [], kept: 0 };
    try {
      var a = revokeFrom(window.localStorage);
      var b = revokeFrom(window.sessionStorage);
      out.removed = a.removed.concat(b.removed);
      out.kept = a.kept + b.kept;
    } catch (e) {}
    if (out.removed.length > 0) {
      logDenied("revoke", "revoked_other_copies:" + out.removed.length);
    }
    return out;
  }

  /* ---------- garde fetch / XHR : bloque les appels nommant autrui ---------- */
  function urlIsPersonal(url) {
    var u = String(url || "");
    for (var i = 0; i < PERSONAL_API.length; i++) {
      if (u.indexOf(PERSONAL_API[i]) !== -1) return true;
    }
    return false;
  }
  function urlIsAuthExempt(url) {
    var u = String(url || "");
    for (var i = 0; i < AUTH_EXEMPT.length; i++) {
      if (u.indexOf(AUTH_EXEMPT[i]) !== -1) return true;
    }
    return false;
  }
  /* Renvoie le propriétaire nommé dans l'URL (paramètres ?email=,
     ?owner=, ?account=...), ou "" si aucun. */
  function ownerNamedInUrl(url) {
    try {
      var u = String(url || "");
      var q = u.split("?")[1] || "";
      q = q.split("#")[0];
      var pairs = q.split("&");
      for (var i = 0; i < pairs.length; i++) {
        var kv = pairs[i].split("=");
        if (kv.length < 2) continue;
        var name = decodeURIComponent(kv[0] || "").toLowerCase();
        if (OWNER_PARAMS.indexOf(name) !== -1) {
          return decodeURIComponent(kv[1] || "");
        }
      }
    } catch (e) {}
    return "";
  }
  /* Décision : { blocked: true/false, reason }. Bloqué si l'appel
     vise un endpoint personnel, nomme un autre compte, ou nomme un
     compte sans session active. Les appels d'authentification et
     les appels sans propriétaire nommé ne sont pas bloqués. */
  function checkRequest(url) {
    if (!urlIsPersonal(url) || urlIsAuthExempt(url)) return { blocked: false };
    var named = ownerNamedInUrl(url);
    if (!named) return { blocked: false };
    if (!isLoggedIn()) {
      logDenied("fetch", "fetch_other_no_session");
      return { blocked: true, reason: "fetch_other_no_session" };
    }
    if (isOther(named)) {
      logDenied("fetch", "fetch_other_denied");
      return { blocked: true, reason: "fetch_other_denied" };
    }
    return { blocked: false };
  }
  function blockedResponse(reason) {
    var body = JSON.stringify({ error: "privacy_other_denied", reason: reason });
    try {
      if (typeof Response !== "undefined") {
        return new Response(body, {
          status: 403,
          headers: { "Content-Type": "application/json" }
        });
      }
    } catch (e) {}
    var err = new Error("privacy_other_denied: " + reason);
    err.code = "privacy_other_denied";
    throw err;
  }
  var fetchGuardInstalled = false;
  function installFetchGuard() {
    if (fetchGuardInstalled) return false;
    fetchGuardInstalled = true;
    try {
      if (typeof window.fetch === "function") {
        var origFetch = window.fetch.bind(window);
        window.fetch = function (input, init) {
          var url = typeof input === "string" ? input : (input && input.url ? input.url : "");
          var check = checkRequest(url);
          if (check.blocked) {
            try { return Promise.resolve(blockedResponse(check.reason)); }
            catch (e) { return Promise.reject(e); }
          }
          return origFetch(input, init);
        };
      }
    } catch (e) {}
    try {
      if (window.XMLHttpRequest && XMLHttpRequest.prototype) {
        var origOpen = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (method, url) {
          this._famePrivacyUrl = url;
          return origOpen.apply(this, arguments);
        };
        var origSend = XMLHttpRequest.prototype.send;
        XMLHttpRequest.prototype.send = function () {
          var check = checkRequest(this._famePrivacyUrl || "");
          if (check.blocked) {
            try {
              if (typeof this.abort === "function") this.abort();
            } catch (e) {}
            var err = new Error("privacy_other_denied: " + check.reason);
            err.code = "privacy_other_denied";
            throw err;
          }
          return origSend.apply(this, arguments);
        };
      }
    } catch (e) {}
    return true;
  }

  /* ---------- initialisation ---------- */
  function init() {
    installFetchGuard();
    var run = function () { scrub(document); };
    try {
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", run);
      } else {
        run();
      }
    } catch (e) {}
    try {
      document.addEventListener("fame-pin:login", function () { scrub(document); });
      document.addEventListener("fame-pin:logout", function () {
        revoke();
        scrub(document);
      });
    } catch (e) {}
    try {
      if (typeof MutationObserver !== "undefined" && document.body) {
        var obs = new MutationObserver(function (mutations) {
          for (var i = 0; i < mutations.length; i++) {
            var added = mutations[i].addedNodes || [];
            for (var j = 0; j < added.length; j++) {
              var n = added[j];
              if (n && n.nodeType === 1) {
                if (n.hasAttribute && n.hasAttribute("data-privacy-owner")) scrubNode(n);
                if (n.querySelectorAll) {
                  var inner = n.querySelectorAll("[data-privacy-owner]");
                  for (var k = 0; k < inner.length; k++) scrubNode(inner[k]);
                }
              }
            }
          }
        });
        obs.observe(document.body, { childList: true, subtree: true });
      }
    } catch (e) {}
    return true;
  }

  var api = {
    version: VERSION,
    app: APP,
    BLOCKED: BLOCKED,
    VISIBLE: VISIBLE,
    ALLOWED: ALLOWED,
    MASK_TEXT: MASK_TEXT,
    currentUser: currentUser,
    isLoggedIn: isLoggedIn,
    isOwn: isOwn,
    isOther: isOther,
    canView: canView,
    maskValue: maskValue,
    maskElement: maskElement,
    unmaskElement: unmaskElement,
    scrubNode: scrubNode,
    scrub: scrub,
    guardRead: guardRead,
    guardExport: guardExport,
    logDenied: logDenied,
    getDeniedLog: getDeniedLog,
    clearDeniedLog: clearDeniedLog,
    revoke: revoke,
    checkRequest: checkRequest,
    installFetchGuard: installFetchGuard,
    init: init
  };

  if (typeof window !== "undefined") {
    window.FamePrivacyLockdown = api;
    try { init(); } catch (e) {}
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
