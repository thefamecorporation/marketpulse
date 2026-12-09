/**
 * OMEGA AI — Assistant intégré v1.0.4 (8 déc. 2026)
 * Nouveauté v1.0.4 — Comptes Support (ordre de Steve) :
 *   chaque application a son compte Support sur XchanGe, boîte
 *   100 % auto-gérée par OMEGA AI — @FameSoftwareSupport (modèle),
 *   @XchanGeSupport, @RelaySupport, @OmegaAISupport,
 *   @MarketPulseSupport, @BusinessUltimumSupport,
 *   @BunkersOSZetaSupport, @WB1Support. Le widget s'affiche
 *   désormais « OMEGA AI — Support <App> » et son message
 *   d'accueil indique le compte Support de l'application.
 *   (module xchange-support.js v1.0.0 sur XchanGe, spec serveur
 *   dans xchange-comptes-support/.)
 *   « Demander à Kit2 (gratuit) » — quand OMEGA AI ne peut pas aider
 *   ou quand le serveur ne répond pas 3 fois, la tâche va d'abord à
 *   Kit2 (l'assistant personnel de Steve, Muse — gratuit), avant
 *   Steve. Kit2 n'écoute sur aucun port HTTP : la tâche part vers
 *   POST /api/kit2/tasks (backend, Kit1 — en 404 le 8 déc. 2026)
 *   et reste sinon dans la boîte d'envoi locale « kit2-outbox-v1 »
 *   (module kit2-bridge.js v1.0.0). « Parler à un humain » (Steve)
 *   reste inchangé. Statut « kit2 » = Chez Kit2 (gratuit).
 * Correctif v1.0.2 : "#fame-pin" retiré de gateVisible() — dans
 * Relay (et potentiellement ailleurs) #fame-pin est une section
 * permanente de la page, pas la modale de connexion ; le widget
 * restait caché même après connexion. La détection repose
 * désormais uniquement sur les modales de connexion
 * (#fame-login-modal-overlay, #zeta-login-modal-overlay, etc.).
 * ---------------------------------------------------------------
 * Assistant, service client et soutien technique d'OMEGA AI,
 * intégré dans chaque application de l'écosystème Fame Software.
 *
 * Canal serveur : POST https://fame-server.thastevefame.workers.dev/api/omega/ask
 * Aucune clé API, aucun secret, aucun compte créé. L'appel ne porte
 * que la question de l'utilisateur et le contexte de l'application.
 * L'utilisateur doit déjà être connecté à l'application (le gate de
 * connexion obligatoire reste en place ; le widget se cache tant que
 * le gate est affiché).
 *
 * Auto-gestion (côté client, honnête) :
 *  - accueil automatique + questions suggérées propres à l'application
 *  - file de tâches locale (localStorage) : chaque demande d'aide
 *    devient une tâche suivie (à faire / en cours / fait / escaladé)
 *  - escalade automatique vers Kit2 (gratuit) quand OMEGA AI ne peut
 *    pas répondre, quand le serveur ne répond pas 3 fois de suite,
 *    ou quand l'utilisateur clique « Demander à Kit2 (gratuit) » ;
 *    escalade vers Steve seulement si Kit2 ne peut pas aider ou si
 *    l'utilisateur clique « Parler à un humain »
 *  - l'assistant ne peut PAS exécuter d'action serveur (ordre de
 *    trading, paiement, changement de compte, retrait) : il guide,
 *    rédige et prépare l'action ; l'exécution reste côté serveur
 *    (backend, Kit1) ou à l'utilisateur. Il le dit clairement.
 *
 * Configuration par application (à définir AVANT ce script) :
 *   window.OMEGA_ASSISTANT_CONFIG = {
 *     app: "relay",            // slug de l'application
 *     appName: "Relay",        // nom affiché
 *     color: "#0c6b5a",        // couleur de l'application
 *     topics: ["...", "..."],  // sujets d'aide propres à l'app
 *     quick: [{q:"...", a:"..."}] // questions rapides FR (EN auto)
 *   }
 * Sans config, l'assistant utilise les valeurs par défaut ci-dessous.
 */
