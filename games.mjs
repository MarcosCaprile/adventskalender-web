import {row,opponent,fleet,shipCells,placeFleetShip,course,stroke,newRun,sleighWaves,sledStep,sledTickRate} from './rules.mjs';

let dispose=()=>{};
export function disposeGame() {dispose();dispose=()=>{};}
const icon = {hit:'✹',sunk:'✕',miss:'•'};
const color = {guest:'#dc4948',author:'#ffcc5c',start:'#bb9474'};
const letter = column => String.fromCharCode(65+column);
const coord = cell => letter(cell%10)+(1+Math.floor(cell/10));
const roleColor = role => role==='guest'?'Rot':'Gold';
function confirm(host, enabled, fn, label='Abschicken') {
  const line=document.createElement('div');
  line.className='actions';
  const button=document.createElement('button');
  button.className='primary';
  button.textContent=label;
  button.disabled=!enabled;
  button.onclick=()=>{button.disabled=true;fn();};
  line.append(button);
  host.append(line);
}
function four(host,{state,role,hasTurn,ui,send,animate}) {
  const free=i=>!state.board[i];
  const selected=ui.column;
  host.innerHTML='<div class="four-wrap"><p class="soft">Deine Steine · '+roleColor(role)+'</p>'+
    '<div class="four-labels">'+row(7,(_,i)=>'<button aria-label="Spalte '+(i+1)+'" aria-pressed="'+(i===selected)+
    '" data-column="'+i+'" '+(!hasTurn||!free(i)?'disabled':'')+' class="'+(i===selected?'selected':'')+'">'+
    (i===selected?'<span class="disk '+role+'"></span>':i+1)+'</button>').join('')+'</div>'+
    '<div class="board"><div class="four-cells" aria-label="Holzbrett mit 7 Spalten und 6 Zeilen">'+state.board.map((owner,i)=>{
      const last=animate && state.last?.y===Math.floor(i/7) && state.last?.x===i%7;
      return '<div class="four-cell" data-x="'+i%7+'" aria-label="Zeile '+(1+Math.floor(i/7))+', Spalte '+(1+i%7)+
        (owner?', '+roleColor(owner):', leer')+'">'+(owner?'<span class="disk '+owner+(last?' drop" style="--drop-from:-'+
        (125+105*Math.floor(i/7))+'%':'')+'"></span>':'')+'</div>';
    }).join('')+'</div></div></div>';
  function select(i,focused) {
    if(!hasTurn||!free(i)) return;
    ui.column=i;
    four(host,{state,role,hasTurn,ui,send});
    if(focused) host.querySelector('[data-column="'+i+'"]').focus({preventScroll:true});
  }
  host.querySelectorAll('[data-column]').forEach(btn=>btn.onclick=event=>select(Number(btn.dataset.column),event.detail===0));
  host.querySelectorAll('[data-x]').forEach(cell=>cell.onclick=()=>select(Number(cell.dataset.x),false));
  confirm(host,hasTurn&&Number.isInteger(selected),()=>send({type:'drop',column:selected}));
}
const shipNames={2:'Zweierschiff',3:'Dreierschiff',4:'Viererschiff',5:'Fünferschiff'};
function ships(host,ctx) {
  const {state,role,hasTurn,ui,send,warning,animate}=ctx;
  const other=opponent(role);
  const placing=hasTurn&&!state.ready[role];
  const draft=ui.draft||[];
  const positioned=state.fleets[role]||draft.map((ship,i)=>shipCells(ship,fleet[i]));
  const own=positioned.flat();
  const pending=draft.length<fleet.length && placing;
  const bothReady=state.ready[role]&&state.ready[other];
  const target=hasTurn&&bothReady;
  const last=state.last;
  const lastSunk=last?.result==='sunk'&&state.sunkShips?.[last.role]?.find(ship=>ship.includes(last.cell));
  const redraw=()=>ships(host,{...ctx,animate:false});
  const grid=(mine, shots, title)=>'<div class="sea-block"><h2>'+title+'</h2><div class="sea"><span></span>'+row(10,(_,i)=>'<span class="sea-axis">'+letter(i)+'</span>').join('')+row(100,(_,cell)=>{
    const shot=shots.find(value=>value.cell===cell);
    const impact=mine && state.shots[other].at(-1)?.cell===cell;
    const ship=mine && own.includes(cell);
    const pick=!mine&&cell===ui.cell;
    const shooter=mine?other:role;
    const sunk=state.sunkShips?.[shooter]?.find(group=>group.includes(cell));
    const result=sunk?'sunk':shot?.result;
    const sinking=animate&&sunk&&sunk===lastSunk&&last.role===shooter;
    const className=[result,impact?'impact':'',ship?'ship':'',pick?'selected':'',sinking?'sink-now':''].filter(Boolean).join(' ');
    const description=sunk?(shipNames[sunk.length]||'Schiff')+' vollständig versenkt':
      shot?{hit:'Treffer',miss:'Fehlschuss',sunk:'versenkt'}[result]:ship?'Schiff':'Wasser';
    return (cell%10===0?'<span class="sea-axis">'+(1+Math.floor(cell/10))+'</span>':'')+'<button class="'+className+'" data-cell="'+cell+'" data-own="'+(mine?1:0)+'" aria-label="'+coord(cell)+
      ', '+description+(impact?', letzter gegnerischer Einschlag':'')+'" aria-pressed="'+pick+'" '+
      (!(mine?pending:target&&!shot)?' disabled':'')+'>'+(result?icon[result]:ship?'·':pick?'⌖':'')+'</button>';
  }).join('')+'</div></div>';
  let label='';
  if(placing) label=pending?'Schiff '+(draft.length+1)+' von 5 · Länge '+fleet[draft.length]+'. Lass auch diagonal ein Feld Abstand.':'Deine fünf Schiffe sind gesetzt.';
  else if(!state.ready[role]) label='Deine Mitspielerin stellt zuerst ihre Flotte auf.';
  else if(!state.ready[other]) label='Warte, bis die andere Flotte bereit ist.';
  else if(state.last?.result) {
    const {cell,result}=last;
    const answer=result==='sunk'?(shipNames[lastSunk?.length]||'Schiff')+' versenkt':result==='hit'?'Treffer':'Wasser';
    label=coord(cell)+' · '+answer+
      (hasTurn&&last.role===role&&result!=='miss'?' · Du darfst noch mal schießen.':'');
  }
  host.innerHTML='<p class="soft">'+label+'</p>'+(placing?
    '<div class="actions"><button class="secondary" id="rotate" '+(!pending?'disabled':'')+'>'+(ui.vertical?'Senkrecht':'Waagerecht')+
    ' ↻</button><button class="secondary" id="undo" '+(!draft.length?'disabled':'')+'>Letztes zurück</button></div>':'')+
    '<div class="two-boards">'+(bothReady?grid(false,state.shots[role],'Gegnerisches Wasser'):'')+
    grid(true,state.shots[other],'Deine Flotte')+'</div>'+
    (bothReady?'<p class="soft">• Wasser · ✹ Treffer · ✕ versenkt</p>':'');
  host.querySelector('#rotate')?.addEventListener('click',()=>{ui.vertical=!ui.vertical;redraw();});
  host.querySelector('#undo')?.addEventListener('click',()=>{draft.pop();redraw();});
  host.querySelectorAll('[data-cell]:not(:disabled)').forEach(button=>{button.onclick=()=>{
    warning('');
    const cell=Number(button.dataset.cell);
    if(button.dataset.own==='1') {
      const ship={x:cell%10,y:Math.floor(cell/10),vertical:!!ui.vertical};
      try {
        placeFleetShip(ship,fleet[draft.length],own);
        ui.draft=[...draft,ship];
      } catch(error) {warning(error.message);return;}
    } else ui.cell=cell;
    redraw();
  };});
  if(placing) confirm(host,!pending,()=>send({type:'place',ships:draft}),'Flotte abschicken');
  if(target) confirm(host,Number.isInteger(ui.cell),()=>send({type:'fire',cell:ui.cell}),'Schuss abschicken');
}
function boxes(host,ctx) {
  const {state,role,hasTurn,ui,send}=ctx;
  const dots=Array.from({length:25},(_,i)=>'<circle cx="'+(28+i%5*60)+'" cy="'+(28+Math.floor(i/5)*60)+'" r="4" fill="#57331f"/>').join('');
  const tiles=state.owners.map((owner,i)=>owner?'<rect x="'+(31+i%4*60)+'" y="'+(31+Math.floor(i/4)*60)+
    '" width="54" height="54" rx="8" opacity=".42" fill="'+color[owner]+'"/>':'').join('');
  const edges=state.edges.map((owner,i)=>{
    const horizontal=i<20;
    const x=28+(horizontal?i%4:(i-20)%5)*60;
    const y=28+(horizontal?Math.floor(i/4):Math.floor((i-20)/5))*60;
    const line='x1="'+(x+(horizontal?7:0))+'" y1="'+(y+(horizontal?0:7))+'" x2="'+(x+(horizontal?53:0))+'" y2="'+(y+(horizontal?0:53))+'"';
    const description=(horizontal?'Waagerechte':'Senkrechte')+' Kante, Zeile '+(1+(y-28)/60)+', Spalte '+(1+(x-28)/60);
    const tap='x="'+(x+(horizontal?7:-11))+'" y="'+(y+(horizontal?-11:7))+'" width="'+(horizontal?46:22)+'" height="'+(horizontal?22:46)+'"';
    return '<line '+line+' stroke="'+(color[owner]||(ui.edge===i?color[role]:'#805a43'))+'" stroke-width="'+
      (owner||ui.edge===i?6:1)+'" stroke-linecap="round"/>'+
      (!owner&&hasTurn?'<rect '+tap+' fill="transparent" tabindex="0" role="button" aria-label="'+description+
      '" aria-pressed="'+(ui.edge===i)+'" data-edge="'+i+'"/>':'');
  }).join('');
  host.innerHTML='<p class="soft">Rot '+state.owners.filter(s=>s==='guest').length+' · Gold '+state.owners.filter(s=>s==='author').length+
    '</p><svg class="box-court" viewBox="0 0 296 296" aria-label="Gitter mit vier mal vier Kästchen">'+tiles+edges+dots+'</svg>'+
    '<p class="soft">Ein geschlossenes Kästchen gibt dir einen weiteren Zug.</p>';
  host.querySelectorAll('[data-edge]').forEach(line=>{
    const select=focus=>{
      ui.edge=Number(line.dataset.edge);
      boxes(host,ctx);
      if(focus) host.querySelector('[data-edge="'+ui.edge+'"]').focus({preventScroll:true});
    };
    line.onclick=()=>select(false);
    line.onkeydown=e=>{if(e.key==='Enter'||e.key===' ') {e.preventDefault();select(true);}};
  });
  confirm(host,hasTurn&&Number.isInteger(ui.edge),()=>send({type:'edge',edge:ui.edge}));
}
function golf(host,ctx) {
  const {state,role,hasTurn,ui,send,animate}=ctx;
  const track=course[state.number%course.length];
  const [x,y]=state.balls[role];
  const [hx,hy]=track.hole;
  const walls=track.walls.map(([a,b,w,h])=>'<rect x="'+a+'" y="'+b+'" width="'+w+'" height="'+h+
    '" rx="5" fill="#885532" stroke="#e2b477" stroke-width="3"/>').join('');
  host.innerHTML='<p class="soft">'+(state.number%course.length+1)+' / 5 · '+track.name+
    ' · Rot '+state.strokes.guest+' / Gold '+state.strokes.author+'</p>'+
    '<svg class="golf-court" role="img" aria-label="Minigolfbahn. Zum Zielen tippen." viewBox="0 0 318 600"><g id="track" transform="translate(0 600) rotate(-90)">'+
    '<defs><pattern id="grass" width="75" height="75" patternUnits="userSpaceOnUse"><rect width="75" height="75" fill="#4f7550"/><rect width="38" height="75" fill="#456743"/></pattern></defs>'+
    '<rect width="600" height="318" fill="url(#grass)" stroke="#d49354" stroke-width="9"/>'+walls+
    '<circle cx="'+hx+'" cy="'+hy+'" r="13" fill="#151e19" stroke="#f3e5b6" stroke-width="2"/>'+
    '<path d="M'+hx+' '+(hy-5)+'v-32l24 7-24 9" stroke="#ffd48f" stroke-width="3" fill="#b43d40"/>'+
    '<line id="aim" x1="'+x+'" y1="'+y+'" x2="'+x+'" y2="'+y+'" stroke="#ffedb2" stroke-width="3" stroke-dasharray="6 7"/>'+
    ['author','guest'].map(name=>'<circle id="ball-'+name+'" cx="'+state.balls[name][0]+'" cy="'+state.balls[name][1]+
      '" r="'+(name===role?9:7)+'" fill="'+color[name]+'" stroke="#fdf1c3" stroke-width="2"/>').join('')+'</g></svg>'+
    (hasTurn?'<div class="actions"><button class="secondary" id="left-aim" aria-label="Richtung links drehen">↶</button>'+
      '<button class="secondary" id="right-aim" aria-label="Richtung rechts drehen">↷</button>'+
      '<button class="secondary" id="lock-power">Kraft setzen</button></div><div class="golf-meter" aria-label="Kraftanzeige"><span></span></div>':'');
  const svg=host.querySelector('svg');
  const aim=svg.querySelector('#aim');
  const meter=host.querySelector('.golf-meter span');
  const start=performance.now();
  let animationFrame;
  let power=0;
  let lockButton=host.querySelector('#lock-power');
  let submitButton;
  function select(angle) {
    ui.angle=angle;
    aim.setAttribute('x2',x+Math.cos(angle)*91);
    aim.setAttribute('y2',y+Math.sin(angle)*91);
    if(submitButton) submitButton.disabled=ui.power===undefined;
  }
  if(hasTurn) {
    if(ui.angle!==undefined) select(ui.angle);
    svg.addEventListener('pointerup',e=>{
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.querySelector('#track').getScreenCTM().inverse());
      if(Math.hypot(p.x-x,p.y-y)>2) select(Math.atan2(p.y-y,p.x-x));
    });
    host.querySelector('#left-aim').onclick=()=>select((ui.angle??0)-Math.PI/12);
    host.querySelector('#right-aim').onclick=()=>select((ui.angle??0)+Math.PI/12);
    lockButton.onclick=()=>{
      if(ui.power===undefined) {ui.power=power;lockButton.textContent='Kraft neu wählen';}
      else {ui.power=undefined;lockButton.textContent='Kraft setzen';}
      submitButton.disabled=ui.angle===undefined||ui.power===undefined;
    };
    confirm(host,ui.angle!==undefined&&ui.power!==undefined,()=>send({type:'stroke',angle:ui.angle,power:ui.power}),'Schlag abschicken');
    submitButton=host.querySelector('.primary');
  }
  const shot=animate?state.last:null;
  const path=shot?stroke(track,shot.from,shot.angle,shot.power,true).frames:null;
  const ball=path?svg.querySelector('#ball-'+shot.role):null;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  function paint(now) {
    if(!host.isConnected) return;
    if(meter) {
      const progress=(now-start)%1700/850;
      power=progress<=1?progress:2-progress;
      meter.style.left=(ui.power??power)*98+'%';
    }
    if(ball&&!reduced) {
      const frame=path[Math.max(0,Math.min(path.length-1,Math.floor((now-start)/10)))];
      ball.setAttribute('cx',frame[0]);
      ball.setAttribute('cy',frame[1]);
    }
    if(meter || (ball && now-start<path.length*10)) animationFrame=requestAnimationFrame(paint);
  }
  animationFrame=requestAnimationFrame(paint);
  dispose=()=>cancelAnimationFrame(animationFrame);
}
export function bestLabel(state,role) {
  return 'Du '+state.best[role]+' · '+(role==='guest'?'Autor':'Mitspielerin')+' '+state.best[opponent(role)];
}
function sled(host,{state,role,ui,send}) {
  host.innerHTML='<p class="soft" id="best-label">'+bestLabel(state,role)+
    '</p><canvas class="sled-canvas" width="400" height="480" aria-label="Verschneite Schlittenbahn mit fünf Spuren"></canvas>'+
    '<div class="status" id="score">0 Punkte · Tempo 1</div><div class="actions sled-controls"><button class="secondary" id="l" aria-label="Links">←</button>'+
    '<button class="primary" id="start">Start</button><button class="secondary" id="r" aria-label="Rechts">→</button></div>';
  const canvas=host.querySelector('canvas');
  const ctx=canvas.getContext('2d');
  const score=host.querySelector('#score');
  const start=host.querySelector('#start');
  const laneX=(lane,y=401)=>200+(lane-2)*(35+26*Math.min(1,y/401));
  let run=newRun(),waveIndex=0,inputs=[],queue=[],raf=0,origin=0,live=false,shown=-1;
  const waves=sleighWaves(state.seed,108000);
  function shape(x,y,w,h,shade,r=5) {
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=shade;ctx.fill();
  }
  function draw() {
    const bg=ctx.createLinearGradient(0,0,0,480);
    bg.addColorStop(0,'#506581');bg.addColorStop(0.56,'#8da7c9');bg.addColorStop(1,'#e0edf6');
    ctx.fillStyle=bg;ctx.fillRect(0,0,400,480);
    ctx.beginPath();ctx.moveTo(141,0);ctx.lineTo(259,0);ctx.lineTo(368,480);ctx.lineTo(32,480);ctx.closePath();
    ctx.fillStyle='#c0d8ec88';ctx.fill();
    const drift=(run.tick*4)%67;
    for(let i=0;i<10;i++) {
      const y=i*67+drift-67;
      const scale=0.25+Math.max(0,y)/480*0.95;
      for(const side of [-1,1]){
        const x=200+side*(85+Math.max(0,y)/4+i%3*8);
        shape(x-3*scale,y-4*scale,6*scale,34*scale,'#5d463b');
        for(let j=0;j<3;j++) {
          const height=(31+j*9)*scale,width=(14+j*8)*scale;
          const top=y+(j*12-47)*scale;
          ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x-width,top+height);ctx.lineTo(x+width,top+height);ctx.closePath();
          ctx.fillStyle=j%2?'#3f605e':'#345655';ctx.fill();
          ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x-width*.65,top+height*.68);
          ctx.lineTo(x+width*.69,top+height*.67);ctx.closePath();ctx.fillStyle='#b7cddd';ctx.fill();
        }
      }
    }
    for(let i=0;i<5;i++) {
      ctx.beginPath();ctx.moveTo(laneX(i,0),0);ctx.lineTo(laneX(i,450),480);
      ctx.strokeStyle='#ebf4ff75';ctx.lineWidth=1.5;ctx.stroke();
    }
    for(let i=0;i<40;i++) {
      ctx.beginPath();ctx.arc(i*67%399,(i*37+run.tick*(i%3+1))%480,1+i%3*.36,0,2*Math.PI);
      ctx.fillStyle='#fffc';ctx.fill();
    }
    for(const wave of waves.slice(waveIndex,waveIndex+2)) {
      if(run.tick<wave.show || run.tick>wave.at) continue;
      const t=(run.tick-wave.show)/(wave.at-wave.show);
      const y=28+365*t;
      const radius=10+14*t;
      for(const lane of wave.blocked) {
        const x=laneX(lane,y);
        const gradient=ctx.createRadialGradient(x-6,y-7,2,x,y,radius);
        gradient.addColorStop(0,'#fff');gradient.addColorStop(1,'#6885aa');
        ctx.beginPath();ctx.arc(x,y,radius,0,2*Math.PI);ctx.fillStyle=gradient;ctx.fill();
      }
      if(wave.gift!==null) {
        const x=laneX(wave.gift,y);
        shape(x-radius*.65,y-radius*.65,radius*1.3,radius*1.3,'#a83238',3);
        shape(x-2,y-radius*.65,4,radius*1.3,'#ffcd63',1);
        shape(x-radius*.65,y-2,radius*1.3,4,'#ffcd63',1);
      }
    }
    const x=laneX(run.x);
    shape(x-25,407,9,30,'#624325');
    shape(x+16,407,9,30,'#624325');
    shape(x-22,392,44,38,'#963735',10);
    shape(x-19,410,38,10,'#cb9d52',6);
    shape(x-11,383,22,22,'#e6b490',10);
    shape(x-13,378,26,10,'#60292e',5);
    if(run.ended) {
      shape(65,183,270,61,'#261914de',12);
      ctx.font='bold 24px Georgia';ctx.textAlign='center';ctx.fillStyle='#ffdfa3';
      ctx.fillText('Im Schnee gelandet!',200,222);
    }
  }
  function steer(direction) {if(live && queue.length<4) queue.push(direction);}
  const key=e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight') {e.preventDefault();steer(e.key==='ArrowLeft'?-1:1);}
  };
  window.addEventListener('keydown',key);
  host.querySelector('#l').onclick=()=>steer(-1);
  host.querySelector('#r').onclick=()=>steer(1);
  function tick(now) {
    const until=Math.min(108000,Math.floor((now-origin)/(1000/sledTickRate)));
    while(run.tick<until && !run.ended) {
      const direction=queue.shift();
      if(direction) inputs.push([run.tick+1,direction]);
      const wave=waves[waveIndex];
      sledStep(run,wave,direction);
      if(wave?.at===run.tick && !run.ended) waveIndex++;
    }
    draw();
    const points=Math.floor(run.points/sledTickRate);
    if(points!==shown) {
      shown=points;
      score.textContent=points+' Punkte · Tempo '+Math.min(10,1+Math.floor(run.tick/(sledTickRate*9)));
    }
    if(run.ended || run.tick===108000) {
      live=ui.live=false;
      start.disabled=false;
      start.textContent='Noch einmal';
      if(run.ended) send({type:'score',inputs,ticks:run.tick});
      return;
    }
    raf=requestAnimationFrame(tick);
  }
  start.onclick=()=>{
    run=newRun();waveIndex=0;inputs=[];queue=[];shown=-1;
    live=ui.live=true;start.disabled=true;origin=performance.now();raf=requestAnimationFrame(tick);
  };
  draw();
  dispose=()=>{cancelAnimationFrame(raf);window.removeEventListener('keydown',key);ui.live=false;};
}
export function drawGame(host,context) {
  disposeGame();
  ({four,ships,boxes,golf,sleigh:sled})[context.state.game](host,context);
}
