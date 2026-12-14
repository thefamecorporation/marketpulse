
(function(){'use strict';var s=document.currentScript,app=s.dataset.app;
var apps=[['relay','Relay','💬'],['marketpulse','MarketPulse','📈'],['business-ultimum','Business Ultimum','💼'],['zeta','Zeta','🛡'],['wb1','WB1','🏦'],['xchange','XchanGe','⇄']];
var cfg={relay:['RE<b>LAY</b>','#2f7bff','rgba(47,123,255,.45)','Conversations unifiées'],marketpulse:['MARKET<b>PULSE</b>','#00d68f','rgba(0,214,143,.4)','Marchés en direct • DELTA'],'business-ultimum':['BUSINESS <b>ULTIMUM</b>','#35d07f','rgba(53,208,127,.4)','Gestion d’entreprise'],zeta:['<b>ZETA</b>','#f5b921','rgba(220,40,40,.45)','Navigateur sécurisé'],wb1:['<b>WB1</b>','#f5c542','rgba(0,180,110,.4)','Soldes et transactions'],xchange:['<b>X</b>chan<b>G</b>e','#ff2b2b','rgba(255,43,43,.35)','Stories et fil sécurisé'],famesoftware:['FAME <b>SOFTWARE</b>','#b478ff','rgba(180,120,255,.4)','Applications et Bunker']}[app];
var meta=document.querySelector('meta[name="viewport"]');if(meta)meta.setAttribute('content','width=device-width, initial-scale=1, viewport-fit=cover');
var el=document.createElement('section');el.className='fm26';el.style.setProperty('--fm',cfg[1]);el.style.setProperty('--fmglow',cfg[2]);
var tiles=apps.map(function(a){return '<a class="fm26-tile'+(a[0]===app?' on':'')+'" href="https://thefamecorporation.github.io/'+a[0]+'/"><span>'+a[2]+'</span>'+a[1]+(a[0]===app?'<small>ACTIF</small>':'')+'</a>'}).join('');
var bottom=app==='xchange'
 ?[['⌂','Feed',1],['◎','Profiles',0],['💬','Messages',0],['👥','Groups',0],['📅','Events',0]]
 : [['⌂','Accueil',1],['🛡','Sécurité',0],['☰','Menu',0]];
var nav=bottom.map(function(b){if(b[1]==='Menu')return '<button type="button" class="fm26-bottom-menu" aria-label="Menu applications" aria-expanded="false" aria-controls="fm26-app-menu"><span>'+b[0]+'</span>'+b[1]+'</button>';return '<a class="'+(b[2]?'on':'')+'" href="#fm26-top"><span>'+b[0]+'</span>'+b[1]+'</a>'}).join('');
el.innerHTML='<div class="fm26-head" id="fm26-top"><div class="fm26-logo">'+cfg[0]+'</div><div class="fm26-secure">🛡<br>Secure</div><a class="fm26-bell" aria-label="Notifications, session requise" href="#fm26-panel">🔔</a><button type="button" class="fm26-menu-btn" aria-label="Menu applications" aria-expanded="false" aria-controls="fm26-app-menu">☰</button></div>'
+'<nav class="fm26-app-menu" id="fm26-app-menu" aria-label="Applications" hidden><div class="fm26-menu-title">Applications</div><div class="fm26-grid">'+tiles+'</div></nav>'
+'<div class="fm26-panel" id="fm26-panel"><h2>'+cfg[3]+'</h2><div id="fm26-body" class="fm26-muted">Chargement des données réelles…</div></div>'
+'<form class="fm26-ask"><input aria-label="Assistant" placeholder="Demander à l’assistant…"><button aria-label="Préparer">➤</button></form>'
+'<div id="fm26-answer" class="fm26-note">Assistant local : aucun envoi automatique.</div>'
+'<a class="fm26-full" href="#fm26-full">Application complète ci-dessous ↓</a>'
+'<div class="fm26-note">Données réelles seulement • session requise pour les données privées • OMEGA inchangée</div>'
+'<nav class="fm26-bottom" aria-label="Navigation">'+nav+'</nav>';
document.body.insertBefore(el,document.body.firstChild);var anchor=document.createElement('div');anchor.id='fm26-full';el.after(anchor);
var appMenu=el.querySelector('#fm26-app-menu'),menuBtns=el.querySelectorAll('.fm26-menu-btn,.fm26-bottom-menu');function toggleAppMenu(){var open=appMenu.hidden;appMenu.hidden=!open;menuBtns.forEach(function(b){b.setAttribute('aria-expanded',open?'true':'false')})}menuBtns.forEach(function(b){b.addEventListener('click',toggleAppMenu)});
var body=el.querySelector('#fm26-body');
function rows(a){body.innerHTML=a.map(function(r){return '<div class="fm26-row"><span>'+r[0]+'</span><strong>'+r[1]+'</strong></div>'}).join('')}
function cards(a){body.innerHTML='<div class="fm26-cards">'+a.map(function(r){return '<div class="fm26-card">'+r[0]+'<b>'+r[1]+'</b><span class="fm26-muted">'+r[2]+'</span></div>'}).join('')+'</div>'}
var api='https://fame-server.thastevefame.workers.dev';
function get(p){return fetch(api+p).then(function(r){if(!r.ok)throw 0;return r.json()})}
if(app==='relay')rows([['Conversations','Session requise'],['Canaux prêts','6 locaux'],['Connecteurs','Voir registre OMEGA'],['Messages fictifs','Aucun']]);
else if(app==='business-ultimum')cards([['Clients','—','Session requise'],['Factures','—','Session requise'],['Projets','—','Session requise'],['Revenu prouvé','0 $','Commerce live']]);
else if(app==='xchange'){
 var stories='<div class="fm26-row"><span><strong>Stories</strong></span><strong style="color:var(--fm)">🛡 Score sécurité : session requise</strong></div>'
 +'<div class="fm26-stories"><div class="fm26-story"><i>+</i>Your Story<br><span class="fm26-muted">session</span></div>'
 +apps.map(function(a){return '<a class="fm26-story" href="https://thefamecorporation.github.io/'+a[0]+'/"><i>'+a[1][0]+'</i>'+a[1]+'</a>'}).join('')+'</div>';
 body.innerHTML=stories+'<div class="fm26-post"><strong>Fil public</strong><p>Aucune publication réelle à afficher pour le moment. Aucune personne, transaction ou chiffre de maquette.</p><p class="fm26-muted">Connecte-toi dans l’application complète pour publier, aimer, commenter ou partager.</p><div class="fm26-actions"><button disabled>♥ Like</button><button disabled>💬 Comment</button><button disabled>↗ Share</button></div></div>';
}
else if(app==='marketpulse')get('/api/quotes').then(function(d){rows(d.quotes.map(function(q){var p=q.previousClose?((q.price/q.previousClose-1)*100):0;return [q.label+' ('+q.symbol+')',q.price.toLocaleString('fr-CA')+' '+q.currency+' • '+(p>=0?'+':'')+p.toFixed(2)+' %']}))}).catch(function(){rows([['Marchés','Source indisponible'],['Ordres','Aucun sans connexion']])});
else if(app==='wb1'||app==='famesoftware')get('/api/omega/commerce').then(function(d){rows(app==='wb1'
 ?[['Solde','— session PayPal requise'],['Commandes PayPal',d.counts.paypal_orders],['Abonnements',d.counts.subscriptions],['Revenu prouvé',d.first_revenue_proven_usd+' $'],['Facturation',d.billing_connected?'Connectée':'Non connectée']]
 :[['Applications','7 + OMEGA'],['Prix Bunker','Approuvés, vente autorisée'],['Commandes PayPal',d.counts.paypal_orders],['Revenu prouvé',d.first_revenue_proven_usd+' $'],['Facturation',d.billing_connected?'Connectée':'Non connectée']])}).catch(function(){rows([['Données','Indisponibles']])});
else if(app==='zeta')Promise.all([get('/api/health'),get('/api/omega/infra/status')]).then(function(d){rows([['Connexion HTTPS','Active'],['Serveur','v'+d[0].version+' • '+d[0].status],['Infra écosystème',d[1].pct+' % • '+d[1].total+'/1600'],['Contrôles',d[1].snapshot.checks_ok+'/'+d[1].snapshot.checks_run],['VPN','Non revendiqué']])}).catch(function(){rows([['Zeta','État indisponible']])});
el.querySelector('form').addEventListener('submit',function(e){e.preventDefault();var q=el.querySelector('input').value.trim();el.querySelector('#fm26-answer').textContent=q?'Demande préparée localement : « '+q+' ». Ouvre le menu ☰ pour changer d’application.':'Écris une demande.'});
})();
