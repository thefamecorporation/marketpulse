
/* NDAX — chemin de test de bout en bout (serveur — version courante lue sur /api/health).
   Aucune clé n'est jamais affichée ni conservée dans la page : les champs
   mot de passe sont vidés après envoi. Toute erreur du serveur s'affiche
   telle quelle (jamais de valeur inventée). */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return (window.Fame && Fame.esc) ? Fame.esc(s) : String(s == null ? '' : s).replace(/[&<>\"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(cents) { if (cents == null || isNaN(cents)) return '—'; return (cents / 100).toFixed(2) + ' $ CA'; }
  function msg(t, isErr) { var el = $('ndax-msg'); if (el) { el.textContent = t || ''; el.style.color = isErr ? 'var(--down)' : ''; } }
  async function ndaxCall(path, opts) {
    opts = opts || {};
    var headers = { 'Content-Type': 'application/json' };
    if (window.FamePin && FamePin.authHeaders) { var a = FamePin.authHeaders(); for (var k in a) headers[k] = a[k]; }
    var out = await window.Fame.fetchRaw(path, { method: opts.method || 'GET', headers: headers, body: opts.body ? JSON.stringify(opts.body) : undefined, timeoutMs: opts.timeoutMs || 15000 });
    var data = null; try { data = await out.response.json(); } catch (e) { data = null; }
    if (!out.response.ok) { var err = new Error((data && (data.message || data.error)) || ('HTTP ' + out.response.status)); err.status = out.response.status; err.code = data && data.error; throw err; }
    return data;
  }
  async function ensureElevated(label) {
    if (window.FamePin && FamePin.isElevated && FamePin.isElevated()) return true;
    if (window.FamePin && FamePin.elevate) { try { await FamePin.elevate(label || 'Vérifiez vos deux PIN pour cette action NDAX.'); return !!(window.FamePin.isElevated && FamePin.isElevated()); } catch (e) { msg('Vérification PIN requise : ' + (e && e.message ? e.message : 'annulée.'), true); return false; } }
    return false;
  }
  /* Ligne de statut de la boucle autonome (volet 4, porté sur la tête R36).
     Source de vérité : /api/ndax/status (auto_enabled). Dernier cycle et
     décision : /api/ndax/decisions?limit=1 (repli) ou /api/ndax/auto-loop
     (serveur v1.3.35, champs next_cycle_at/last_cycle_at/last_decision).
     B2 (2026-12-04) : quand le serveur répond autonomous: false, AUCUN
     « prochain cycle estimé » n'est affiché — la boucle n'est pas branchée
     côté serveur (message explicite + renvoi vers « Lancer un cycle »).
     Prochain cycle sans endpoint serveur (ancien serveur, endpoint absent)
     = estimation locale (dernier cycle + 15 min) — le mot « estimé » est
     affiché tel quel. La boucle tourne côté serveur toutes les 15 min ;
     le bouton « Lancer un cycle » (ndax-auto-tick) reste un cycle immédiat
     manuel qui ne coupe pas la boucle. */
  var AUTO_LOOP_INTERVAL_MS = 15 * 60 * 1000; /* boucle serveur : 15 min */
  var autoEnabled = null; /* dernier état connu du serveur (null = inconnu) */
  function syncAutoToggle() {
    var btn = $('ndax-auto-toggle'); if (!btn) return;
    btn.textContent = autoEnabled ? 'Désactiver l’auto-action' : 'Activer l’auto-action';
    btn.setAttribute('aria-pressed', autoEnabled ? 'true' : 'false');
  }
  function renderStatus(s) {
    var logged = window.FamePin && FamePin.isLoggedIn && FamePin.isLoggedIn();
    $('ndax-status-value').textContent = !logged ? 'Non connecté' : (s.source === 'none' ? 'Non configuré' : 'Connecté');
    $('ndax-status-note').textContent = !logged ? 'Connectez-vous (section PIN) pour voir le statut.'
      : (s.source === 'owner_env' ? 'Clés owner configurées côté serveur (lecture + trading).'
      : s.source === 'user_stored' ? 'Vos clés sont enregistrées (chiffrées côté serveur).'
      : 'Aucune clé : saisissez vos clés ci-dessous (clients) — le owner utilise les secrets du serveur.');
    $('ndax-kill-value').textContent = s.kill_armed ? 'Armé' : 'Désarmé (session)';
    $('ndax-auto-state').textContent = 'Auto-action : ' + (s.auto_enabled ? 'activée.' : 'désactivée.') + (s.test_done ? ' Premier ordre test déjà placé.' : ' Premier ordre test pas encore placé.');
    autoEnabled = !!s.auto_enabled;
    syncAutoToggle();
    var rp = $('ndax-risk-profile'); if (rp) rp.value = s.risk_profile || 'prudent';
    var rm = $('ndax-risk-mode'); if (rm) rm.value = s.risk_mode || 'manuel';
    $('ndax-keys-state').textContent = s.source === 'user_stored'
      ? 'Clés enregistrées — lecture : ' + (s.read_fp || '?') + ' · trading : ' + (s.trade_fp || '?') + ' (empreintes seulement, jamais les clés).'
      : s.source === 'owner_env' ? 'Clés owner actives côté serveur — ce formulaire ne s’applique pas à ce compte.'
      : 'Aucune clé enregistrée pour ce compte.';
  }
  async function loadStatus() {
    try { var s = await ndaxCall('/api/ndax/status'); renderStatus(s); return s; }
    catch (e) { msg('Statut NDAX indisponible : ' + e.message, true); return null; }
  }
  function renderBalance(b) {
    $('ndax-balance-value').textContent = money(b.total_cad_cents);
    $('ndax-balance-note').textContent = 'Lu le ' + new Date(b.fetched_at).toLocaleString('fr-CA') + (b.unpriced && b.unpriced.length ? ' · sans prix : ' + b.unpriced.join(', ') : '');
    var rows = (b.positions || []).map(function (p) {
      return '<tr><td>' + esc(p.currency) + '</td><td style="text-align:right">' + esc(String(p.available)) + '</td><td style="text-align:right">' + money(p.value_cad_cents) + '</td></tr>';
    }).join('');
    $('ndax-balance-out').innerHTML = '<table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:left">Actif</th><th style="text-align:right">Disponible</th><th style="text-align:right">Valeur</th></tr></thead><tbody>' + rows + '</tbody></table><p class="small muted">Source : ' + esc(b.source || '') + ' · total ' + money(b.total_cad_cents) + '.</p>';
  }
  async function loadBalance() {
    try { var b = await ndaxCall('/api/ndax/balance', { timeoutMs: 60000 }); renderBalance(b); msg('Solde lu sur NDAX.'); }
    catch (e) {
      if (e.code === 'ndax_user_id_missing') msg('UserId NDAX manquant : enregistrez-le une fois ci-dessus (section 2).', true);
      else if (e.code === 'ndax_not_configured') msg('Aucune clé NDAX : enregistrez vos clés (section 1) ou, pour Steve, vérifiez les secrets du serveur.', true);
      else msg('Solde illisible : ' + e.message, true);
    }
  }
  async function loadOrders() {
    var box = $('ndax-orders-live'); if (!box) return;
    try {
      var d = await ndaxCall('/api/ndax/orders?limit=10');
      var rows = (d.orders || []).map(function (o) {
        return '<tr><td>' + esc(o.created_at ? o.created_at.slice(0, 19).replace('T', ' ') : '') + '</td><td>' + esc(o.symbol) + ' ' + esc(o.side) + '</td><td style="text-align:right">' + money(o.amount_cents) + '</td><td>' + esc(o.status) + (o.ndax_order_id ? ' #' + esc(o.ndax_order_id) : '') + '</td></tr>';
      }).join('');
      box.innerHTML = rows ? '<table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:left">Heure</th><th style="text-align:left">Ordre</th><th style="text-align:right">Montant</th><th style="text-align:left">Statut</th></tr></thead><tbody>' + rows + '</tbody></table>' : 'Aucun ordre réel envoyé pour l’instant.';
    } catch (e) { box.textContent = 'Ordres indisponibles : ' + e.message; }
  }
  async function loadDecisions() {
    var box = $('ndax-decisions-out'); if (!box) return;
    try {
      var d = await ndaxCall('/api/ndax/decisions?limit=5');
      var rows = (d.decisions || []).map(function (x) {
        return '<li>' + esc(x.created_at ? x.created_at.slice(0, 19).replace('T', ' ') : '') + ' — ' + esc(x.symbol) + ' : <strong>' + esc(x.signal) + '</strong> — ' + esc(x.reason || '') + (x.executed ? ' · ordre exécuté' : '') + '</li>';
      }).join('');
      box.innerHTML = rows ? '<strong>Dernières décisions d’analyse :</strong><ul>' + rows + '</ul>' : 'Aucune décision enregistrée.';
    } catch (e) { box.textContent = 'Décisions indisponibles : ' + e.message; }
  }
  function fmtTime(iso) { try { return new Date(iso).toLocaleString('fr-CA'); } catch (e) { return ''; } }
  function fmtClock(iso) { try { return new Date(iso).toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function renderLoop(loop, last, failed) {
    var box = $('ndax-auto-loop'); if (!box) return;
    var enabled = (loop && loop.enabled != null) ? !!loop.enabled : autoEnabled;
    var head = 'Boucle autonome / Autonomous loop : ' + (enabled ? 'active' : 'inactive') + ' — ';
    if (failed) { box.textContent = head + 'dernier cycle : indisponible (statut indisponible).'; return; }
    var lastAt = (loop && loop.last_cycle_at) || (last && last.created_at) || null;
    var lastSig = (loop && loop.last_decision) ? loop.last_decision : last;
    var lastTxt = lastAt
      ? ('dernier cycle : ' + fmtTime(lastAt) + (lastSig ? ' — ' + (lastSig.symbol ? lastSig.symbol + ' : ' : '') + (lastSig.signal || '') + (lastSig.reason ? ' — ' + lastSig.reason : '') + (lastSig.executed ? ' · ordre exécuté' : '') : ''))
      : 'dernier cycle : aucun cycle enregistré.';
    var nextTxt;
    if (!enabled) { nextTxt = 'prochain cycle : — (activez l’auto-action pour démarrer la boucle).'; }
    else if (loop && loop.autonomous === false) { nextTxt = 'boucle autonome : non branchée côté serveur — utilisez « Lancer un cycle » pour un cycle manuel.'; }
    else if (loop && loop.next_cycle_at) { nextTxt = 'prochain cycle estimé : ' + fmtClock(loop.next_cycle_at) + ' (toutes les 15 min).'; }
    else if (lastAt) {
      var next = new Date(lastAt).getTime() + AUTO_LOOP_INTERVAL_MS;
      nextTxt = next > Date.now()
        ? 'prochain cycle estimé : ' + fmtClock(next) + ' (toutes les 15 min).'
        : 'prochain cycle estimé : imminent (dernier cycle à ' + fmtClock(lastAt) + ', boucle toutes les 15 min).';
    }
    else { nextTxt = 'prochain cycle estimé : dans les 15 prochaines minutes (boucle toutes les 15 min).'; }
    box.textContent = head + nextTxt + ' · ' + lastTxt;
  }
  async function loadLoopStatus() {
    var box = $('ndax-auto-loop'); if (!box) return;
    try {
      var loop = await ndaxCall('/api/ndax/auto-loop');
      renderLoop(loop, null, false); return;
    } catch (e) { /* endpoint absent sur ce serveur : estimation locale */ }
    try {
      var d = await ndaxCall('/api/ndax/decisions?limit=1');
      renderLoop(null, (d.decisions || [])[0] || null, false);
    } catch (e2) { renderLoop(null, null, true); }
  }
  function bind(id, fn) { var el = $(id); if (el) el.addEventListener('click', function () { fn().catch(function (e) { msg(e.message || String(e), true); }); }); }
  function bindChange(id, fn) { var el = $(id); if (el) el.addEventListener('change', function () { fn().catch(function (e) { msg(e.message || String(e), true); }); }); }
  /* Confirmation dans la page (deux clics) — remplace le confirm() natif,
     qui peut être invisible / non validé dans certains navigateurs
     (ex. navigateur cloud) et bloquer silencieusement l'action.
     1er clic : arme la confirmation (libellé changé, retour auto après 10 s).
     2e clic : exécute l'action. */
  function twoStep(id, confirmText, fn) {
    var armed = false, timer = null;
    return async function () {
      var btn = $(id); if (!btn) return;
      if (!armed) {
        armed = true;
        btn.dataset.origText = btn.textContent;
        btn.textContent = confirmText;
        msg('Cliquez à nouveau sur le bouton pour confirmer.');
        timer = setTimeout(function () { armed = false; if (btn.dataset.origText != null) btn.textContent = btn.dataset.origText; }, 10000);
        return;
      }
      if (timer) { clearTimeout(timer); timer = null; }
      armed = false;
      if (btn.dataset.origText != null) btn.textContent = btn.dataset.origText;
      await fn();
    };
  }
  bind('ndax-balance-btn', async function () { await loadBalance(); });
  bind('ndax-matrix-btn', async function () {
    var d = await ndaxCall('/api/ndax/test-matrix');
    var rows = (d.instruments || []).filter(function (r) { return r.feasible || r.symbol === 'BTC/CAD'; }).slice(0, 12).map(function (r) {
      return '<tr><td>' + esc(r.symbol) + '</td><td style="text-align:right">' + money(r.price_cad == null ? null : Math.round(r.price_cad * 100)) + '</td><td style="text-align:right">' + money(r.minimum_cad_cents) + '</td><td>' + (r.feasible ? '✓ achetable' : '—') + '</td><td>' + esc(r.reason) + '</td></tr>';
    }).join('');
    $('ndax-matrix-out').innerHTML = '<p>Solde CAD disponible : ' + money(d.available_cad_cents) + ' · ' + esc(d.note || '') + ' · ' + d.feasible_count + ' paire(s) achetable(s) à 5 $.</p><table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:left">Paire</th><th style="text-align:right">Prix</th><th style="text-align:right">Minimum</th><th style="text-align:left">5 $ ?</th><th style="text-align:left">Raison</th></tr></thead><tbody>' + rows + '</tbody></table>';
    msg('Matrice de test à jour.');
  });
  bind('ndax-analyze-btn', async function () {
    var d = await ndaxCall('/api/ndax/analyze', { method: 'POST', body: { symbol: 'BTC/CAD' } });
    $('ndax-analyze-out').innerHTML = '<p><strong>' + esc(d.signal) + '</strong> — ' + esc(d.reason || '') + '</p><p class="small muted">Prix NDAX : ' + money(d.priceCad == null ? null : Math.round(d.priceCad * 100)) + ' · seuils : repli 24 h ≤ −2 %, retournement 1 h ≥ +0,5 % (avec confirmation), ≤ 3 % du plus bas, volatilité &lt; 5 %.</p>';
    await loadDecisions();
  });
  bind('ndax-keys-save', async function () {
    if (!await ensureElevated('Vérifiez vos deux PIN pour enregistrer vos clés NDAX.')) return;
    var body = {};
    var rk = $('ndax-read-key').value.trim(), rs = $('ndax-read-secret').value, tk = $('ndax-trade-key').value.trim(), ts = $('ndax-trade-secret').value;
    if (rk || rs) { body.read_key = rk; body.read_secret = rs; }
    if (tk || ts) { body.trade_key = tk; body.trade_secret = ts; }
    if (!body.read_key && !body.trade_key) { msg('Indiquez au moins une paire complète (clé + secret).', true); return; }
    var r = await ndaxCall('/api/ndax/keys', { method: 'POST', body: body });
    ['ndax-read-key', 'ndax-read-secret', 'ndax-trade-key', 'ndax-trade-secret'].forEach(function (id) { $(id).value = ''; });
    msg('Clés enregistrées (chiffrées côté serveur). Lecture : ' + (r.read_fp || '—') + ' · trading : ' + (r.trade_fp || '—') + '.');
    await loadStatus();
  });
  bind('ndax-keys-delete', twoStep('ndax-keys-delete', 'Confirmer l’effacement des clés', async function () {
    if (!await ensureElevated('Vérifiez vos deux PIN pour effacer vos clés NDAX.')) return;
    await ndaxCall('/api/ndax/keys', { method: 'DELETE' });
    msg('Clés effacées.');
    await loadStatus();
  }));
  bind('ndax-userid-save', async function () {
    if (!await ensureElevated('Vérifiez vos deux PIN pour enregistrer votre UserId NDAX.')) return;
    var uid = Number($('ndax-user-id').value), email = $('ndax-login-email').value.trim();
    if (!uid || uid <= 0) { msg('Indiquez votre UserId NDAX (nombre positif).', true); return; }
    if (!email || email.indexOf('@') < 0) { msg('Indiquez le courriel de connexion à votre compte NDAX.', true); return; }
    await ndaxCall('/api/ndax/user-id', { method: 'POST', body: { user_id: uid, login_email: email } });
    msg('UserId enregistré. Vous pouvez maintenant lire le solde.');
    await loadStatus();
  });
  bind('ndax-kill-disarm', twoStep('ndax-kill-disarm', 'Confirmer le désarmement', async function () {
    if (!await ensureElevated('Vérifiez vos deux PIN pour désarmer le kill switch (session de test).')) return;
    var r = await ndaxCall('/api/ndax/killswitch', { method: 'POST', body: { armed: false } });
    msg('Kill switch désarmé pour cette session de test.');
    await loadStatus();
  }));
  bind('ndax-kill-arm', async function () {
    await ndaxCall('/api/ndax/killswitch', { method: 'POST', body: { armed: true } });
    msg('Kill switch réarmé : plus aucun ordre ne peut partir.');
    await loadStatus();
  });
  bind('ndax-order-btn', twoStep('ndax-order-btn', 'Confirmer l’ordre test — 5 $', async function () {
    if (!await ensureElevated('Vérifiez vos deux PIN pour placer l’ordre test.')) return;
    var r = await ndaxCall('/api/ndax/order', { method: 'POST', body: { symbol: 'BTC/CAD', side: 'buy', amount_cents: 500, order_type: 'market' } });
    $('ndax-order-out').innerHTML = '<p><strong>Ordre envoyé.</strong> Quantité : ' + esc(String(r.quantity)) + ' BTC · prix de référence : ' + money(r.reference_price_cents) + ' · NDAX #' + esc(String(r.ndax_order_id || '')) + ' · statut : ' + esc(r.status) + '.</p>';
    msg('Ordre test placé — voir la section « Ordres réels » ci-dessous.');
    await loadOrders(); await loadStatus();
  }));
  bindChange('ndax-risk-profile', async function () {
    var v = $('ndax-risk-profile').value;
    if (!await ensureElevated('Vérifiez vos deux PIN pour changer le profil de risque.')) { await loadStatus(); return; }
    await ndaxCall('/api/ndax/risk-profile', { method: 'POST', body: { profile: v } });
    msg('Profil de risque : ' + v + '.');
    await loadStatus();
  });
  bindChange('ndax-risk-mode', async function () {
    var v = $('ndax-risk-mode').value;
    if (!await ensureElevated('Vérifiez vos deux PIN pour changer le mode de risque.')) { await loadStatus(); return; }
    await ndaxCall('/api/ndax/risk-mode', { method: 'POST', body: { mode: v } });
    msg('Mode de risque : ' + v + '.');
    await loadStatus();
  });
  bind('ndax-auto-toggle', async function () {
    if (autoEnabled == null) { var s0 = await loadStatus(); if (!s0) return; }
    var target = !autoEnabled;
    if (!await ensureElevated(target ? 'Vérifiez vos deux PIN pour activer l’auto-action.' : 'Vérifiez vos deux PIN pour désactiver l’auto-action.')) return;
    var btn = $('ndax-auto-toggle'); if (btn) btn.disabled = true;
    try {
      await ndaxCall('/api/ndax/auto', { method: 'POST', body: { enabled: target } });
      msg(target
        ? 'Auto-action activée : elle reste active jusqu’à désactivation manuelle — elle n’achète que quand l’analyse dit BUY (critères explicites).'
        : 'Auto-action désactivée : la boucle autonome est arrêtée.');
      await loadStatus(); await loadLoopStatus();
    } finally { if (btn) btn.disabled = false; }
  });
  bind('ndax-auto-tick', async function () {
    if (!await ensureElevated('Vérifiez vos deux PIN pour lancer un cycle d’auto-action.')) return;
    var r = await ndaxCall('/api/ndax/auto-tick', { method: 'POST', body: {} });
    msg('Cycle terminé : ' + (r.evaluated || 0) + ' symbole(s) évalué(s), ' + (r.buys || 0) + ' achat(s). ' + (r.note || ''));
    await loadDecisions(); await loadOrders(); await loadStatus(); await loadLoopStatus();
  });
  if (window.FamePin && FamePin.isLoggedIn && FamePin.isLoggedIn()) {
    loadStatus().then(function () { loadBalance(); loadOrders(); loadDecisions(); loadLoopStatus(); });
  }
})();