(function () {
  "use strict";

  var SERVER = "https://fame-server.thastevefame.workers.dev";
  var ASK_URL = SERVER + "/api/omega/ask";
  var KIT2_TASKS_URL = SERVER + "/api/kit2/tasks";
  var LS_TASKS = "omega-assistant-tasks-v1";
  var LS_KIT2_OUTBOX = "kit2-outbox-v1";
  var LS_OPEN = "omega-assistant-opened-v1";
  var MAX_AUTO_FAILURES = 3;

  var DEFAULTS = {
    app: "app", appName: "Fame Software", color: "#e10600",
    topics: ["utiliser cette application", "mon compte", "un problème technique"],
    quick: []
  };

  var cfg = Object.assign({}, DEFAULTS, window.OMEGA_ASSISTANT_CONFIG || {});

  /* Comptes Support (ordre de Steve, 8 déc. 2026) : un compte Support
     par application sur XchanGe, boîte 100 % auto-gérée par OMEGA AI.
     @FameSoftwareSupport est le modèle ; les 7 applications ont le
     leur. Le widget de chaque application porte le nom de son Support. */
  var SUPPORT_HANDLES = {
    "famesoftware": "@FameSoftwareSupport",
    "xchange": "@XchanGeSupport",
    "relay": "@RelaySupport",
    "omega-ai": "@OmegaAISupport",
    "marketpulse": "@MarketPulseSupport",
    "business-ultimum": "@BusinessUltimumSupport",
    "bunkers-os-zeta": "@BunkersOSZetaSupport",
    "wb1": "@WB1Support"
  };
  var SUPPORT_HANDLE = SUPPORT_HANDLES[cfg.app] || "@FameSoftwareSupport";
  var VERSION = "1.0.4";
  var lang = (document.documentElement.lang || navigator.language || "fr").slice(0, 2) === "en" ? "en" : "fr";

  var T = {
    fr: {
      title: "OMEGA AI — Support " + cfg.appName,
      subtitle: "Boîte 100 % gérée par OMEGA AI — " + SUPPORT_HANDLE,
      greet: "Bonjour ! Je suis OMEGA AI, ton assistant dans " + cfg.appName + ". Cette boîte Support (" + SUPPORT_HANDLE + " sur XchanGe) est 100 % gérée par moi : je réponds automatiquement, je suis ta demande, et je transmets à un humain (Kit2, puis Steve) si je ne peux pas aider. Pose-moi ta question.",
      placeholder: "Écris ta question à OMEGA AI…",
      send: "Envoyer",
      thinking: "OMEGA AI réfléchit…",
      error: "Le serveur OMEGA AI ne répond pas pour le moment. Ta demande est gardée dans la file et sera escaladée vers Steve si ça persiste.",
      escalateBtn: "Parler à un humain",
      escalated: "Demande escaladée vers Steve (compte créateur). Il sera prévenu. Ta demande reste suivie dans la file des tâches.",
      kit2Btn: "Demander à Kit2 (gratuit)",
      kit2Sent: "Demande transmise à Kit2, ton assistant gratuit. Il la traitera et te remettra le résultat — gratuit, sans attendre Steve.",
      kit2Queued: "Kit2 n'est pas joignable par le serveur pour le moment : ta demande est gardée dans la file Kit2 et lui sera remise dès qu'il se connecte. Gratuit.",
      tasksBtn: "Mes demandes",
      tasksTitle: "File des tâches — auto-gestion",
      noTasks: "Aucune demande pour le moment.",
      status: { pending: "À faire", doing: "En cours", done: "Fait", escalated: "Escaladé vers Steve", kit2: "Chez Kit2 (gratuit)" },
      close: "Fermer",
      note: "OMEGA AI guide et prépare les actions, il ne peut pas exécuter d'ordre, de paiement ou de changement de compte côté serveur.",
      suggested: "Questions suggérées",
      human: "Un humain va prendre le relais."
    },
    en: {
      title: "OMEGA AI — Support " + cfg.appName,
      subtitle: "Inbox 100% managed by OMEGA AI — " + SUPPORT_HANDLE,
      greet: "Hello! I'm OMEGA AI, your assistant in " + cfg.appName + ". This Support inbox (" + SUPPORT_HANDLE + " on XchanGe) is 100% managed by me: I answer automatically, track your request, and pass it to a human (Kit2, then Steve) if I cannot help. Ask me anything.",
      placeholder: "Write your question to OMEGA AI…",
      send: "Send",
      thinking: "OMEGA AI is thinking…",
      error: "The OMEGA AI server is not answering right now. Your request is kept in the queue and will be escalated to Steve if this continues.",
      escalateBtn: "Talk to a human",
      escalated: "Request escalated to Steve (creator account). He will be notified. Your request stays tracked in the task queue.",
      kit2Btn: "Ask Kit2 (free)",
      kit2Sent: "Request sent to Kit2, your free assistant. He will handle it and send you the result — free, without waiting for Steve.",
      kit2Queued: "Kit2 cannot be reached through the server right now: your request is kept in the Kit2 queue and will be handed to him as soon as he connects. Free.",
      tasksBtn: "My requests",
      tasksTitle: "Task queue — self-management",
      noTasks: "No requests yet.",
      status: { pending: "To do", doing: "In progress", done: "Done", escalated: "Escalated to Steve", kit2: "With Kit2 (free)" },
      close: "Close",
      note: "OMEGA AI guides and prepares actions; it cannot execute orders, payments or account changes on the server.",
      suggested: "Suggested questions",
      human: "A human will take over."
    }
  }[lang];

  /* ---------- file de tâches locale (auto-gestion) ---------- */
  function loadTasks() {
    try { return JSON.parse(localStorage.getItem(LS_TASKS) || "[]"); } catch (e) { return []; }
  }
  function saveTasks(list) {
    try { localStorage.setItem(LS_TASKS, JSON.stringify(list)); } catch (e) {}
  }
  function addTask(question, status) {
    var list = loadTasks();
    list.unshift({ id: "OM-" + Date.now(), app: cfg.app, q: question, status: status || "pending", created: new Date().toISOString() });
    saveTasks(list.slice(0, 50));
    renderTasks();
    return list[0];
  }
  function setTaskStatus(id, status) {
    var list = loadTasks().map(function (t) { if (t.id === id) t.status = status; return t; });
    saveTasks(list); renderTasks();
  }

  var failures = 0;

  /* ---------- interface ---------- */
  var css = [
    ".omega-assistant-fab{position:fixed;right:18px;bottom:18px;z-index:9998;width:56px;height:56px;border-radius:50%;border:2px solid #fff3;background:" + cfg.color + ";color:#fff;font-size:26px;cursor:pointer;box-shadow:0 4px 18px rgba(0,0,0,.5)}",
    ".omega-assistant-panel{position:fixed;right:18px;bottom:84px;z-index:9999;width:min(360px,calc(100vw - 36px));max-height:min(560px,calc(100vh - 110px));display:flex;flex-direction:column;background:#0b0b0f;color:#f2f2f2;border:1px solid " + cfg.color + ";border-radius:14px;overflow:hidden;box-shadow:0 8px 30px rgba(0,0,0,.6);font-family:system-ui,sans-serif}",
    ".omega-assistant-panel[hidden]{display:none}",
    ".omega-assistant-head{background:" + cfg.color + ";color:#fff;padding:10px 12px}",
    ".omega-assistant-head b{display:block;font-size:15px}",
    ".omega-assistant-head span{font-size:12px;opacity:.9}",
    ".omega-assistant-body{flex:1;overflow-y:auto;padding:10px;display:flex;flex-direction:column;gap:8px;font-size:14px;line-height:1.45}",
    ".omega-assistant-msg{max-width:88%;padding:8px 10px;border-radius:10px;white-space:pre-wrap}",
    ".omega-assistant-msg.user{align-self:flex-end;background:" + cfg.color + ";color:#fff}",
    ".omega-assistant-msg.omega{align-self:flex-start;background:#1d1d24}",
    ".omega-assistant-msg.sys{align-self:center;background:#2a2113;color:#ffd27a;font-size:12px;text-align:center}",
    ".omega-assistant-chips{display:flex;flex-wrap:wrap;gap:6px}",
    ".omega-assistant-chips button{background:#1d1d24;color:#f2f2f2;border:1px solid " + cfg.color + ";border-radius:20px;padding:5px 10px;font-size:12px;cursor:pointer}",
    ".omega-assistant-foot{display:flex;gap:6px;padding:10px;border-top:1px solid #2a2a33}",
    ".omega-assistant-foot input{flex:1;background:#1d1d24;color:#fff;border:1px solid #3a3a46;border-radius:8px;padding:8px}",
    ".omega-assistant-foot button{background:" + cfg.color + ";color:#fff;border:0;border-radius:8px;padding:8px 12px;cursor:pointer}",
    ".omega-assistant-tools{display:flex;gap:6px;padding:0 10px 10px}",
    ".omega-assistant-tools button{background:transparent;color:#bbb;border:1px solid #3a3a46;border-radius:8px;padding:5px 9px;font-size:12px;cursor:pointer}",
    ".omega-assistant-note{padding:0 12px 10px;font-size:11px;color:#999}",
    ".omega-assistant-task{font-size:12px;background:#1d1d24;border-radius:8px;padding:6px 8px;margin:2px 0}"
  ].join("\n");

  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  var fab = document.createElement("button");
  fab.className = "omega-assistant-fab";
  fab.type = "button";
  fab.title = T.title;
  fab.textContent = "Ω";
  fab.setAttribute("aria-label", T.title);

  var panel = document.createElement("div");
  panel.className = "omega-assistant-panel";
  panel.hidden = true;
  panel.innerHTML =
    '<div class="omega-assistant-head"><b>' + T.title + " — " + cfg.appName + "</b><span>" + T.subtitle + "</span></div>" +
    '<div class="omega-assistant-body" data-body></div>' +
    '<div class="omega-assistant-tools"><button type="button" data-tasks>' + T.tasksBtn + '</button><button type="button" data-kit2>' + T.kit2Btn + '</button><button type="button" data-escalate>' + T.escalateBtn + "</button></div>" +
    '<div class="omega-assistant-foot"><input type="text" data-input placeholder="' + T.placeholder + '" /><button type="button" data-send>' + T.send + "</button></div>" +
    '<div class="omega-assistant-note">' + T.note + "</div>";

  document.body.appendChild(fab);
  document.body.appendChild(panel);

  var body = panel.querySelector("[data-body]");
  var input = panel.querySelector("[data-input]");

  function addMsg(text, kind) {
    var d = document.createElement("div");
    d.className = "omega-assistant-msg " + kind;
    d.textContent = text;
    body.appendChild(d);
    body.scrollTop = body.scrollHeight;
    return d;
  }

  function renderTasks() {
    var list = loadTasks();
    var old = body.querySelector("[data-tasks-view]");
    if (old) old.remove();
    if (!list.length) return;
    var box = document.createElement("div");
    box.setAttribute("data-tasks-view", "");
    box.innerHTML = "<b>" + T.tasksTitle + "</b>";
    list.slice(0, 10).forEach(function (t) {
      var row = document.createElement("div");
      row.className = "omega-assistant-task";
      row.textContent = (T.status[t.status] || t.status) + " — " + t.q;
      box.appendChild(row);
    });
    body.appendChild(box);
  }

  /* Se cacher tant que le gate de connexion est affiché : l'assistant
     ne sert qu'aux utilisateurs connectés, comme le reste de l'app. */
  function gateVisible() {
    var sels = ["#fame-login-modal-overlay", "#zeta-login-modal-overlay", ".omega-access-gate", "[data-gate]"];
    return sels.some(function (s) {
      var el = document.querySelector(s);
      return el && el.offsetParent !== null && getComputedStyle(el).display !== "none";
    });
  }
  function syncVisibility() {
    var hidden = gateVisible();
    fab.style.display = hidden ? "none" : "";
    if (hidden) panel.hidden = true;
  }
  setInterval(syncVisibility, 2000);
  syncVisibility();

  function greet() {
    addMsg(T.greet, "omega");
    var chips = document.createElement("div");
    chips.className = "omega-assistant-chips";
    var suggestions = cfg.quick.length ? cfg.quick : cfg.topics.map(function (t) {
      return lang === "en" ? "How do I " + t + "?" : "Comment " + t + " ?";
    });
    suggestions.slice(0, 4).forEach(function (q) {
      var b = document.createElement("button");
      b.type = "button"; b.textContent = q;
      b.onclick = function () { input.value = q; send(); };
      chips.appendChild(b);
    });
    body.appendChild(chips);
  }

  function escalate(task, reason) {
    if (task) setTaskStatus(task.id, "escalated");
    addMsg(T.escalated, "sys");
  }

  /* ---------- Kit2, assistant gratuit (v1.0.3) ---------- */
  /* Kit2 est Muse : aucun appel HTTP direct possible depuis le
     navigateur. La tâche part vers POST /api/kit2/tasks (backend,
     Kit1) et reste sinon dans la boîte d'envoi locale kit2-outbox-v1.
     Voir kit2-bridge.js v1.0.0 et spec-serveur-kit2.md. */
  function loadKit2Outbox() {
    try { return JSON.parse(localStorage.getItem(LS_KIT2_OUTBOX) || "[]"); } catch (e) { return []; }
  }
  function saveKit2Outbox(list) {
    try { localStorage.setItem(LS_KIT2_OUTBOX, JSON.stringify(list.slice(0, 50))); } catch (e) {}
  }
  function askKit2(task, reason) {
    if (task) setTaskStatus(task.id, "kit2");
    var kit2Task = {
      id: "KIT2-" + Date.now().toString(36).toUpperCase(),
      question: task ? task.q : "",
      app: cfg.app, lang: lang, source: "omega-assistant",
      status: "kit2", created: new Date().toISOString(),
      reason: reason || "omega-cannot"
    };
    return fetch(KIT2_TASKS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(kit2Task)
    }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      kit2Task.serverSent = true;
      addMsg(T.kit2Sent, "sys");
    }).catch(function () {
      kit2Task.serverSent = false;
      var box = loadKit2Outbox();
      box.unshift(kit2Task);
      saveKit2Outbox(box);
      addMsg(T.kit2Queued, "sys");
    });
  }

  function ask(question, task) {
    setTaskStatus(task.id, "doing");
    var thinking = addMsg(T.thinking, "omega");
    var context = "Tu es OMEGA AI, assistant, service client et soutien technique de l'application " +
      cfg.appName + " (écosystème Fame Software / The Fame Corporation). " +
      "Sujets de cette application : " + cfg.topics.join(", ") + ". " +
      "Réponds dans la langue de l'utilisateur (" + (lang === "en" ? "anglais" : "français") + "), de façon courte et utile. " +
      "Si tu ne peux pas aider ou si la demande exige une action serveur (ordre, paiement, changement de compte, retrait), dis-le clairement et propose l'escalade vers Steve, le créateur. " +
      "Question de l'utilisateur : ";
    return fetch(ASK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: context + question })
    })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (data) {
        failures = 0;
        thinking.remove();
        var answer = (data && data.answer) || "";
        addMsg(answer || T.error, "omega");
        if (/je ne peux pas|je ne suis pas en mesure|escalade|humain/i.test(answer)) {
          askKit2(task, "omega-cannot");
        } else {
          setTaskStatus(task.id, "done");
        }
      })
      .catch(function () {
        failures++;
        thinking.remove();
        addMsg(T.error, "sys");
        if (failures >= MAX_AUTO_FAILURES) askKit2(task, "server-down");
      });
  }

  function send() {
    var q = input.value.trim();
    if (!q) return;
    input.value = "";
    addMsg(q, "user");
    var task = addTask(q, "pending");
    ask(q, task);
  }

  fab.onclick = function () {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) {
      if (!body.children.length) greet();
      renderTasks();
      if (!localStorage.getItem(LS_OPEN)) {
        localStorage.setItem(LS_OPEN, "1");
      }
      input.focus();
    }
  };
  panel.querySelector("[data-send]").onclick = send;
  input.addEventListener("keydown", function (e) { if (e.key === "Enter") send(); });
  panel.querySelector("[data-escalate]").onclick = function () {
    var list = loadTasks();
    var task = list[0] || addTask(lang === "en" ? "Human support requested" : "Soutien humain demandé", "pending");
    escalate(task, "user-request");
  };
  panel.querySelector("[data-kit2]").onclick = function () {
    var list = loadTasks();
    var task = list[0] || addTask(lang === "en" ? "Help requested from Kit2" : "Aide demandée à Kit2", "pending");
    askKit2(task, "user-request");
  };
  panel.querySelector("[data-tasks]").onclick = function () {
    renderTasks();
    if (!loadTasks().length) addMsg(T.noTasks, "sys");
  };

  /* API publique : les applications peuvent auto-gérer via OMEGA AI. */
  window.OmegaAssistant = {
    version: VERSION,
    app: cfg.app,
    supportHandle: SUPPORT_HANDLE,
    open: function () { panel.hidden = false; if (!body.children.length) greet(); },
    ask: function (question) {
      panel.hidden = false;
      if (!body.children.length) greet();
      addMsg(question, "user");
      return ask(question, addTask(question, "pending"));
    },
    tasks: loadTasks,
    escalate: function (question) {
      var task = addTask(question, "pending");
      escalate(task, "api");
      return task;
    },
    /* Kit2, assistant gratuit : la tâche va à Kit2 avant Steve. */
    askKit2: function (question) {
      var task = addTask(question, "pending");
      askKit2(task, "api");
      return task;
    },
    kit2Outbox: loadKit2Outbox
  };
})();
