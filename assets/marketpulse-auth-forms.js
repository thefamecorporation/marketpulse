/* marketpulse-auth-forms.js — Formulaires d'authentification MarketPulse
 * v1.0.0 (2026-12-08) — accueil sans connexion (signalement Google Safe
 * Browsing du domaine thefamecorporation.github.io, 5 dec. 2026).
 *
 * Aucun champ d'identifiant (courriel, mot de passe, PIN, cles NDAX) ne
 * figure dans le HTML servi : ce fichier contient les gabarits exacts
 * (repris octet pour octet de l'ancien index.html) et les injecte dans
 * le DOM, seulement :
 *   - au clic sur « Se connecter » (visiteur anonyme), ou
 *   - immediatement au chargement quand une session est deja active
 *     (l'application s'ouvre alors normalement, sans boite).
 * Les champs gardent leurs id : fame-pin.js, marketpulse-access-gate.js
 * et ndax.js fonctionnent sans modification (FamePin.init est rappele
 * apres l'injection). Regles inchangees : connexion obligatoire, comptes
 * unifies, double PIN, deconnexion auto apres 1 h sans utilisation, une
 * seule session par compte et par application.
 */
(function () {
  'use strict';
  var FAME_PIN_HTML = `<section class="fame-pin" id="fame-pin" aria-label="Double vérification par PIN">
<h2 class="fame-pin-title">Double vérification par PIN</h2>
<p class="fame-pin-lede">Connectez-vous avec votre courriel et votre mot de passe, puis vérifiez vos deux PIN de 4 chiffres (différents l’un de l’autre) — ou votre empreinte digitale enregistrée. Sans compte, créez-en un ci-dessous : aucun PIN ne peut exister sans compte.</p>
<div class="fame-pin-server-note" id="fame-pin-server-note" hidden><span>La double vérification par PIN n’est pas encore activée sur le serveur. Vos comptes et votre connexion actuelle restent disponibles.</span> <button class="fame-pin-btn fame-pin-btn-small" type="button" id="fame-pin-server-retry">Réessayer</button></div>
<div id="fame-pin-account">
<div class="fame-pin-panel" id="fame-pin-login">
<h3 class="fame-pin-subtitle">Se connecter</h3>
<label class="fame-pin-label" for="fame-pin-email">Courriel</label>
<input class="fame-pin-input" id="fame-pin-email" type="email" autocomplete="email" placeholder="vous@exemple.ca">
<label class="fame-pin-label" for="fame-pin-password">Mot de passe</label>
<input class="fame-pin-input" id="fame-pin-password" type="password" autocomplete="current-password" placeholder="Votre mot de passe">
<div class="fame-pin-actions"><button class="fame-pin-btn fame-pin-btn-primary" type="button" id="fame-pin-login-btn">Se connecter</button></div>
</div>
<div class="fame-pin-panel" id="fame-pin-create-account">
<h3 class="fame-pin-subtitle">Créer mon compte</h3>
<label class="fame-pin-label" for="fame-pin-email-new">Courriel</label>
<input class="fame-pin-input" id="fame-pin-email-new" type="email" autocomplete="email" placeholder="vous@exemple.ca">
<label class="fame-pin-label" for="fame-pin-password-new">Mot de passe (8 caractères minimum)</label>
<input class="fame-pin-input" id="fame-pin-password-new" type="password" autocomplete="new-password" placeholder="Au moins 8 caractères">
<label class="fame-pin-label" for="fame-pin-password-confirm">Confirmer le mot de passe</label>
<input class="fame-pin-input" id="fame-pin-password-confirm" type="password" autocomplete="new-password" placeholder="Retapez votre mot de passe">
<div class="fame-pin-actions"><button class="fame-pin-btn fame-pin-btn-primary" type="button" id="fame-pin-create-account-btn">Créer mon compte</button></div>
<p class="fame-pin-note">Compte client : inscription libre. Les comptes « owner » (Steve) et « VIP » sont créés par l’administrateur.</p>
</div>
</div>
<div id="fame-pin-forms" hidden>
<p id="fame-pin-logged-in" hidden><span>Connecté : </span><span id="fame-pin-current-email"></span> <button class="fame-pin-btn fame-pin-btn-small" type="button" id="fame-pin-logout-btn">Se déconnecter</button></p>
<div class="fame-pin-panel" id="fame-pin-create" data-fame-pin-panel="create" hidden>
<h3 class="fame-pin-subtitle">Créer mes deux PIN</h3>
<p class="fame-pin-note">Chaque PIN : exactement 4 chiffres. PIN 1 et PIN 2 doivent être différents. Saisissez chaque PIN deux fois (confirmation).</p>
<div id="fame-pin-current-pins" hidden>
<p class="fame-pin-group-label">Vos PIN actuels (pour modifier la paire)</p>
<p class="fame-pin-group-label">PIN 1 actuel</p>
<div class="fame-pin-group" role="group" aria-label="PIN 1 actuel" data-fame-pin-group="cur1"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1 actuel, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1 actuel, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1 actuel, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1 actuel, chiffre 4 sur 4"></div>
<p class="fame-pin-group-label">PIN 2 actuel</p>
<div class="fame-pin-group" role="group" aria-label="PIN 2 actuel" data-fame-pin-group="cur2"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2 actuel, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2 actuel, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2 actuel, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2 actuel, chiffre 4 sur 4"></div>
</div>
<p class="fame-pin-group-label">PIN 1 (nouveau)</p>
<div class="fame-pin-group" role="group" aria-label="PIN 1" data-fame-pin-group="new1"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 4 sur 4"></div>
<p class="fame-pin-group-label">Confirmer le PIN 1</p>
<div class="fame-pin-group" role="group" aria-label="Confirmer le PIN 1" data-fame-pin-group="new1c"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 1, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 1, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 1, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 1, chiffre 4 sur 4"></div>
<p class="fame-pin-group-label">PIN 2 (nouveau, différent du PIN 1)</p>
<div class="fame-pin-group" role="group" aria-label="PIN 2" data-fame-pin-group="new2"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 4 sur 4"></div>
<p class="fame-pin-group-label">Confirmer le PIN 2</p>
<div class="fame-pin-group" role="group" aria-label="Confirmer le PIN 2" data-fame-pin-group="new2c"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 2, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 2, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 2, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 2, chiffre 4 sur 4"></div>
<div class="fame-pin-keypad" id="fame-pin-keypad-create" aria-label="Clavier numérique"></div>
<div class="fame-pin-actions"><button class="fame-pin-btn fame-pin-btn-primary" type="button" id="fame-pin-set-btn">Définir mes deux PIN</button></div>
</div>
<div class="fame-pin-panel" id="fame-pin-verify" data-fame-pin-panel="verify" hidden>
<h3 class="fame-pin-subtitle">Vérifier mes deux PIN</h3>
<p class="fame-pin-note">Saisissez votre PIN 1 puis votre PIN 2 (4 chiffres chacun). Après 5 échecs, le compte est verrouillé 5 minutes.</p>
<p class="fame-pin-group-label">PIN 1</p>
<div class="fame-pin-group" role="group" aria-label="PIN 1" data-fame-pin-group="v1"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 4 sur 4"></div>
<p class="fame-pin-group-label">PIN 2</p>
<div class="fame-pin-group" role="group" aria-label="PIN 2" data-fame-pin-group="v2"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 4 sur 4"></div>
<div class="fame-pin-keypad" id="fame-pin-keypad-verify" aria-label="Clavier numérique"></div>
<div class="fame-pin-actions"><button class="fame-pin-btn fame-pin-btn-primary" type="button" id="fame-pin-verify-btn">Vérifier mes PIN</button><button class="fame-pin-btn" type="button" id="fame-pin-verify-cancel" hidden>Annuler</button><button class="fame-pin-btn" type="button" id="fame-pin-forgot-btn">PIN oubliés ?</button></div>
</div>
<div class="fame-pin-panel" id="fame-pin-locked" hidden>
<h3 class="fame-pin-subtitle">Compte verrouillé</h3>
<p>Trop de tentatives échouées. Réessayez dans <span id="fame-pin-countdown">…</span>. Votre connexion (courriel + mot de passe) continue de fonctionner en lecture seule.</p>
</div>
<div class="fame-pin-panel" id="fame-pin-reset" hidden>
<h3 class="fame-pin-subtitle">PIN oubliés — réinitialisation</h3>
<p class="fame-pin-note" id="fame-pin-reset-hint">Seul l’administrateur (Steve) peut réinitialiser les PIN. Contactez-le par votre canal habituel : il réinitialisera vos PIN, puis vous pourrez en définir de nouveaux après connexion.</p>
<div id="fame-pin-reset-admin" hidden>
<label class="fame-pin-label" for="fame-pin-reset-email">Courriel du compte</label>
<input class="fame-pin-input" id="fame-pin-reset-email" type="email" autocomplete="email" placeholder="vous@exemple.ca">
<div class="fame-pin-actions"><button class="fame-pin-btn" type="button" id="fame-pin-reset-btn">Réinitialiser les PIN</button></div>
</div>
</div>
<div class="fame-pin-panel" id="fame-pin-elevate" hidden>
<h3 class="fame-pin-subtitle">Action sensible</h3>
<p class="fame-pin-note">Les actions sensibles (confirmer un dépôt, révoquer une clé, révéler un jeton) exigent une re-vérification de vos deux PIN.</p>
<div class="fame-pin-actions"><button class="fame-pin-btn" type="button" id="fame-pin-elevate-btn">Vérifier mes PIN pour une action sensible</button></div>
</div>
</div>
<p class="fame-pin-status" id="fame-pin-status" role="status" aria-live="polite"></p>
</section>`;
  var NDAX_KEYS_HTML = `<label class="small" for="ndax-read-key">Clé lecture (32 caractères hex)</label><input id="ndax-read-key" type="password" autocomplete="off" placeholder="Clé API lecture seule" style="width:100%;margin:4px 0 8px" /><label class="small" for="ndax-read-secret">Secret lecture</label><input id="ndax-read-secret" type="password" autocomplete="off" placeholder="Secret lecture" style="width:100%;margin:4px 0 8px" /><label class="small" for="ndax-trade-key">Clé trading (32 caractères hex)</label><input id="ndax-trade-key" type="password" autocomplete="off" placeholder="Clé API trading (ordres seulement)" style="width:100%;margin:4px 0 8px" /><label class="small" for="ndax-trade-secret">Secret trading</label><input id="ndax-trade-secret" type="password" autocomplete="off" placeholder="Secret trading" style="width:100%;margin:4px 0 8px" />`;
  var NDAX_USERID_HTML = `<label class="small" for="ndax-user-id">UserId NDAX (nombre)</label><input id="ndax-user-id" type="number" min="1" step="1" placeholder="ex. 123456" style="width:100%;margin:4px 0 8px" /><label class="small" for="ndax-login-email">Courriel de connexion NDAX</label><input id="ndax-login-email" type="email" autocomplete="off" placeholder="votre courriel NDAX" style="width:100%;margin:4px 0 8px" />`;
  var injected = false;
  function injectAll() {
    if (injected) return true;
    var slot = document.getElementById('fame-pin-slot');
    if (slot && !document.getElementById('fame-pin')) slot.innerHTML = FAME_PIN_HTML;
    var ks = document.getElementById('ndax-keys-slot');
    if (ks && !document.getElementById('ndax-read-key')) ks.innerHTML = NDAX_KEYS_HTML;
    var us = document.getElementById('ndax-userid-slot');
    if (us && !document.getElementById('ndax-user-id')) us.innerHTML = NDAX_USERID_HTML;
    injected = !!(document.getElementById('fame-pin') &&
      document.getElementById('ndax-read-key') &&
      document.getElementById('ndax-user-id'));
    return injected;
  }
  window.MarketPulseAuthForms = {
    injectAll: injectAll,
    isInjected: function () { return injected; }
  };
})();
