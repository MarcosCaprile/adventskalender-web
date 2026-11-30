import {dayFor,games,gameNames,newGame,move,view} from './rules.mjs';
import {drawGame, disposeGame, bestLabel} from './games.mjs';
import {nativeHost,canSetServer,nativeRequest,chooseServer} from './native-api.mjs';

const app=document.querySelector('#app');
const pagesBackend=document.querySelector('meta[name=advent-api]')?.content;
const probePage=Boolean(pagesBackend&&new URLSearchParams(location.search).get('probe')==='1');
const pageStorage=pagesBackend?sessionStorage:localStorage;
const apiRoot=pagesBackend?new URL(probePage?'abnahme/api/':'api/',pagesBackend).href:'api/';
const riddles={
  box:['Der Boxencode',()=>import('./riddle-box.mjs')],
  lamps:['Die Lichter von Essen',()=>import('./riddle-lamps.mjs')],
  donut:['Der letzte Donut',()=>import('./riddle-donut.mjs')]
};
const films=[1,3,5,7,9,11,13,15,17,18,21,24];
const days={
  2:['game','four'],4:['letter',1],6:['game','ships'],8:['riddle','box'],
  10:['game','boxes'],12:['letter',2],14:['game','golf'],16:['riddle','lamps'],
  19:['letter',3],20:['riddle','donut'],22:['game','sleigh'],23:['letter',4]
};
films.forEach((day,index)=>{days[day]=['film',index+1];});
const windows=[
  [113,153,66,51],[204,153,62,51],[284,153,62,51],[365,154,61,51],
  [108,245,64,46],[198,246,62,46],[283,246,64,46],[369,246,63,46],
  [108,334,63,46],[198,334,62,46],[284,334,65,46],[372,334,62,46],
  [107,423,63,44],[195,423,64,44],[285,423,63,44],[374,423,64,44],
  [105,506,64,45],[195,506,64,45],[284,506,64,46],[373,506,65,46],
  [105,588,64,46],[195,588,66,46],[286,587,63,47],[376,589,65,47]
];
const sessionKey='advent-pair';
let session=load(sessionKey);
let settings=null;
let active=null;
let closeFilm=null;
let notified=0;
let nav=0;
let apnsToken=null;
let quietUntil=0;
let noticeButton;
let partnerProgress={opened:[],played:[]};
let progressAt=0;
const opening=new Set();
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'","&#39;");
function storedKey(key) {
  if(pagesBackend) return 'adventskalender:'+location.pathname+':'+(probePage?'probe:':'')+key;
  if(!nativeHost && location.pathname.startsWith('/abnahme/')) return 'abnahme:'+key;
  const endpoint=window.AdventAndroid?.scope?.() || window.ADVENT_ENDPOINT;
  return endpoint && key.startsWith('advent-')?'server:'+endpoint+':'+key:key;
}
function load(key) {try {return JSON.parse(pageStorage.getItem(storedKey(key)));} catch {return null;}}
function save(key,value) {pageStorage.setItem(storedKey(key),JSON.stringify(value));}
function remove(key) {pageStorage.removeItem(storedKey(key));}
function announce(text) {document.querySelector('#announcer').textContent=text;}
function requestId() {
  const bytes=crypto.getRandomValues(new Uint8Array(18));
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
async function authorized(path,{method='GET',body,signal}={}) {
  let response;
  try {
    response=nativeHost?await nativeRequest(path,method,body,session?.token,signal):await fetch(apiRoot+path,{method,signal,cache:'no-store',credentials:pagesBackend?'omit':'same-origin',headers:{
      ...(session ? {authorization:'Bearer '+session.token} : {}),
      ...(body===undefined ? {} : {'content-type':'application/json'})
    },body:body===undefined?undefined:JSON.stringify(body)});
  } catch(error) {
    if(signal?.aborted) throw error;
    throw Object.assign(new Error('Der Kalender-Server ist gerade nicht erreichbar.'),{network:true});
  }
  if (!response.ok) {
    const result=await response.json();
    throw Object.assign(new Error(result.error),{status:response.status,result});
  }
  return response;
}
async function api(path,method='GET',body) {
  return (await authorized(path,{method,body})).json();
}
async function privateModule(kind,day,preview,signal) {
  const path=(preview?'preview/':'')+kind+'/'+day;
  const {source}=await (await authorized(path,{signal})).json();
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  try {return await import(url);}
  finally {URL.revokeObjectURL(url);}
}
function recordOpening(day) {
  if(session?.role!=='guest'||opening.has(day)) return;
  const key='advent-opening-'+day;
  if(load(key)==='saved') return;
  save(key,'pending');
  opening.add(day);
  api('open/'+day,'POST',{}).then(()=>save(key,'saved')).catch(()=>{}).finally(()=>opening.delete(day));
}
function paintProgress() {
  const summary=app.querySelector('#progress-summary');
  if(summary) summary.textContent='Ihre Türchen · '+partnerProgress.opened.length+' von 24 geöffnet';
  for(const item of app.querySelectorAll('[data-progress-day]')) {
    item.textContent=partnerProgress.opened.includes(Number(item.dataset.progressDay))?'Geöffnet':'Noch nicht geöffnet';
  }
  for(const item of app.querySelectorAll('[data-partner-game]')) {
    item.textContent=partnerProgress.played.includes(item.dataset.partnerGame)?'Sie hat gespielt':'Sie hat noch nicht gespielt';
  }
}
async function refreshProgress() {
  if(session?.role!=='author'||Date.now()-progressAt<3500) return;
  progressAt=Date.now();
  const account=session;
  try {
    const next=await api('progress');
    if(session===account) {partnerProgress=next;paintProgress();}
  } catch {}
}
function stopFilm() {
  closeFilm?.();
  closeFilm=null;
}
function openFilm(day,number,preview) {
  const host=room('Filmfolge '+number,'<div class="panel" role="status">Film wird geladen …</div>');
  const abort=new AbortController();
  closeFilm=()=>abort.abort();
  (async()=>{
    const episode=await (await authorized((preview?'preview/':'')+'film/'+day,{signal:abort.signal})).json();
    if(abort.signal.aborted || !host.isConnected) return;
    const {mountFilm}=pagesBackend?await privateModule('film-module',day,preview,abort.signal):await import('./film-player.mjs');
    if(abort.signal.aborted || !host.isConnected) return;
    host.closest('.room-frame').querySelector('h1').textContent=episode.title;
    closeFilm=mountFilm(host,episode);
    recordOpening(day);
  })().catch(error=>{
    if(abort.signal.aborted || !host.isConnected) return;
    host.innerHTML='<div class="panel"><p role="status"></p><button type="button" class="secondary">Erneut laden</button></div>';
    host.querySelector('p').textContent=error.message;
    host.querySelector('button').onclick=()=>{stopFilm();openFilm(day,number,preview);};
  });
}
function nativeSession() {
  const payload={token:session?.token||'',cursor:notified};
  window.webkit?.messageHandlers?.session?.postMessage(payload);
  window.AdventAndroid?.session(JSON.stringify(payload));
  if(session && apnsToken) api('push','POST',{token:apnsToken}).catch(()=>{});
}
window.AdventPushToken=token=>{apnsToken=token;nativeSession();};
window.AdventOpenDay=day=>go(Number(day));
function dateAllows(day) {
  return settings && (settings.testMode || settings.today >= settings.year+'-12-'+String(day).padStart(2,'0'));
}
function route() {
  const [day,mode]=location.hash.slice(1).split('/');
  const preview=session?.role==='author'&&(day==='vorschau'||mode==='vorschau');
  return {day:Number(day)||0,preview,practice:mode==='ueben'||preview};
}
function go(day,practice=false,preview=false) {
  const next=day ? '#'+day+(preview?'/vorschau':practice?'/ueben':'') : preview?'#vorschau':'#haus';
  if(location.hash===next) return;
  location.hash=next;
}
window.addEventListener('hashchange',()=>{if(session) openRoute();});
function room(title,html,back=true) {
  app.innerHTML='<section class="room"><div class="room-frame"><header class="top">'+
    (back?'<button class="back" id="back" aria-label="Zur Übersicht">‹</button>':'<span></span>')+
    '<h1>'+escape(title)+'</h1>'+(session?'<button class="gear" id="gear" aria-label="Einstellungen">⚙</button>':'<span></span>')+
    '</header><div id="contents">'+html+'</div></div></section>';
  app.querySelector('#back')?.addEventListener('click',()=>go(0,false,route().preview));
  app.querySelector('#gear')?.addEventListener('click',showSettings);
  paintNotice();
  return app.querySelector('#contents');
}
function connect() {
  room('Adventskalender','<form class="panel"><p>Gib deinen persönlichen Einladungscode ein.</p><label class="field-row">Einladungscode<input name="code" required autocomplete="off" autocapitalize="none" spellcheck="false"></label><button class="primary" type="submit">Verbinden</button>'+(canSetServer?'<button class="secondary" type="button" id="pair-server">Serveradresse</button>':'')+'<div class="warning" role="status"></div></form>',false);
  app.querySelector('#pair-server')?.addEventListener('click',chooseServer);
  const form=app.querySelector('form');
  form.onsubmit=async event=>{
    event.preventDefault();
    const button=form.querySelector('button');
    button.disabled=true;
    try {
      const account=await api('pair','POST',{code:new FormData(form).get('code')});
      session={role:account.role,token:account.token};
      settings={testMode:account.testMode,year:account.year,today:account.today};
      notified=account.cursor;
      save(sessionKey,session);
      save('advent-cursor',notified);
      save('advent-settings',settings);
      nativeSession();
      partnerProgress={opened:[],played:[]};
      progressAt=0;
      openRoute();
    } catch(error) {form.querySelector('.warning').textContent=error.message;button.disabled=false;}
  };
}
function showSettings() {
  stopFilm();
  window.webkit?.messageHandlers?.route?.postMessage(0);
  disposeGame();
  const tokenPresent=!!window.AdventAndroid;
  const target=room('Einstellungen','<section class="panel"><p>'+ (session.role==='guest'?'Deine Kalenderansicht':'Deine Ansicht zum Mitspielen')+'</p><p>'+
    (settings?.testMode?'Testmodus · alle Fenster sind offen.':'Kalender '+(settings?.year||''))+'</p><div class="actions">'+
    (tokenPresent?'<button class="secondary" id="notify">Zugmeldungen aktivieren</button>':'')+
    (canSetServer?'<button class="secondary" id="server-address">Serveradresse</button>':'')+
    '<button class="secondary" id="done">Zurück</button><button class="secondary" id="logout">Abmelden</button></div></section>');
  target.querySelector('#done').onclick=openRoute;
  target.querySelector('#notify')?.addEventListener('click',()=>window.AdventAndroid.enableNotifications());
  target.querySelector('#server-address')?.addEventListener('click',chooseServer);
  target.querySelector('#logout').onclick=async()=>{
    if(!nativeHost) await api('logout','POST',{}).catch(()=>{});
    nav++;
    disposeGame();
    active=null;
    session=null;
    notified=0;
    noticeButton=null;
    remove(sessionKey);
    nativeSession();
    connect();
  };
}
function snow() {
  return Array.from({length:50},(_,i)=>{
    const speed=5+(i*17%64)/10;
    return '<i class="flake" style="--x:'+(i*97%991)/10+'%;--size:'+(1+i%3)+'px;--alpha:'+(.25+i%6/10)+';--speed:'+speed+'s;--delay:-'+(i*13%61)/10+'s;--sway:'+(i%2?22:-29)+'px"></i>';
  }).join('');
}
function paintNotice() {
  app.querySelector('.in-app-notice')?.remove();
  if(!noticeButton || active?.day===noticeButton.day) return;
  const btn=document.createElement('button');
  btn.className='in-app-notice primary';
  btn.textContent=noticeButton.title+' · '+noticeButton.body;
  btn.onclick=()=>{const {day}=noticeButton;noticeButton=null;go(day);paintNotice();};
  app.append(btn);
}
function house(preview=false) {
  if(session.role==='author'&&!preview) {
    const host=room('Unsere Spiele','<ul class="author-list">'+games.map(game=>{
      const day=dayFor[game];
      return '<li><button class="secondary" data-day="'+day+'" '+(!dateAllows(day)?'disabled':'')+'>'+gameNames[game]+
        '<small>'+day+'. Dezember</small></button><span class="partner-game" data-partner-game="'+game+'"></span></li>';
    }).join('')+'</ul><div class="actions"><button class="primary" id="open-preview">Kalender-Vorschau</button></div>'+
      '<details class="panel partner-progress"><summary id="progress-summary"></summary><ol>'+
      windows.map((_,i)=>'<li><span>'+(i+1)+'. Dezember</span><strong data-progress-day="'+(i+1)+'"></strong></li>').join('')+
      '</ol></details>',false);
    host.querySelector('#open-preview').onclick=()=>go(0,false,true);
    host.querySelectorAll('[data-day]').forEach(button=>{button.onclick=()=>go(Number(button.dataset.day));});
    paintProgress();refreshProgress();
    return;
  }
  app.innerHTML='<section class="scene" aria-label="Haus mit 24 Adventsfenstern"><div class="house">'+windows.map(([x,y,w,h],i)=>{
    const day=i+1;
    const [tx,ty]=i===0?[198,334]:[x,y];
    const half=w/2;
    const open=preview||dateAllows(day);
    const style='left:'+x/533*100+'%;top:'+y/800*100+'%;width:'+w/533*100+'%;height:'+h/800*100+
      '%;--texture-width:'+533/half*100+'%;--texture-height:'+800/h*100+'%;--tx:'+tx/(533-half)*100+
      '%;--rx:'+(tx+half)/(533-half)*100+'%;--ty:'+ty/(800-h)*100+'%';
    return '<button class="door '+(open?'':'locked')+'" aria-label="'+day+'. Dezember'+(open?'':', geschlossen')+
      '" style="'+style+'" data-day="'+day+'" '+(open?'':'disabled')+'><span class="inside"></span><span class="shutters"><i class="shutter left"></i><i class="shutter right"></i></span></button>';
  }).join('')+'<span class="toy" aria-hidden="true"><i class="leg"></i><i class="leg"></i><i class="coat"></i><i class="head"></i><i class="scarf"></i></span>'+
    '<span class="snowfriend" aria-hidden="true"></span></div><div aria-hidden="true" class="snow">'+snow()+'</div>'+
    (preview?'<div class="preview-controls"><span>Autor-Vorschau</span><button class="secondary" id="close-preview">Zu meinen Spielen</button></div>':'')+
    '<button class="scene-tool" aria-label="Einstellungen">⚙</button></section>';
  app.querySelector('#close-preview')?.addEventListener('click',()=>go(0));
  const scene=app.querySelector('.house');
  scene.querySelectorAll('.door').forEach(button=>{
    button.onclick=()=>{
      if(scene.classList.contains('zoom')) return;
      button.classList.add('open');
      const [x,y,w,h]=windows[Number(button.dataset.day)-1];
      scene.style.setProperty('--origin',(x+w/2)/533*100+'% '+(y+h/2)/800*100+'%');
      scene.classList.add('zoom');
      setTimeout(()=>{if(scene.isConnected) go(Number(button.dataset.day),false,preview);},matchMedia('(prefers-reduced-motion: reduce)').matches?0:660);
    };
  });
  app.querySelector('.scene-tool').onclick=showSettings;
  paintNotice();
}
function setMessage(text) {
  if(!active?.host?.isConnected) return;
  active.error=text;
  active.host.querySelector('.warning')?.replaceChildren(text);
  if(text) announce(text);
}
function lastTurn(state) {
  const last=state.last;
  if(!last) return '';
  const player=last.role==='guest'?'Rot':'Gold';
  if(state.game==='four') return player+' · Stein in Spalte '+(last.x+1);
  if(state.game==='ships') {
    if(!Number.isInteger(last.cell)) return player+' · Flotte aufgestellt';
    const square=String.fromCharCode(65+last.cell%10)+(1+Math.floor(last.cell/10));
    return player+' · '+square+' · '+({hit:'Treffer',miss:'Wasser',sunk:'Schiff versenkt'})[last.result];
  }
  if(state.game==='boxes') {
    const horizontal=last.edge<20;
    const index=horizontal?last.edge:last.edge-20;
    const width=horizontal?4:5;
    return player+' · '+(horizontal?'waagerechte':'senkrechte')+' Kante, Zeile '+(1+Math.floor(index/width))+
      ', Spalte '+(1+index%width);
  }
  if(state.game==='golf') return player+' · Schlag '+state.strokes[last.role];
  return '';
}
function renderGame() {
  const entry=active;
  if(!entry?.host?.isConnected) return;
  if(!entry.state) {
    entry.host.innerHTML='<div class="panel"><p>'+(entry.error?escape(entry.error):'Partie wird geladen …')+'</p>'+
      (entry.error?'<div class="actions"><button class="secondary" id="retry">Erneut laden</button><button class="secondary" id="practice">Lokal üben</button></div>':'')+'</div>';
    entry.host.querySelector('#retry')?.addEventListener('click',refreshGame);
    entry.host.querySelector('#practice')?.addEventListener('click',()=>go(entry.day,true));
    return;
  }
  const role=entry.practice && entry.name!=='sleigh' ? (entry.state.turn || entry.state.last?.role || 'guest') : session.role;
  const state=entry.practice?view(entry.state,role):entry.state;
  const hasTurn=!state.winner && state.turn===role;
  let headline=entry.name==='sleigh'?'Bestwerte':
    state.winner==='draw'?'Unentschieden':state.winner?(entry.practice?(state.winner==='guest'?'Rot hat gewonnen':'Gold hat gewonnen'):(state.winner===role?'Du hast gewonnen!':'Du hast verloren.')):
    entry.practice?(role==='guest'?'Rot ist dran':'Gold ist dran'):(hasTurn?'Du bist dran':role==='guest'?'Er ist dran':'Sie ist dran');
  if(entry.name==='ships' && hasTurn && !state.ready[role]) headline='Stelle deine Flotte auf';
  const last=lastTurn(state);
  entry.host.innerHTML='<div class="status" role="status">'+headline+'</div>'+
    (last?'<p class="soft last-turn">Letzter Zug · '+escape(last)+'</p>':'')+'<div id="board"></div>'+
    '<div class="warning" aria-live="polite">'+escape(entry.error||'')+'</div><div class="actions">'+
    (state.winner?'<button class="primary" id="again">'+(entry.name==='golf'?'Nächste Bahn':'Revanche')+'</button>':'')+
    (entry.preview?'':'<button class="secondary" id="practice">'+(entry.practice?'Zur gemeinsamen Partie':'Lokal üben')+'</button>')+'</div>'+
    (entry.practice?'<p class="soft">'+(entry.preview?'Autor-Vorschau · lokale Übungsrunde':'Übungsrunde · auf diesem Gerät')+'</p>':'');
  entry.host.querySelector('#again')?.addEventListener('click',()=>submit({type:'again'}));
  entry.host.querySelector('#practice')?.addEventListener('click',()=>go(entry.day,!entry.practice,false));
  drawGame(entry.host.querySelector('#board'),{
    state,role,hasTurn:hasTurn&&!entry.busy,animate:entry.animate,ui:entry.ui,send:submit,warning:setMessage
  });
  entry.animate=false;
  paintNotice();
}
async function refreshGame() {
  const entry=active;
  if(!entry || entry.practice || entry.busy || entry.refreshing || !entry.host.isConnected) return;
  entry.refreshing=true;
  try {
    const result=await api('game/'+entry.name);
    if(active===entry) recordOpening(entry.day);
    if(active===entry && result.revision!==entry.revision && !entry.busy) {
      if(entry.name==='sleigh' && entry.ui.live) {entry.state.best=result.state.best;entry.revision=result.revision;entry.host.querySelector('#best-label')?.replaceChildren(bestLabel(entry.state,session.role));return;}
      entry.animate=entry.revision!==null && entry.state.number===result.state.number;
      if(entry.state?.number!==result.state.number) entry.ui={};
      Object.assign(entry,result,{error:''});
      renderGame();
    }
  } catch(error) {
    if(active===entry && !entry.state) {entry.error=error.message;renderGame();}
  } finally {entry.refreshing=false;}
}
async function submit(action) {
  const entry=active;
  if(!entry || entry.busy) return;
  entry.busy=true;
  setMessage('');
  const string=JSON.stringify(action);
  const pendingKey='advent-pending-'+entry.name;
  const pending=entry.pending||(!entry.practice&&load(pendingKey));
  const operation=pending?.string===string ? pending : {string,id:requestId(),revision:entry.revision};
  let preserveRun=false;
  try {
    if(entry.practice) {
      const role=entry.name==='sleigh'?session.role:entry.state.turn||'guest';
      entry.state=move(entry.state,role,action,Math.floor(Math.random()*0x7fffffff));
      save((entry.preview?'preview-practice-':'practice-')+entry.name,entry.state);
    } else {
      entry.pending=operation;
      save(pendingKey,operation);
      const result=await api('game/'+entry.name,'POST',{action,revision:operation.revision,id:operation.id});
      Object.assign(entry,result);
      entry.pending=null;
      remove(pendingKey);
    }
    if(active===entry && action.type==='score') {
      preserveRun=true;
      entry.host.querySelector('#best-label')?.replaceChildren(bestLabel(entry.state,session.role));
      return;
    }
    if(active===entry) {
      entry.ui={};
      entry.animate=action.type!=='again';
    }
  } catch(error) {
    if(active===entry) {
      if(error.result?.state) Object.assign(entry,{state:error.result.state,revision:error.result.revision,ui:{}});
      if(!error.network) {entry.pending=null;remove(pendingKey);}
      entry.error=error.message;
    }
  } finally {
    entry.busy=false;
    if(active===entry && !preserveRun) renderGame();
  }
}
function openRoute() {
  const thisNav=++nav;
  stopFilm();
  disposeGame();
  active=null;
  const {day,practice,preview}=route();
  window.webkit?.messageHandlers?.route?.postMessage(day&&!practice?day:0);
  if(!day || !Object.hasOwn(days,day)) {house(preview);return;}
  const [kind,value]=days[day];
  if(session.role==='author' && !preview && kind!=='game') {go(0);house();return;}
  if(!preview&&!dateAllows(day)) {
    room(day+'. Dezember','<div class="panel"><p>Dieses Fenster öffnet sich am '+day+'. Dezember.</p></div>');
    return;
  }
  quietUntil=Date.now()+2000;
  if(noticeButton?.day===day) noticeButton=null;
  if(kind==='game') {
    const host=room(gameNames[value],'');
    active={day,name:value,host,practice,preview,ui:{},revision:null,error:''};
    if(practice) {
      active.state=load((preview?'preview-practice-':'practice-')+value)||newGame(value,0,Math.floor(Math.random()*0x7fffffff));
      active.revision=0;
      renderGame();
    } else {renderGame();refreshGame();}
    return;
  }
  if(kind==='film') {
    openFilm(day,value,preview);
    return;
  }
  if(kind==='riddle') {
    const [title,loadRiddle]=riddles[value];
    const host=room(title,'<div class="panel" role="status">Das Rätsel wird geladen …</div>');
    (pagesBackend?privateModule('riddle',day,preview):loadRiddle()).then(({drawRiddle})=>{
      if(nav===thisNav) {drawRiddle(host);recordOpening(day);}
    })
      .catch(()=>{if(nav===thisNav) host.textContent='Das Rätsel konnte nicht geladen werden. Öffne das Fenster erneut.';});
    return;
  }
  const host=room('Ein Brief für dich','<div class="panel">Der Brief wird geladen …</div>');
  api((preview?'preview/':'')+'letter/'+day).then(({letter})=>{
    if(nav!==thisNav) return;
    if(!letter) {host.innerHTML='<div class="panel"><p>Für dieses Fenster ist noch kein Brief hinterlegt.</p></div>';return;}
    host.innerHTML='<article class="paper"><h2>'+escape(letter.title)+'</h2>'+
      letter.body.split(/\n\s*\n/).map(text=>'<p>'+escape(text)+'</p>').join('')+'</article>';
    recordOpening(day);
  }).catch(error=>{if(nav===thisNav) host.textContent=error.message;});
}
async function refreshNotices() {
  if(!session || document.hidden || Date.now()<quietUntil) return;
  try {
    const result=await api('notices?since='+notified);
    notified=Math.max(notified,result.cursor);
    save('advent-cursor',notified);
    const recent=result.notices.filter(notice=>notice.day!==active?.day).at(-1);
    if(recent) {noticeButton=recent;paintNotice();}
  } catch {}
}
async function boot() {
  if(!session) {connect();return;}
  try {
    settings=await api('me');
    if(session.role!==settings.role) {session.role=settings.role;save(sessionKey,session);}
    notified=load('advent-cursor')??settings.cursor;
    save('advent-settings',settings);
  } catch(error) {
    if(error.status===401) {session=null;remove(sessionKey);connect();return;}
    settings=load('advent-settings');
    if(!settings||!session.role) {connect();return;}
  }
  nativeSession();
  openRoute();
}
function refreshVisible() {
  if(document.hidden||!session) return;
  refreshGame();refreshNotices();refreshProgress();
  if(session.role==='guest') {
    for(let day=1;day<=24;day++) if(load('advent-opening-'+day)==='pending') recordOpening(day);
  }
}
document.addEventListener('visibilitychange',refreshVisible);
window.addEventListener('focus',refreshVisible);
setInterval(refreshVisible,1250);
setInterval(async()=>{
  if(!session || document.hidden) return;
  try {
    const updated=await api('settings');
    if(updated.today!==settings.today) {
      settings=updated;
      save('advent-settings',settings);
      if(!active?.host?.isConnected) openRoute();
    }
  } catch {}
},60000);
boot();
