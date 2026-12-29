import { escapeHTML as esc, icon, go } from './utils.js';
import { mountBoard, matchTitle } from './play-board.mjs?v=113';

const valid = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
const link = (route,label) => `<button type="button" class="social-secondary" data-route="${esc(route)}">${label}</button>`;
const back = (path,label) => `<button type="button" class="play-back" data-route="${path}" aria-label="${label}">${icon('arrow-left',20)}</button>`;
const date = at => new Date(at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const load = '<p class="play-note" role="status">Loading…</p>';
const name = person => esc(person?.fullName || 'Tefsen member');
const label = (title, note) => `<span class="play-name"><b>${title}</b><small>${note}</small></span>`;
export function createPlaySpace({state, shell, avatar, profile, call, watch, blocked, host}) {
  let page;
  function leave() {
    page?.dispose();
    page = null;
  }
  function open(route,id,extra) {
    const viewer = state.user;
    const uid = viewer.uid;
    const key = location.hash;
    if (page?.key === key && page.viewer === viewer && page.root.isConnected) return;
    leave();
    shell(`<section class="play-space" aria-label="Games">${load}</section>`,{right:false});
    const root = host.querySelector('.play-space');
    const cleanups = [];
    const session = page = { key,viewer,root,dispose:()=>cleanups.splice(0).forEach(fn=>fn()) };
    const active = () => page === session && state.user === viewer && root.isConnected && location.hash === key;
    const dispose = fn => cleanups.push(fn);
    const service = (op,payload) => call(viewer,op,payload);
    const chess = data => service('chessAction',data);
    const listen = (kind,target,onValue,onError) => dispose(watch(viewer,kind,target,
      value=>{if(active())onValue(value);},error=>{if(active())onError(error);}));
    const get = async target => target === uid ? state.profile : profile('firebase',target).catch(()=>null);
    const find = selector => root.querySelector(selector);
    const errorPage = message => {
      if (!active()) return;
      session.dispose();
      root.innerHTML = `<div class="play-card"><p role="alert">${esc(message)}</p><div class="member-controls">${link('games','Games')}<button data-again>Retry</button></div></div>`;
      find('[data-again]').onclick = ()=>{leave();open(route,id,extra);};
    };
    const warn = text => { if (active() && find('[data-status]')) find('[data-status]').textContent=text; };
    const board = {root,viewer,active,dispose,profile:()=>state.profile,chess,listen,get,back,link,errorPage};
    if (state.mode !== 'firebase') { root.textContent='Sign in to Tefsen to continue.'; return; }
    if (!id) games();
    else if (id==='chess' && (extra==='solo' || /^[a-f0-9]{64}$/.test(extra))) mountBoard(board,extra);
    else if (id==='challenge' && valid(extra) && extra!==uid) challenge(extra);
    else errorPage('This link is unavailable.');

    function contactPicker() {
      const panel = find('[data-contacts]');
      const contacts = panel.querySelector('[data-results]');
      const more = panel.querySelector('[data-more]');
      let cursor, busy=false, loaded=false;
      const people = new Set();
      async function add() {
        if (!active() || busy) return;
        busy=true;
        more.disabled=true;
        more.textContent='Loading…';
        try {
          const result = await chess({action:'opponents',...(cursor?{cursor}:{})});
          if (!active()) return;
          const candidates = result.opponents.filter(peer=>valid(peer) && peer!==uid && !people.has(peer) && !blocked()?.has(peer));
          const members = await Promise.all(candidates.map(get));
          if (!active()) return;
          members.forEach((person,i)=>{
            const peer=candidates[i];
            if (!person || blocked()?.has(peer)) return;
            people.add(peer);
            contacts.insertAdjacentHTML('beforeend',personLink(person,peer, 'Challenge'));
          });
          cursor=result.next;
          loaded=true;
          more.textContent='Show more';
          more.hidden=!cursor;
          if (!people.size && !cursor) contacts.innerHTML = '<p>Follow each other to connect here.</p>'+link('search','Find people');
        } catch { more.textContent='Retry'; }
        finally {busy=false;more.disabled=false;}
      }
      more.onclick=add;
      panel.ontoggle=()=>{if(panel.open && !loaded)add();};
    }
    function personLink(person,peer,note) {
      return `<button type="button" class="play-person" data-route="games/challenge/${esc(peer)}">
        ${avatar(person,'sm')}${label(name(person),esc(note))}${icon('arrow-right',17)}</button>`;
    }
    function picker(title) {
      return `<details class="play-picker" data-contacts><summary>${icon('plus',18)}${title}</summary>
        <div data-results></div><button class="social-secondary" data-more>Show more</button></details>`;
    }
    function challenge(peer) {
      root.innerHTML=`<header>${back('games','Games')}<h1>Chess challenge</h1></header>
        <div class="play-card"><h2 data-name>Loading player…</h2>
        <p>Invite a mutual follower to an untimed game. The invitation stays open for 48 hours.</p>
        <div class="member-controls"><button data-invite disabled>Send invitation</button>${link('games','Cancel')}</div>
        <p data-status role="status"></p></div>`;
      const button=find('[data-invite]');
      void get(peer).then(person=>{
        if (!active()) return;
        find('[data-name]').innerHTML=person ? name(person) : 'Player unavailable';
        button.disabled=!person || blocked()?.has(peer);
      });
      button.onclick=async()=>{
        if (!active() || button.disabled) return;
        button.disabled=true;
        try {
          const result=await chess({action:'invite',opponentUid:peer});
          if (active()) go('games/chess/'+result.matchId);
        } catch(e) {
          button.disabled=false;
          warn(e.code==='functions/failed-precondition'?'You both need to follow each other to play.':'Couldn’t send this invitation. Check the player and try again.');
        }
      };
    }
    function games() {
      root.innerHTML=`<header><h1>Games</h1></header>
        <div class="play-hero"><div><small>TEFSEN CHESS</small><h2>Play chess</h2><p>Practice solo or play a live match.</p></div>
        <span aria-hidden="true">♞</span></div>
        <div class="play-actions">${link('games/chess/solo','Play computer')}<button class="social-secondary" data-random>Find a player</button></div>
        <p role="status" data-status></p>${picker('Challenge a friend')}
        <h2>Your games</h2><div class="play-card" data-games>${load}</div>`;
      contactPicker();
      let ticket=null, timer, render=0;
      const random=find('[data-random]');
      const cancel=async()=>{
        if (!ticket) return;
        const current=ticket;
        ticket=null;
        clearTimeout(timer);
        random.disabled=true;
        try {
          const result=await chess({action:'cancelRandom',ticket:current});
          if (active() && result.matchId) go('games/chess/'+result.matchId);
          else warn('Search stopped.');
        } catch {warn('Couldn’t confirm cancellation. The search expires after 45 seconds.');}
        finally {random.textContent='Find a player';random.disabled=false;}
      };
      dispose(()=>{if(state.user===viewer)void cancel();else clearTimeout(timer);});
      async function search(current) {
        try {
          const result=await chess({action:'findRandom',ticket:current});
          if (!active() || ticket!==current) return;
          if (result.status==='matched') {
            ticket=null;
            go('games/chess/'+result.matchId);
          } else if (result.status==='waiting') {
            warn('Looking for another player…');
            timer=setTimeout(()=>search(current),3500);
          } else {
            ticket=null;
            random.textContent='Find a player';
            warn('No match found this time. Try again.');
          }
        } catch {
          if (!active() || ticket!==current) return;
          await cancel();
          warn('Couldn’t find a player. Try again shortly.');
        }
      }
      random.onclick=()=>{
        if (ticket) return void cancel();
        ticket=crypto.randomUUID();
        random.textContent='Stop search';
        void search(ticket);
      };
      listen('games',null,async rows=>{
        const batch=++render;
        const matches=rows.filter(m=>m.playerIds.includes(uid) && (m.status==='playing'||m.status==='finished'||
          (m.status==='pending' && m.expiresAt>Date.now())));
        const cards=await Promise.all(matches.map(async m=>{
          const peer=m.playerIds.find(p=>p!==uid);
          if (!peer || blocked()?.has(peer)) return '';
          const person=await get(peer);
          return `<button class="play-person" data-route="games/chess/${esc(m.id)}">${avatar(person,'sm')}
            ${label(name(person),esc(matchTitle(m,uid))+' · '+date(m.updatedAt))}${icon('arrow-right',18)}</button>`;
        }));
        if (active() && batch===render) find('[data-games]').innerHTML=cards.join('') || '<p>No matches yet. Invitations and recent games will appear here.</p>';
      },()=>{find('[data-games]').innerHTML='<p>Online games couldn’t load. You can still play the computer.</p>';});
    }
  }
  return {open,leave};
}
