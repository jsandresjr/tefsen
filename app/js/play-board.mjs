import { escapeHTML as esc, icon } from './utils.js';
import { hasPro } from './member-tools.mjs?v=112';

const pieceNames={k:'king', q:'queen', b:'bishop', n:'knight', r:'rook', p:'pawn'};
const shapes={
  p:'<path d="M17 34q5-6 5-13a7 7 0 1 1 6 0q0 7 5 13Z"/>',
  n:'<path d="M16 34q1-7 8-15l-10 5-4-5 10-11 2-5 4 5q15 2 12 26Z"/><circle cx="20" cy="14" r="1"/><path d="M30 13q6 6 3 15" fill="none"/>',
  r:'<path d="M15 34l3-15-5-4V7h6v5h4V7h5v5h4V7h5v8l-5 4 3 15ZM18 19h14"/>',
  b:'<path d="M16 34q7-5 5-10Q10 17 25 6q15 11 4 18-2 5 5 10ZM21 24h8M21 11l5 6"/><circle cx="25" cy="5" r="2"/>',
  q:'<path d="M16 34 9 12l10 8 6-13 6 13 10-8-7 22Z"/><circle cx="9" cy="11" r="2.4"/><circle cx="41" cy="11" r="2.4"/><circle cx="25" cy="6" r="2.4"/><path d="M16 28q9-3 18 0" fill="none"/>',
  k:'<path d="M25 3v11m-5-7h10M16 34l-3-10q-3-12 8-8l4-4 4 4q11-4 8 8l-3 10ZM25 13v13M15 28q10-3 20 0" />'
};
function piece(p) {
  return `<svg aria-hidden="true" viewBox="0 0 50 48" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" class="${p===p.toLowerCase()?'black':'white'}">
    ${shapes[p.toLowerCase()]}<path d="M15 34h20l4 7v2H11v-2Z"/><path d="M14 39h22"/></svg>`;
}
export function boardSquares(fen,white) {
  const rows=fen.split(' ')[0].split('/');
  if (rows.length!==8) throw Error('Invalid board');
  const cells=rows.flatMap((row,y)=>{
    const expanded=row.replace(/[1-8]/g,n=>' '.repeat(Number(n)));
    if (!/^[rkqpnbRKQPNB ]{8}$/.test(expanded)) throw Error('Invalid board');
    return [...expanded].map((p,x)=>({square:'abcdefgh'[x]+(8-y),p:p.trim(),dark:(x+y)%2}));
  });
  return white?cells:cells.reverse();
}
export function matchTitle(m,uid) {
  if (m.status==='pending') return m.expiresAt<=Date.now()?'Invitation expired':m.invitedUid===uid?'Your invitation':'Waiting for a response';
  if (m.status==='finished') return (m.winnerUid ? (m.winnerUid===uid?'You won':'You lost') : 'Draw')+' · '+String(m.result || 'finished').replaceAll('_',' ');
  if (m.status!=='playing') return m.status==='declined'?'Invitation declined':'Invitation canceled';
  const turn=m.fen.split(' ')[1]==='w'?m.whiteUid:m.blackUid;
  return (turn===uid?'Your move':'Opponent’s move')+(m.inCheck?' · Check':'');
}
const btn=(attr,text,disabled=false)=>`<button type="button" ${attr} ${disabled?'disabled':''}>${text}</button>`;
const read=key=>{try{return JSON.parse(localStorage.getItem(key));}catch{return null;}};
function save(key,data) {try{ localStorage.setItem(key,JSON.stringify(data));return true;}catch{return false;}}

const reactions=new Map([['👋','Hello'],['👍','Nice move'],['👏','Well played'],['🤔','Thinking'],['🔥','Brilliant']]);
export function opponentSignal(board,uid) {
  if(board?.status!=='playing' || !board.playerIds?.includes(uid)) return null;
  const signal=board[board.whiteUid===uid?'blackReaction':'whiteReaction'];
  return reactions.has(signal?.emoji) && Number.isSafeInteger(signal.at) ? signal : null;
}

