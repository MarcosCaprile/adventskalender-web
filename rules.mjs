export const games = ['four', 'ships', 'boxes', 'golf', 'sleigh'];
export const dayFor = {four:2, ships:6, boxes:10, golf:14, sleigh:22};
export const gameNames = {four:'Vier gewinnt', ships:'Schiffe versenken', boxes:'Käsekästchen', golf:'Minigolf', sleigh:'Schlittenfahrt'};
export const opponent = role => role === 'guest' ? 'author' : 'guest';
export const row = (length, fn) => Array.from({length}, fn);
const demand = (condition, message) => { if (!condition) throw new Error(message); };
export function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export const fleet = [5,4,3,3,2];
export const course = [
  {name:'Die Fichtenkurve',start:[34,107],hole:[564,104],walls:[[138,0,30,118],[238,148,32,170],[359,0,34,101],[464,144,27,173]]},
  {name:'Am Laternenweg',start:[37,70],hole:[564,247],walls:[[146,0,34,177],[282,135,33,183],[407,0,34,201],[498,280,19,38]]},
  {name:'Unter der Brücke',start:[43,247],hole:[561,68],walls:[[115,152,29,166],[226,0,32,174],[343,144,33,174],[472,0,34,185]]},
  {name:'Die Holzwerkstatt',start:[38,156],hole:[564,157],walls:[[114,0,30,106],[199,109,39,209],[325,0,37,172],[448,135,34,183]]},
  {name:'Oben am Giebel',start:[37,266],hole:[561,240],walls:[[118,132,32,186],[218,0,37,174],[333,137,33,181],[447,0,32,179],[510,281,24,37]]}
];
export const golfBounds = [600,318];
const ballRadius = 7;
export function stroke(track, ball, angle, power, record = false) {
  demand(Number.isFinite(angle) && Number.isFinite(power) && power >= 0 && power <= 1, 'Ungültiger Schlag.');
  const speed = 1.05 + power * 6.6;
  let [x,y] = ball;
  let vx = Math.cos(angle) * speed;
  let vy = Math.sin(angle) * speed;
  const frames = [[x,y]];
  const hitsWall = (a,b) => a < ballRadius || b < ballRadius || a > golfBounds[0] - ballRadius ||
    b > golfBounds[1] - ballRadius || track.walls.some(([l,t,w,h]) =>
      a > l-ballRadius && a < l+w+ballRadius && b > t-ballRadius && b < t+h+ballRadius);
  for (let step = 0; step < 260 && Math.hypot(vx,vy) >= 0.09; step++) {
    if (hitsWall(x+vx,y)) vx *= -0.76;
    else x += vx;
    if (hitsWall(x,y+vy)) vy *= -0.76;
    else y += vy;
    if (record) frames.push([x,y]);
    if (Math.hypot(x-track.hole[0], y-track.hole[1]) <= 10) {
      if (record) frames.push(track.hole);
      return {ball:[...track.hole], won:true, frames};
    }
    vx *= 0.961;
    vy *= 0.961;
  }
  return {ball:[x,y], won:false, frames};
}
export function boxEdges(x,y) {
  return [y*4+x, (y+1)*4+x, 20+y*5+x, 21+y*5+x];
}
const squares = row(16, (_, i) => boxEdges(i%4, Math.floor(i/4)));
export function newGame(game, number=0, seed=1) {
  const starter = number%2 ? 'author' : 'guest';
  const base = {game, number, turn:starter, winner:null, last:null};
  if (game === 'four') return {...base, board:row(42, () => null)};
  if (game === 'ships') return {...base, turn:'guest', fleets:{guest:null, author:null}, shots:{guest:[],author:[]}};
  if (game === 'boxes') {
    const edges = row(40, () => null);
    const rng = random(seed);
    const order = edges.map((_,i) => [rng(),i]).sort(([a],[b]) => a-b);
    for (const [,i] of order) {
      if (edges.filter(Boolean).length === 9) break;
      if (squares.every(s => !s.includes(i) || s.filter(j => edges[j]).length < 2)) edges[i] = 'start';
    }
    return {...base, edges, owners:row(16, () => null)};
  }
  if (game === 'golf') {
    const track = course[number%course.length];
    return {...base, balls:{guest:[...track.start], author:[...track.start]}, strokes:{guest:0,author:0}};
  }
  return {...base, turn:null, seed, best:{guest:0,author:0}};
}
export function shipCells(ship, size) {
  demand(ship && Number.isInteger(ship.x) && Number.isInteger(ship.y) && typeof ship.vertical === 'boolean',
    'Setze alle Schiffe auf das Raster.');
  demand(ship.x >= 0 && ship.y >= 0 && ship.x+(ship.vertical ? 1 : size) <= 10 &&
    ship.y+(ship.vertical ? size : 1) <= 10, 'Das Schiff passt hier nicht aufs Brett.');
  return row(size, (_,i) => ship.x+(ship.vertical ? 0 : i) + (ship.y+(ship.vertical ? i : 0))*10);
}
export function placeFleetShip(ship, size, occupied) {
  const cells=shipCells(ship,size);
  demand(!cells.some(cell=>occupied.includes(cell)), 'Schiffe dürfen sich nicht überlappen.');
  demand(!cells.some(cell=>occupied.some(other=>Math.abs(cell%10-other%10)<=1 &&
    Math.abs(Math.floor(cell/10)-Math.floor(other/10))<=1)),
  'Lass auch diagonal mindestens ein freies Feld zwischen zwei Schiffen.');
  return cells;
}
export function validateFleet(ships) {
  demand(Array.isArray(ships) && ships.length === fleet.length, 'Setze zuerst alle fünf Schiffe.');
  const occupied=[];
  return ships.map((ship,i)=>{
    const cells=placeFleetShip(ship,fleet[i],occupied);
    occupied.push(...cells);
    return cells;
  });
}
export function view(state, role) {
  if (state.game !== 'ships') return state;
  const other = opponent(role);
  const sunkShips=Object.fromEntries(['guest','author'].map(shooter=>{
    const hits=new Set(state.shots[shooter].filter(shot=>shot.result!=='miss').map(shot=>shot.cell));
    return [shooter,(state.fleets[opponent(shooter)]||[]).filter(ship=>ship.every(cell=>hits.has(cell)))];
  }));
  return {...state, ready:{guest:!!state.fleets.guest,author:!!state.fleets.author},sunkShips,
    fleets:{[role]:state.fleets[role], [other]:null}};
}
function fourWon(board, x, y, role) {
  return [[1,0],[0,1],[1,1],[1,-1]].some(([dx,dy]) => {
    let total = 1;
    for (const direction of [-1,1]) {
      for (let n=1; n<4; n++) {
        const a=x+direction*n*dx, b=y+direction*n*dy;
        if (a<0 || a>=7 || b<0 || b>=6 || board[b*7+a]!==role) break;
        total++;
      }
    }
    return total >= 4;
  });
}
export function move(original, role, action, seed=1) {
  if (action.type === 'again') {
    demand(original.winner, 'Diese Runde läuft noch.');
    return newGame(original.game,original.number+1,seed);
  }
  const state = structuredClone(original);
  const other = opponent(role);
  if (state.game === 'sleigh') {
    demand(action.type === 'score', 'Ungültige Aktion.');
    const score = replay(state.seed, action.inputs, action.ticks);
    state.best[role] = Math.max(score,state.best[role]);
    return state;
  }
  demand(!state.winner && state.turn === role, 'Du bist gerade nicht am Zug.');
  state.turn = other;
  state.last = {role};
  switch (state.game) {
    case 'four': {
      const x = action.column;
      demand(action.type === 'drop' && Number.isInteger(x) && x>=0 && x<7, 'Wähle eine Spalte.');
      let y=5;
      while (y>=0 && state.board[y*7+x]) y--;
      demand(y>=0, 'Diese Spalte ist voll.');
      state.board[y*7+x] = role;
      state.last = {role,x,y};
      if (fourWon(state.board,x,y,role)) state.winner = role;
      else if (state.board.every(Boolean)) state.winner = 'draw';
      break;
    }
    case 'ships': {
      if (!state.fleets[role]) {
        demand(action.type === 'place', 'Setze zuerst deine Flotte.');
        state.fleets[role] = validateFleet(action.ships);
        break;
      }
      const cell = action.cell;
      demand(action.type === 'fire' && state.fleets[other] && Number.isInteger(cell) && cell>=0 && cell<100, 'Wähle ein Zielfeld.');
      demand(!state.shots[role].some(shot => shot.cell===cell), 'Dort hast du schon geschossen.');
      const ship = state.fleets[other].find(cells => cells.includes(cell));
      const result = !ship ? 'miss' : ship.every(c => c===cell || state.shots[role].some(s => s.cell===c)) ? 'sunk' : 'hit';
      const shot = {cell,result};
      state.shots[role].push(shot);
      state.last = {role,...shot};
      if (state.shots[role].filter(s => s.result!=='miss').length===17) state.winner = role;
      else if (result!=='miss') state.turn = role;
      break;
    }
    case 'boxes': {
      const i=action.edge;
      demand(action.type==='edge' && Number.isInteger(i) && i>=0 && i<40 && !state.edges[i], 'Wähle eine freie Kante.');
      state.edges[i]=role;
      state.last={role,edge:i};
      squares.forEach((edges,j) => {
        if (!state.owners[j] && edges.every(edge => state.edges[edge])) {
          state.owners[j]=role;
          state.turn=role;
        }
      });
      if (state.edges.every(Boolean)) {
        const guest = state.owners.filter(owner => owner==='guest').length;
        state.winner = guest===8 ? 'draw' : guest>8 ? 'guest' : 'author';
      }
      break;
    }
    case 'golf': {
      demand(action.type==='stroke','Wähle Richtung und Kraft.');
      const track=course[state.number%course.length];
      const from=state.balls[role];
      const result=stroke(track,from,action.angle,action.power);
      state.balls[role]=result.ball;
      state.strokes[role]++;
      state.last={role,from,angle:action.angle,power:action.power};
      if (result.won) state.winner=role;
      break;
    }
  }
  if (state.winner) state.turn=null;
  return state;
}
export const sledTickRate = 30;
const lanes = [0,1,2,3,4];
const warningTicks = 43;
const escapeDistance = 2;
const patterns = row(31, (_,i) => {
  const safe=lanes.filter(lane => (i+1)&(1<<lane));
  return {safe,blocked:lanes.filter(lane=>!safe.includes(lane))};
});
export function sleighWaves(seed, end) {
  const rng=random(seed);
  let at=90, refuge=2, previousSafe=[2];
  const waves=[];
  while (at-warningTicks<=end) {
    const level=Math.min(10,1+Math.floor(at/(sledTickRate*9)));
    const count=Math.min(4,1+Math.floor(level/3));
    // A player can finish a wave in any unblocked lane. Keep a reachable exit for each such lane.
    const possible=patterns.filter(({safe,blocked})=>blocked.length===count &&
      previousSafe.every(from=>safe.some(to=>Math.abs(to-from)<=escapeDistance)));
    const {safe,blocked}=possible[Math.floor(rng()*possible.length)];
    const reachable=safe.filter(lane=>Math.abs(lane-refuge)<=escapeDistance);
    refuge=reachable[Math.floor(rng()*reachable.length)];
    previousSafe=safe;
    const gift=rng()<0.68 ? refuge : null;
    waves.push({at,show:at-warningTicks+Math.floor((level-1)/3),blocked,gift,refuge,level});
    at+=Math.max(46,79-level*3);
  }
  return waves;
}
export function sledStep(run,wave,direction=0) {
  if (direction) run.target=Math.max(0,Math.min(4,run.target+direction));
  run.tick++;
  run.x+=Math.max(-0.085,Math.min(0.085,run.target-run.x));
  const level=Math.min(10,1+Math.floor((run.tick-1)/(sledTickRate*9)));
  run.points+=level;
  if (wave?.at!==run.tick) return;
  if (wave.blocked.some(lane => Math.abs(lane-run.x)<0.49)) run.ended=true;
  else if (wave.gift!==null && Math.abs(wave.gift-run.x)<0.43) run.points+=300;
}
export function newRun() { return {target:2,x:2,tick:0,points:0,ended:false}; }
export function replay(seed,inputs,ticks) {
  demand(Number.isInteger(ticks) && ticks>=90 && ticks<=108000 && Array.isArray(inputs) && inputs.length<=ticks, 'Ungültiger Lauf.');
  const timeline=new Map();
  for (const entry of inputs) {
    demand(Array.isArray(entry) && entry.length===2, 'Ungültiger Lauf.');
    const [at,direction]=entry;
    demand(Number.isInteger(at) && at>0 && at<=ticks && (direction===1 || direction===-1) && !timeline.has(at), 'Ungültiger Lauf.');
    timeline.set(at,direction);
  }
  const waves=sleighWaves(seed,ticks);
  let index=0;
  const run=newRun();
  while (run.tick<ticks && !run.ended) {
    const wave=waves[index];
    sledStep(run,wave,timeline.get(run.tick+1));
    if (wave?.at===run.tick) index++;
  }
  demand(run.ended && run.tick===ticks, 'Der Lauf ist noch nicht beendet.');
  return Math.floor(run.points/sledTickRate);
}
