/* fame-crypto-e2e.js — MarketPulse — v1.0.0 (2026-12-08)
 *
 * Chiffrement de bout en bout des données compilées des utilisateurs
 * — ordre de Steve (8 déc. 2026) : toutes les informations compilées
 * (profils, messages, statistiques, historiques) doivent être ultra
 * hyper cryptées, avec le chiffrement le plus fort disponible.
 *
 * CE QUI EST CHIFFRÉ (par ce module, côté client) :
 * - Données compilées de l'utilisateur : profil, historique des
 *   positions / ordres / soldes, statistiques, journal des décisions,
 *   messages — chiffrées en AES-256-GCM AVANT tout stockage local
 *   et AVANT tout envoi au serveur (enveloppes chiffrées seulement).
 * - Données au repos : rien en clair en local — IndexedDB ou
 *   localStorage ne contiennent que des enveloppes chiffrées et des
 *   clés enveloppées (wrapped), jamais de clair ni de clé nue.
 * - Données en transit : seuls des enveloppes chiffrées quittent
 *   l'appareil vers le serveur (encryptForTransit).
 * - Clés : échange de clés ECDH P-384 ; la clé privée de l'appareil
 *   est NON EXTRACTABLE et ne quitte JAMAIS l'appareil ; la clé de
 *   coffre (AES-256-GCM) ne voyage qu'enveloppée par AES-KW-256
 *   vers la clé publique d'un autre appareil de l'utilisateur.
 *
 * CE QUI NE PEUT PAS ÊTRE CHIFFRÉ / GARANTI CÔTÉ CLIENT SEUL :
 * - Le serveur doit stocker du chiffré seulement et refuser le
 *   clair (sinon le chiffrement client est contournable) — spec
 *   serveur, travail backend Kit1.
 * - Le serveur doit appliquer la règle vie privée (refus
 *   inter-comptes même pour le rôle « owner ») — ce module ne peut
 *   pas l'imposer au serveur.
 * - La rotation des clés serveur, le KMS et le chiffrement au repos
 *   côté serveur relèvent du backend (Kit1).
 * - Si le serveur servait un JavaScript malveillant, le chiffrement
 *   client serait contourné : la confiance dans le code servi reste
 *   nécessaire (d'où la vérification du code en ligne).
 * - La récupération multi-appareils exige l'échange de la clé de
 *   coffre enveloppée (exportWrappedVaultKey) : sans autre appareil
 *   et sans sauvegarde de la clé, les données chiffrées sont
 *   perdues si l'appareil est perdu (aucune porte dérobée).
 * - PERSISTANCE DES CLÉS : les clés (paire ECDH de l'appareil) ne
 *   persistent que via IndexedDB. Sans IndexedDB (repli localStorage),
 *   la clé de l'appareil est limitée à la session : les enveloppes
 *   stockées lors d'une session précédente deviennent illisibles
 *   (échec fermé, jamais de clair). Tous les navigateurs modernes
 *   ont IndexedDB ; le repli ne sert qu'à ne jamais écrire de clair.
 *
 * ALGORITHMES (WebCrypto, les plus forts disponibles) :
 * - Chiffrement des données : AES-256-GCM, IV aléatoire 96 bits.
 * - Échange de clés : ECDH, courbe P-384.
 * - Dérivation : HKDF-SHA-384 (sel + info versionnés).
 * - Enveloppement de clé : AES-KW-256.
 * - Empreinte de clé : SHA-384.
 *
 * ÉCHEC FERMÉ : sans WebCrypto (contexte non sécurisé, navigateur
 * ancien), le module refuse de stocker ou d'envoyer des données
 * personnelles — il n'écrit JAMAIS de clair en repli.
 */