export function mountBoard({root,viewer,active,dispose,profile,chess,listen,get,back,link,errorPage},id) {
  const uid=viewer.uid, solo=id==='solo';
  const savedKey='tefsen.solo.v1.'+uid,themeKey='tefsen.board.'+uid;
  let game=null, selected='', promotion=[], pending=false, flipped=false, opponent=solo?'Computer':'Opponent';
  let worker, token=0, history=[], archive, frame=null, difficulty='easy', asWhite=true, timer, message='';
  const find=s=>root.querySelector(s);
  const title=()=>`<header>${back('games','Games')}<h1>Chess</h1><small>${solo?'Computer':'Online'}</small></header>`;
  const playing=()=>game.status==='playing' && frame===null;
  const turn=()=>game.fen.split(' ')[1]==='w'?game.whiteUid:game.blackUid;
  const canMove=()=>!pending && playing() && turn()===uid;
  // A completed round includes the computer reply, except when our move ended the game.
  const undoCount=()=>history.length>(asWhite?0:1) ? (turn()===uid?2:1) : 0;
  const pro=()=>hasPro(profile());
  const muteKey='tefsen.muteChess.'+uid;
  let muted=read(muteKey)===true, sending=false, cooldown, flashTimer, signalText='', lastSignal=0;
  function reactionBar() {
    if (solo || !playing()) return '';
    return `<div class="chess-quick" role="group" aria-label="Chess reactions">
      ${muted?'':Array.from(reactions,([emoji,label])=>btn('data-emoji="'+emoji+'" title="'+label+'" aria-label="React: '+label+'"',emoji,sending)).join('')}
      ${btn('data-mute aria-pressed="'+muted+'" aria-label="Mute reactions"',muted?'Unmute reactions':'Mute')}
    </div>`;
  }
  function flash(text) {
    signalText=text;
    clearTimeout(flashTimer);
    const el=find('[data-signal]');
    if(el) el.textContent=text;
    if(text) flashTimer=setTimeout(()=>flash(''),3500);
  }
  async function react(emoji) {
    if (solo || !playing() || muted || sending || !reactions.has(emoji)) return;
    sending=true;
    root.querySelectorAll('[data-emoji]').forEach(b=>b.disabled=true);
    try {
      await chess({action:'react',matchId:id,revision:game.revision,emoji});
      if (active() && playing() && !muted) flash('You '+emoji);
    } catch(error) {
      if (active() && playing() && !muted) flash(error.code==='functions/resource-exhausted'?'Wait a moment':'Reaction unavailable');
    } finally {
      if(active()) cooldown=setTimeout(()=>{
        sending=false;
        root.querySelectorAll('[data-emoji]').forEach(b=>b.disabled=false);
      },5000);
    }
  }
  function draw(focus) {
    if (!active() || !game) return;
    const status=matchTitle(game,uid);
    if (game.status==='pending' || !game.fen) {
      const open=game.status==='pending' && game.expiresAt>Date.now();
      const invited=game.invitedUid===uid;
      root.innerHTML=title()+`<div class="play-card"><h2>${esc(opponent)}</h2><p>${status}</p>
        <div class="member-controls">${!open?link('games','All games'):invited?
          btn('data-match="accept"','Accept',pending)+btn('data-match="decline"','Decline',pending):
          btn('data-match="cancel"','Cancel invitation',pending)}</div><p role="status">${esc(message)}</p></div>`;
      return;
    }
    const white=(game.whiteUid===uid)!==flipped;
    const [fen,last,san]=frame===null?[game.fen,game.lastMove,game.lastMoveSan]:archive[frame];
    const cells=boardSquares(fen,white);
    const options=canMove()?game.legalMoves:[];
    const shade=pro() && ['jade','copper'].includes(read(themeKey))?read(themeKey):'classic';
    const pieces=cells.map(({square,p,dark},index)=>{
      const target=selected && options.some(m=>m.startsWith(selected+square));
      const origin=options.some(m=>m.startsWith(square));
      const name=p?(p===p.toUpperCase()?'White ':'Black ')+pieceNames[p.toLowerCase()]:'Empty';
      const recent=[last?.slice(0,2),last?.slice(2,4)].includes(square);
      return `<button type="button" data-square="${square}" class="${dark?'dark':''} ${recent?'last':''} ${target?'legal':''} ${p?'piece':''}"
        aria-label="${square} ${name}${target?', legal move':''}" aria-pressed="${square===selected}" aria-disabled="${!target&&!origin}"
        tabindex="${square===(focus || selected || (white?'e2':'e7'))?0:-1}">
        ${index%8===0?`<small>${square[1]}</small>`:''}${p?piece(p):''}${index>=56?`<small class="file">${square[0]}</small>`:''}</button>`;
    }).join('');
    root.innerHTML=title()+`<div class="play-game">
      <div class="play-score"><strong>${esc(opponent)}</strong>${!solo && playing()?`<span class="chess-signal" role="status" data-signal>${esc(signalText)}</span>`:''}<span>You play ${game.whiteUid===uid?'White':'Black'}</span></div>
      <div class="play-board ${shade}" dir="ltr" role="group" aria-label="Chessboard">${pieces}</div>
      <div class="play-score" role="status"><strong>${frame===null?status:'Replay · '+frame+' / '+history.length}</strong>
        <span>${san?'Last move '+esc(san):'Starting position'}</span></div>
      ${promotion.length?`<div class="member-controls">Promote to ${promotion.map(move=>btn('data-promotion="'+move[4]+'"',pieceNames[move[4]])).join('')}${btn('data-clear','Cancel')}</div>`:''}
      ${reactionBar()}
      <p role="status" data-board-message>${esc(message)}</p>
      <div class="member-controls">
        ${btn('data-flip','Flip board')}
        ${solo ? btn('data-undo','Undo',pending||frame!==null||!undoCount())+btn('data-new','New game') :
          playing()?btn('data-match="resign"','Resign',pending):link('games','All games')}
        ${pro()?`<label>Board <select data-tint>${['classic','copper','jade'].map(t=>`<option value="${t}" ${shade===t?'selected':''}>${t}</option>`).join('')}</select></label>`:''}
      </div>
      ${solo && history.length ? `<div class="member-controls" aria-label="Replay moves">
        ${btn('data-step="-1"','Previous',pending||frame===0)}${btn('data-step="1"','Next',frame===null)}
        ${frame!==null?btn('data-current','Current board'):''}</div>`:''}
    </div>`;
    if (focus) find(`[data-square="${focus}"]`)?.focus({preventScroll:true});
    if (promotion.length) find('[data-promotion]')?.focus({preventScroll:true});
  }
  function reset() { selected='';promotion=[];frame=null;message=''; }
  function receive(next) {
    if (!active() || !next?.playerIds?.includes(uid)) return errorPage('This game is unavailable.');
    if (game && next.revision<game.revision) return;
    const incoming=opponentSignal(next,uid);
    if (incoming && incoming.at>lastSignal) {
      lastSignal=incoming.at;
      if(game && !muted && playing()) flash('Opponent '+incoming.emoji);
    }
    // Same-revision notifications never redraw a selected piece or promotion picker.
    if (game && next.revision===game.revision) return;
    if (next.status!=='playing') flash('');
    clearTimeout(timer);
    reset(); game=next; pending=false;
    draw();
    if (game.status==='pending' && game.expiresAt>Date.now()) {
      timer=setTimeout(()=>draw(),game.expiresAt-Date.now()+100);
    }
  }
  async function update(action,move) {
    if (!active() || pending || !game) return;
    if (action==='resign' && !confirm('Resign this game? Your opponent will win.')) return;
    const revision=game.revision;
    pending=true;
    reset();draw();
    try {
      const result=await chess({action,matchId:id,revision,...(move?{
        from:move.slice(0,2),to:move.slice(2,4),...(move[4]?{promotion:move[4]}:{})
      }:{})});
      if (active() && result.board) receive(result.board);
    } catch(e) {
      if (!active() || game.revision!==revision) return;
      pending=false;
      message=e.code==='functions/aborted'?'The board changed. Check the latest position.':'Couldn’t complete this action. Check the game and try again.';
      draw();
    }
  }
  function setup() {
    token++;game=null;history=[];pending=false;reset();
    root.innerHTML=title()+`<div class="play-card"><h2>Play the computer</h2>
      <p>Choose a side. Your game saves on this browser.</p>
      <label>Difficulty <select data-level><option value="easy">Easy</option><option value="standard">Standard</option></select></label>
      <div class="member-controls">${btn('data-side="white"','Play White')}${btn('data-side="black"','Play Black')}</div></div>`;
  }
  function calculate(ai=false) {
    pending=true;
    worker.postMessage({history,difficulty:ai?difficulty:null,token:++token});
  }
  function movePiece(move) {
    if (!canMove() || !game.legalMoves.includes(move)) return;
    if (!solo) return void update('move',move);
    reset(); history.push(move); calculate();
  }
  function choose(square) {
    if (!canMove() || promotion.length) return;
    const moves=selected?game.legalMoves.filter(m=>m.startsWith(selected+square)):[];
    if (moves.length===1) return movePiece(moves[0]);
    if (moves.length>1) promotion=moves;
    else selected=selected!==square && game.legalMoves.some(m=>m.startsWith(square))?square:'';
    draw(square);
  }
  root.onkeydown=e=>{
    const square=e.target.closest('[data-square]');
    if(!square) return;
    const delta={ArrowDown:8,ArrowUp:-8,ArrowLeft:-1,ArrowRight:1}[e.key];
    if(!delta)return;
    e.preventDefault();
    const cells=[...square.parentElement.children],next=cells[cells.indexOf(square)+delta];
    if(next && (Math.abs(delta)===8 || square.dataset.square[1]===next.dataset.square[1])){square.tabIndex=-1;next.tabIndex=0;next.focus();}
  };
  root.onchange=e=>{if(e.target.matches('[data-tint]')&&pro()){save(themeKey,e.target.value);draw();}};
  root.onclick=e=>{
    const b=e.target.closest('button');
    if (!b || !active()) return;
    const d=b.dataset;
    if(d.emoji)void react(d.emoji);
    if('mute' in d){
      muted=!muted;
      save(muteKey,muted);
      flash('');draw();
      find('[data-mute]')?.focus({preventScroll:true});
    }
    if(d.square)choose(d.square);
    if(d.promotion)movePiece(promotion.find(m=>m[4]===d.promotion));
    if('clear' in d){reset();draw();}
    if('flip' in d){flipped=!flipped;draw();}
    if(d.match)void update(d.match);
    if(d.side){asWhite=d.side==='white';difficulty=find('[data-level]').value;calculate();}
    if('new' in d && (!history.length || confirm('Replace your saved game?'))){save(savedKey,null);setup();}
    if('undo' in d && !pending && frame===null && undoCount()){
      history.splice(-undoCount());reset();calculate();
    }
    if(d.step && !pending) {
      const index=(frame??history.length)+Number(d.step);
      reset();frame=index>=history.length?null:Math.max(0,index);draw();
    }
    if('current' in d){reset();draw();}
  };
  dispose(()=>{clearTimeout(timer);clearTimeout(cooldown);clearTimeout(flashTimer);worker?.terminate();});
  if(!solo) {
    let loaded=false;
    listen('game',id,next=>{
      receive(next);
      if (next && !loaded) {
        loaded=true;
        void get(next.playerIds.find(p=>p!==uid)).then(person=>{
          if (active() && person) {opponent=person.fullName;draw();}
        });
      }
    },()=>errorPage('This game is unavailable. Check your connection or return to Games.'));
    return;
  }
  worker=new Worker(new URL('./solo-worker.js?v=113',import.meta.url));
  worker.onerror=()=>errorPage('Couldn’t start the chess engine. Reload the app and retry.');
  worker.onmessage=({data})=>{
    if (!active() || token!==data.token) return;
    if(data.error){
      root.innerHTML=title()+'<p>Couldn’t restore the board.</p>'+btn('data-new','Start over');
      return;
    }
    const result=data.result;
    if (result.move) {history.push(result.move);calculate();return;}
    pending=false;
    archive=result.replay;
    const whiteUid=asWhite?uid:'computer',blackUid=asWhite?'computer':uid;
    game={...result,whiteUid,blackUid,status:result.outcome?'finished':'playing',result:result.outcome,
      winnerUid:result.outcome==='checkmate'?(result.whiteTurn?blackUid:whiteUid):null};
    message=save(savedKey,{history,asWhite,difficulty})?'':'Browser storage unavailable. Your game won’t be saved.';
    if (playing() && turn()!==uid) {message='Computer is thinking…';calculate(true);}
    draw();
  };
  const saved=read(savedKey);
  if (Array.isArray(saved?.history) && typeof saved.asWhite==='boolean') {
    history=saved.history;asWhite=saved.asWhite;difficulty=saved.difficulty==='standard'?'standard':'easy';calculate();
  } else setup();
}