(function () {
  "use strict";

  var VERSION = "1.0.0";
  var APP = "marketpulse";
  var CURVE = "P-384";
  var DB_NAME = "fame-e2e-marketpulse";
  var DB_VERSION = 1;
  var STORE_KEYS = "keys";
  var STORE_VAULT = "vault";
  var LS_WRAPPED_DEK = "mp-e2e:wrapped-dek";
  var LS_WRAPPED_DEK_OLD = "mp-e2e:wrapped-dek-old";
  var LS_KID = "mp-e2e:kid";
  var LS_KID_OLD = "mp-e2e:kid-old";
  var LS_GEN = "mp-e2e:generation";
  var LS_VAULT_PREFIX = "mp-e2e:vault:";

  var G = (typeof window !== "undefined") ? window
    : (typeof globalThis !== "undefined" ? globalThis : this);

  /* ---------- état en mémoire (jamais persisté en clair) ---------- */
  var subtle = null;
  var deviceKeys = null;      /* { publicKey, privateKey } ECDH P-384 */
  var vaultKey = null;        /* CryptoKey AES-256-GCM (clé de coffre) */
  var vaultKid = null;        /* identifiant de génération, ex. "mp-v1-a1b2c3d4" */
  var oldVaultKey = null;     /* génération précédente (déchetteries serveur) */
  var oldVaultKid = null;
  var backend = "none";       /* "indexeddb" | "localstorage" | "none" */
  var readyPromise = null;

  /* ---------- base64url pur (aucune dépendance) ---------- */
  var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function b64uEncode(bytes) {
    var out = "";
    var i;
    for (i = 0; i + 2 < bytes.length; i += 3) {
      var n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
      out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
    }
    var rem = bytes.length - i;
    if (rem === 1) {
      var n1 = bytes[i] << 16;
      out += B64[(n1 >> 18) & 63] + B64[(n1 >> 12) & 63];
    } else if (rem === 2) {
      var n2 = (bytes[i] << 16) | (bytes[i + 1] << 8);
      out += B64[(n2 >> 18) & 63] + B64[(n2 >> 12) & 63] + B64[(n2 >> 6) & 63];
    }
    return out.replace(/\+/g, "-").replace(/\//g, "_");
  }
  function b64uDecode(str) {
    var s = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
    var bytes = [];
    var i;
    for (i = 0; i + 3 < s.length; i += 4) {
      var n = (B64.indexOf(s[i]) << 18) | (B64.indexOf(s[i + 1]) << 12) |
        (B64.indexOf(s[i + 2]) << 6) | B64.indexOf(s[i + 3]);
      bytes.push((n >> 16) & 255, (n >> 8) & 255, n & 255);
    }
    var rem = s.length - i;
    if (rem === 2) {
      var n2 = (B64.indexOf(s[i]) << 18) | (B64.indexOf(s[i + 1]) << 12);
      bytes.push((n2 >> 16) & 255);
    } else if (rem === 3) {
      var n3 = (B64.indexOf(s[i]) << 18) | (B64.indexOf(s[i + 1]) << 12) |
        (B64.indexOf(s[i + 2]) << 6);
      bytes.push((n3 >> 16) & 255, (n3 >> 8) & 255);
    }
    return new Uint8Array(bytes);
  }
  function utf8Encode(str) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str);
    var u = unescape(encodeURIComponent(str));
    var a = new Uint8Array(u.length);
    for (var i = 0; i < u.length; i++) a[i] = u.charCodeAt(i);
    return a;
  }
  function utf8Decode(buf) {
    if (typeof TextDecoder !== "undefined") return new TextDecoder().decode(buf);
    var s = "";
    for (var i = 0; i < buf.length; i++) s += String.fromCharCode(buf[i]);
    return decodeURIComponent(escape(s));
  }
  function concatBytes(a, b) {
    var out = new Uint8Array(a.length + b.length);
    out.set(a, 0);
    out.set(b, a.length);
    return out;
  }
  function hex(bytes, len) {
    var out = "";
    var n = len || bytes.length;
    for (var i = 0; i < n; i++) {
      var h = bytes[i].toString(16);
      out += h.length === 1 ? "0" + h : h;
    }
    return out;
  }
  function randomBytes(n) {
    var a = new Uint8Array(n);
    if (G.crypto && G.crypto.getRandomValues) G.crypto.getRandomValues(a);
    else throw new Error("e2e_no_random");
    return a;
  }
  function lsGet(k) {
    try { return G.localStorage ? G.localStorage.getItem(k) : null; } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { if (G.localStorage) G.localStorage.setItem(k, v); } catch (e) {}
  }
  function lsRemove(k) {
    try { if (G.localStorage) G.localStorage.removeItem(k); } catch (e) {}
  }
  function lsKeys(prefix) {
    var out = [];
    try {
      if (!G.localStorage) return out;
      for (var i = 0; i < G.localStorage.length; i++) {
        var k = G.localStorage.key(i);
        if (k && k.indexOf(prefix) === 0) out.push(k);
      }
    } catch (e) {}
    return out;
  }
  function emit(name, detail) {
    try {
      if (G.document && typeof G.CustomEvent !== "undefined") {
        G.document.dispatchEvent(new G.CustomEvent(name, { detail: detail || {} }));
      }
    } catch (e) {}
  }

  /* ---------- support ---------- */
  function supported() {
    try {
      var c = G.crypto || (typeof crypto !== "undefined" ? crypto : null);
      if (!c || !c.subtle) return false;
      if (typeof G.isSecureContext !== "undefined" && G.isSecureContext === false) return false;
      return true;
    } catch (e) { return false; }
  }
  function needSubtle() {
    if (!subtle) {
      var c = G.crypto || (typeof crypto !== "undefined" ? crypto : null);
      subtle = c && c.subtle ? c.subtle : null;
    }
    if (!subtle) throw new Error("e2e_unsupported");
    return subtle;
  }

  /* ---------- IndexedDB (préféré) ---------- */
  function idbAvailable() {
    try { return typeof G.indexedDB !== "undefined" && !!G.indexedDB; } catch (e) { return false; }
  }
  function idbOpen() {
    return new Promise(function (resolve, reject) {
      try {
        var req = G.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(STORE_KEYS)) db.createObjectStore(STORE_KEYS);
          if (!db.objectStoreNames.contains(STORE_VAULT)) db.createObjectStore(STORE_VAULT);
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error || new Error("idb_open_failed")); };
      } catch (e) { reject(e); }
    });
  }
  function idbReq(store, mode, fn) {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx;
        try { tx = db.transaction(store, mode); } catch (e) { try { db.close(); } catch (e2) {} reject(e); return; }
        var st = tx.objectStore(store);
        var req;
        try { req = fn(st); } catch (e) { try { db.close(); } catch (e2) {} reject(e); return; }
        req.onsuccess = function () { var v = req.result; try { db.close(); } catch (e) {} resolve(v); };
        req.onerror = function () { try { db.close(); } catch (e) {} reject(req.error || new Error("idb_failed")); };
      });
    });
  }
  function kvGet(store, key) {
    if (backend === "indexeddb") return idbReq(store, "readonly", function (st) { return st.get(key); });
    if (store === STORE_KEYS) {
      /* Les objets CryptoKey ne survivent pas à JSON : sans
         IndexedDB, la clé de l'appareil n'est pas persistée
         (session seulement, voir l'en-tête). */
      if (key === "device") return Promise.resolve(undefined);
      var map = {
        "wrapped-dek": LS_WRAPPED_DEK,
        "kid": LS_KID,
        "generation": LS_GEN,
        "wrapped-dek-old": LS_WRAPPED_DEK_OLD,
        "kid-old": LS_KID_OLD
      };
      var raw = lsGet(map[key] || ("mp-e2e:key:" + key));
      return Promise.resolve(raw == null ? undefined : JSON.parse(raw));
    }
    var env = lsGet(LS_VAULT_PREFIX + key);
    return Promise.resolve(env == null ? undefined : JSON.parse(env));
  }
  function kvPut(store, key, value) {
    if (backend === "indexeddb") return idbReq(store, "readwrite", function (st) { return st.put(value, key); });
    if (store === STORE_KEYS) {
      if (key === "device") return Promise.resolve(); /* non persistée sans IndexedDB */
      var map = {
        "wrapped-dek": LS_WRAPPED_DEK,
        "kid": LS_KID,
        "generation": LS_GEN,
        "wrapped-dek-old": LS_WRAPPED_DEK_OLD,
        "kid-old": LS_KID_OLD
      };
      lsSet(map[key] || ("mp-e2e:key:" + key), JSON.stringify(value));
      return Promise.resolve();
    }
    lsSet(LS_VAULT_PREFIX + key, JSON.stringify(value));
    return Promise.resolve();
  }
  function kvDelete(store, key) {
    if (backend === "indexeddb") return idbReq(store, "readwrite", function (st) { return st.delete(key); });
    if (store === STORE_KEYS) { lsRemove(LS_WRAPPED_DEK); return Promise.resolve(); }
    lsRemove(LS_VAULT_PREFIX + key);
    return Promise.resolve();
  }
  function kvKeys(store) {
    if (backend === "indexeddb") return idbReq(store, "readonly", function (st) { return st.getAllKeys(); });
    if (store === STORE_VAULT) {
      return Promise.resolve(lsKeys(LS_VAULT_PREFIX).map(function (k) { return k.slice(LS_VAULT_PREFIX.length); }));
    }
    return Promise.resolve([]);
  }
  function kvClear(store) {
    if (backend === "indexeddb") return idbReq(store, "readwrite", function (st) { return st.clear(); });
    if (store === STORE_VAULT) {
      lsKeys(LS_VAULT_PREFIX).forEach(function (k) { lsRemove(k); });
    } else {
      [LS_WRAPPED_DEK, LS_WRAPPED_DEK_OLD, LS_KID, LS_KID_OLD, LS_GEN].forEach(function (k) { lsRemove(k); });
    }
    return Promise.resolve();
  }

  /* ---------- clés ---------- */
  /* Clé privée de l'appareil : ECDH P-384, NON EXTRACTABLE.
     Elle ne quitte jamais l'appareil — aucun export possible. */
  function ensureDeviceKeys() {
    if (deviceKeys) return Promise.resolve(deviceKeys);
    return kvGet(STORE_KEYS, "device").then(function (stored) {
      if (stored && stored.publicKey && stored.privateKey) {
        deviceKeys = stored;
        return deviceKeys;
      }
      return needSubtle().generateKey(
        { name: "ECDH", namedCurve: CURVE },
        false, /* clé privée NON extractable */
        ["deriveKey", "deriveBits"]
      ).then(function (kp) {
        deviceKeys = kp;
        return kvPut(STORE_KEYS, "device", kp).then(function () { return kp; });
      });
    });
  }
  /* KEK de l'appareil : ECDH(soi, soi) -> HKDF-SHA-384 -> AES-KW-256.
     Ne sert qu'à envelopper la clé de coffre au repos. */
  function deriveKek(peerPublicKey) {
    var s = needSubtle();
    return s.deriveBits(
      { name: "ECDH", public: peerPublicKey },
      deviceKeys.privateKey,
      384
    ).then(function (bits) {
      return s.importKey("raw", bits, { name: "HKDF" }, false, ["deriveKey"]);
    }).then(function (base) {
      return s.deriveKey(
        {
          name: "HKDF",
          hash: "SHA-384",
          salt: utf8Encode("fame-e2e-kek-v1:" + APP),
          info: utf8Encode("fame-e2e-kek")
        },
        base, { name: "AES-KW", length: 256 }, false, ["wrapKey", "unwrapKey"]
      );
    });
  }
  function wrapDek(dekKey, peerPublicKey) {
    var s = needSubtle();
    return deriveKek(peerPublicKey).then(function (kek) {
      return s.wrapKey("raw", dekKey, kek, "AES-KW");
    }).then(function (wrapped) { return b64uEncode(new Uint8Array(wrapped)); });
  }
  function unwrapDek(wrappedB64, peerPublicKey) {
    var s = needSubtle();
    return deriveKek(peerPublicKey).then(function (kek) {
      return s.unwrapKey(
        "raw", b64uDecode(wrappedB64), kek, "AES-KW",
        { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]
      );
    });
  }
  function dekFingerprint(dekKey) {
    var s = needSubtle();
    return s.exportKey("raw", dekKey).then(function (raw) {
      return s.digest("SHA-384", raw);
    }).then(function (d) { return hex(new Uint8Array(d), 8); });
  }
  function ensureVaultKey() {
    if (vaultKey) return Promise.resolve({ kid: vaultKid });
    return Promise.all([
      kvGet(STORE_KEYS, "wrapped-dek"),
      kvGet(STORE_KEYS, "kid"),
      kvGet(STORE_KEYS, "generation"),
      kvGet(STORE_KEYS, "wrapped-dek-old"),
      kvGet(STORE_KEYS, "kid-old")
    ]).then(function (vals) {
      var wrapped = vals[0], kid = vals[1], gen = vals[2];
      var wrappedOld = vals[3], kidOld = vals[4];
      var chain = Promise.resolve();
      if (wrappedOld && kidOld) {
        chain = chain.then(function () {
          return unwrapDek(wrappedOld, deviceKeys.publicKey).then(function (k) {
            oldVaultKey = k; oldVaultKid = kidOld;
          }).catch(function () { oldVaultKey = null; oldVaultKid = null; });
        });
      }
      if (wrapped && kid) {
        return chain.then(function () {
          return unwrapDek(wrapped, deviceKeys.publicKey).then(function (k) {
            vaultKey = k; vaultKid = kid;
            return { kid: kid };
          }).catch(function () {
            /* Clé de l'appareil perdue / changée : l'ancienne clé de
               coffre est indéchiffrable. Échec fermé : on repart
               d'une nouvelle clé de coffre (les anciennes enveloppes
               restent illisibles, jamais déchiffrées en clair). */
            wrapped = null; kid = null;
            return null;
          });
        }).then(function (r) {
          if (r) return r;
          return generateFreshVaultKey();
        });
      }
      /* Première génération : nouvelle clé de coffre, enveloppée. */
      return chain.then(function () { return generateFreshVaultKey(); });
    });
  }
  function generateFreshVaultKey() {
    return needSubtle().generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"])
      .then(function (dek) {
        return dekFingerprint(dek).then(function (fp) {
          var g = 0;
          return kvGet(STORE_KEYS, "generation").then(function (gv) {
            g = (parseInt(gv, 10) || 0) + 1;
            var newKid = "mp-v" + g + "-" + fp;
            return wrapDek(dek, deviceKeys.publicKey).then(function (w) {
              return Promise.all([
                kvPut(STORE_KEYS, "wrapped-dek", w),
                kvPut(STORE_KEYS, "kid", newKid),
                kvPut(STORE_KEYS, "generation", g)
              ]).then(function () {
                vaultKey = dek; vaultKid = newKid;
                return { kid: newKid };
              });
            });
          });
        });
      });
  }

  /* ---------- enveloppes AES-256-GCM ---------- */
  function encryptWithKey(key, kid, obj) {
    var s = needSubtle();
    var iv = randomBytes(12);
    var plain = utf8Encode(JSON.stringify(obj));
    return s.encrypt({ name: "AES-GCM", iv: iv }, key, plain).then(function (ct) {
      return {
        v: 1, app: APP, kid: kid, alg: "AES-256-GCM",
        iv: b64uEncode(iv), ct: b64uEncode(new Uint8Array(ct))
      };
    });
  }
  function decryptWithKey(key, env) {
    var s = needSubtle();
    return s.decrypt(
      { name: "AES-GCM", iv: b64uDecode(env.iv) },
      key, b64uDecode(env.ct)
    ).then(function (plain) {
      return JSON.parse(utf8Decode(new Uint8Array(plain)));
    });
  }
  function keyForKid(kid) {
    if (kid === vaultKid) return vaultKey;
    if (kid === oldVaultKid) return oldVaultKey;
    return null;
  }
  function encryptJSON(obj) {
    if (!supported()) return Promise.reject(new Error("e2e_unsupported"));
    return init().then(function () { return encryptWithKey(vaultKey, vaultKid, obj); });
  }
  function decryptEnvelope(env) {
    if (!supported()) return Promise.reject(new Error("e2e_unsupported"));
    if (!env || env.app !== APP || env.alg !== "AES-256-GCM" || !env.iv || !env.ct) {
      return Promise.reject(new Error("e2e_bad_envelope"));
    }
    return init().then(function () {
      var key = keyForKid(env.kid);
      if (!key) return Promise.reject(new Error("e2e_unknown_kid"));
      return decryptWithKey(key, env);
    });
  }
  /* Alias d'intention : ce qui part vers le serveur est toujours
     une enveloppe chiffrée ; ce qui en revient est déchiffré ici. */
  function encryptForTransit(obj) { return encryptJSON(obj); }
  function decryptFromTransit(env) { return decryptEnvelope(env); }

  /* ---------- coffre local : rien en clair au repos ---------- */
  function storeCompiled(kind, obj) {
    if (!supported()) return Promise.reject(new Error("e2e_unsupported"));
    if (!kind) return Promise.reject(new Error("e2e_no_kind"));
    return encryptJSON(obj).then(function (env) {
      return kvPut(STORE_VAULT, String(kind), env).then(function () { return env.kid; });
    });
  }
  function readCompiled(kind) {
    if (!supported()) return Promise.reject(new Error("e2e_unsupported"));
    return kvGet(STORE_VAULT, String(kind)).then(function (env) {
      if (!env) return null;
      return decryptEnvelope(env);
    });
  }
  function deleteCompiled(kind) {
    return kvDelete(STORE_VAULT, String(kind));
  }
  function listCompiled() {
    return kvKeys(STORE_VAULT);
  }

  /* ---------- échange multi-appareils (clé enveloppée seulement) ---------- */
  function publicKeyJwk() {
    return init().then(function () {
      return needSubtle().exportKey("jwk", deviceKeys.publicKey);
    });
  }
  function importPeerPublicKey(jwk) {
    return needSubtle().importKey(
      "jwk", jwk, { name: "ECDH", namedCurve: CURVE }, true, []
    );
  }
  /* Enveloppe la clé de coffre vers la clé publique d'un autre
     appareil de l'utilisateur. La clé privée ne voyage jamais ;
     seule la clé de coffre enveloppée (AES-KW) est transmise. */
  function exportWrappedVaultKey(peerPublicJwk) {
    return init().then(function () {
      return importPeerPublicKey(peerPublicJwk);
    }).then(function (peerPub) {
      return wrapDek(vaultKey, peerPub).then(function (wrapped) {
        return { kid: vaultKid, wrapped: wrapped, alg: "ECDH-P-384+HKDF-SHA-384+AES-KW-256" };
      });
    });
  }
  function importWrappedVaultKey(wrapped, peerPublicJwk) {
    return init().then(function () {
      return importPeerPublicKey(peerPublicJwk);
    }).then(function (peerPub) {
      return unwrapDek(wrapped, peerPub);
    }).then(function (dek) {
      return dekFingerprint(dek).then(function (fp) {
        var g = 0;
        try { g = parseInt(lsGet(LS_GEN), 10) || 0; } catch (e) {}
        g += 1;
        var newKid = "mp-v" + g + "-" + fp;
        return wrapDek(dek, deviceKeys.publicKey).then(function (w) {
          var prevWrapped = null, prevKid = null;
          return kvGet(STORE_KEYS, "wrapped-dek").then(function (pw) { prevWrapped = pw; return kvGet(STORE_KEYS, "kid"); }).then(function (pk) {
            prevKid = pk;
            var ops = [
              kvPut(STORE_KEYS, "wrapped-dek", w),
              kvPut(STORE_KEYS, "kid", newKid),
              kvPut(STORE_KEYS, "generation", g)
            ];
            if (prevWrapped && prevKid) {
              ops.push(kvPut(STORE_KEYS, "wrapped-dek-old", prevWrapped));
              ops.push(kvPut(STORE_KEYS, "kid-old", prevKid));
            }
            return Promise.all(ops);
          }).then(function () {
            oldVaultKey = vaultKey; oldVaultKid = vaultKid;
            vaultKey = dek; vaultKid = newKid;
            emit("fame-e2e:rotated", { oldKid: oldVaultKid, newKid: newKid });
            return { kid: newKid };
          });
        });
      });
    });
  }

  /* ---------- rotation ---------- */
  function rotateVaultKey() {
    if (!supported()) return Promise.reject(new Error("e2e_unsupported"));
    var oldKid = null;
    var oldKey = null;
    return init().then(function () {
      var s = needSubtle();
      oldKid = vaultKid;
      oldKey = vaultKey;
      return s.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
    }).then(function (dek) {
      return dekFingerprint(dek).then(function (fp) {
        var g = 0;
        return kvGet(STORE_KEYS, "generation").then(function (gv) {
          g = (parseInt(gv, 10) || 0) + 1;
          var newKid = "mp-v" + g + "-" + fp;
          return wrapDek(dek, deviceKeys.publicKey).then(function (w) {
            return kvGet(STORE_KEYS, "wrapped-dek").then(function (prevWrapped) {
              return kvGet(STORE_KEYS, "kid").then(function (prevKid) {
                var ops = [
                  kvPut(STORE_KEYS, "wrapped-dek", w),
                  kvPut(STORE_KEYS, "kid", newKid),
                  kvPut(STORE_KEYS, "generation", g)
                ];
                if (prevWrapped && prevKid) {
                  ops.push(kvPut(STORE_KEYS, "wrapped-dek-old", prevWrapped));
                  ops.push(kvPut(STORE_KEYS, "kid-old", prevKid));
                }
                return Promise.all(ops).then(function () {
                  oldVaultKey = vaultKey; oldVaultKid = vaultKid;
                  vaultKey = dek; vaultKid = newKid;
                  /* Re-chiffre tout le coffre local avec la nouvelle clé. */
                  return listCompiled().then(function (kinds) {
                    var chain = Promise.resolve(0);
                    kinds.forEach(function (kind) {
                      chain = chain.then(function (n) {
                        return kvGet(STORE_VAULT, kind).then(function (env) {
                          if (!env) return n;
                          return decryptWithKey(oldKey, env).then(function (obj) {
                            return encryptWithKey(dek, newKid, obj);
                          }).then(function (newEnv) {
                            return kvPut(STORE_VAULT, kind, newEnv).then(function () { return n + 1; });
                          });
                        });
                      });
                    });
                    return chain.then(function (n) {
                      emit("fame-e2e:rotated", { oldKid: oldKid, newKid: newKid, reencrypted: n });
                      return { oldKid: oldKid, newKid: newKid, reencrypted: n, keptOld: !!oldVaultKid };
                    });
                  });
                });
              });
            });
          });
        });
      });
    });
  }

  /* ---------- révocation locale ---------- */
  function wipe() {
    var counts = { vault: 0, keys: 0 };
    return listCompiled().then(function (kinds) {
      counts.vault = kinds.length;
      return kvClear(STORE_VAULT);
    }).then(function () {
      return kvClear(STORE_KEYS);
    }).then(function () {
      counts.keys = 1;
      deviceKeys = null; vaultKey = null; vaultKid = null;
      oldVaultKey = null; oldVaultKid = null; readyPromise = null;
      emit("fame-e2e:wiped", {});
      return counts;
    });
  }

  function status() {
    return {
      version: VERSION,
      app: APP,
      supported: supported(),
      backend: backend,
      persistentKeys: backend === "indexeddb",
      kid: vaultKid,
      oldKid: oldVaultKid,
      hasDeviceKey: !!deviceKeys,
      algorithms: {
        data: "AES-256-GCM",
        keyExchange: "ECDH P-384",
        derivation: "HKDF-SHA-384",
        keyWrap: "AES-KW-256",
        fingerprint: "SHA-384"
      }
    };
  }

  function init() {
    if (readyPromise) return readyPromise;
    readyPromise = new Promise(function (resolve, reject) {
      if (!supported()) {
        backend = "none";
        reject(new Error("e2e_unsupported"));
        return;
      }
      backend = idbAvailable() ? "indexeddb" : "localstorage";
      ensureDeviceKeys()
        .then(function () { return ensureVaultKey(); })
        .then(function (r) {
          emit("fame-e2e:ready", { kid: r.kid, backend: backend });
          resolve({ supported: true, backend: backend, kid: r.kid });
        })
        .catch(function (e) { readyPromise = null; reject(e); });
    });
    return readyPromise;
  }

  var api = {
    version: VERSION,
    app: APP,
    supported: supported,
    init: init,
    status: status,
    publicKeyJwk: publicKeyJwk,
    encryptJSON: encryptJSON,
    decryptEnvelope: decryptEnvelope,
    encryptForTransit: encryptForTransit,
    decryptFromTransit: decryptFromTransit,
    storeCompiled: storeCompiled,
    readCompiled: readCompiled,
    deleteCompiled: deleteCompiled,
    listCompiled: listCompiled,
    exportWrappedVaultKey: exportWrappedVaultKey,
    importWrappedVaultKey: importWrappedVaultKey,
    rotateVaultKey: rotateVaultKey,
    wipe: wipe,
    /* Exposés pour les tests uniquement : jamais de clé privée ici. */
    _b64uEncode: b64uEncode,
    _b64uDecode: b64uDecode,
    /* Test uniquement : renvoie la poignée de clé privée (objet
       CryptoKey non extractable — la matière de clé ne sort pas). */
    _testPrivateKey: function () { return deviceKeys ? deviceKeys.privateKey : null; }
  };

  if (typeof G !== "undefined") {
    G.FameCryptoE2E = api;
    try {
      if (G.document && G.document.readyState !== "loading") {
        init().catch(function () {});
      } else if (G.document) {
        G.document.addEventListener("DOMContentLoaded", function () {
          init().catch(function () {});
        });
      }
    } catch (e) {}
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
