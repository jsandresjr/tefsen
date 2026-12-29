import { escapeHTML as esc, icon, go } from './utils.js';
import { mountBoard, matchTitle } from './play-board.mjs?v=113';

const valid = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
const link = (route,label) => `<button type="button" class="social-secondary" data-route="${esc(route)}">${label}</button>`;
const back = (path,label) => `<button type="button" class="play-back" data-route="${path}" aria-label="${label}">${icon('arrow-left',20)}</button>`;
const date = at => new Date(at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const load = '<p class="play-note" role="status">Loading…</p>';
const name = person => esc(person?.fullName || 'Tefsen member');
const label = (title, note) => `<span class="play-name"><b>${title}</b><small>${note}</small></span>`;
const fail = error => error?.code === 'functions/permission-denied' ? 'Chat unavailable. You both need to follow each other and have active accounts.'
  : error?.code === 'functions/resource-exhausted' ? 'Please wait a minute before sending more messages.'
  : 'Couldn’t connect. Check your connection and try again.';

export function mergeHistory(existing, incoming) {
  return [...new Map([...existing,...incoming].map(row=>[row.seq,row])).values()].sort((a,b)=>a.seq-b.seq);
}

export function createPlaySpace({state, shell, avatar, profile, call, watch, blocked, host}) {
  let page, endInbox, inbox = null, unread = 0, failed = false;
  function badges() {
    const rows = (inbox || []).filter(row=>!blocked()?.has(row.id));
    unread = rows.reduce((sum,row)=>sum+(row.unread || 0),0);
    host.querySelectorAll('[data-message-badge]').forEach(el=>{
      el.hidden = !unread;
      el.textContent = unread > 99 ? '99+' : String(unread);
    });
  }
  function leave() {
    page?.dispose();
    page = null;
  }
  function connect(viewer) {
    leave();
    endInbox?.();
    inbox = null;
    failed = false;
    badges();
    if (!viewer || state.mode !== 'firebase') return;
    endInbox = watch(viewer,'inbox',null,rows=>{
      inbox = rows;
      failed = false;
      badges();
      page?.list?.();
    },()=>{ failed = true; inbox = []; badges(); page?.list?.(); });
  }
  function restrict() {
    badges();
    page?.list?.();
    if (page?.peer && blocked()?.has(page.peer)) {
      leave();
      shell('<section class="social-empty"><h2>Conversation unavailable</h2>'+link('chats','Back to chats')+'</section>',{right:false});
    }
  }
  function open(route,id,extra) {
    const viewer = state.user;
    const uid = viewer.uid;
    const key = location.hash;
    if (page?.key === key && page.viewer === viewer && page.root.isConnected) return;
    leave();
    const chat = route === 'chats';
    shell(`<section class="play-space" aria-label="${chat?'Chats':'Games'}">${load}</section>`,{right:false});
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
      root.innerHTML = `<div class="play-card"><p role="alert">${esc(message)}</p><div class="member-controls">${link(chat?'chats':'games',chat?'All chats':'Games')}<button data-again>Retry</button></div></div>`;
      find('[data-again]').onclick = ()=>{leave();open(route,id,extra);};
    };
    const warn = text => { if (active() && find('[data-status]')) find('[data-status]').textContent=text; };
    const board = {root,viewer,active,dispose,profile:()=>state.profile,chess,listen,get,back,link,errorPage};
    if (state.mode !== 'firebase') { root.textContent='Sign in to Tefsen to continue.'; return; }
    if (chat && id && valid(id) && id !== uid && !extra && !blocked()?.has(id)) {
      session.peer=id;
      thread(id);
    } else if (chat && !id) chats();
    else if (!chat && !id) games();
    else if (!chat && id==='chess' && (extra==='solo' || /^[a-f0-9]{64}$/.test(extra))) mountBoard(board,extra);
    else if (!chat && id==='challenge' && valid(extra) && extra!==uid) challenge(extra);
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
            contacts.insertAdjacentHTML('beforeend',personLink(person,peer, chat?'Message':'Challenge'));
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
    function personLink(person,peer,note,badge='') {
      return `<button type="button" class="play-person" data-route="${chat?'chats':'games/challenge'}/${esc(peer)}">
        ${avatar(person,'sm')}${label(name(person),esc(note))}${badge?`<strong>${esc(badge)}</strong>`:icon('arrow-right',17)}</button>`;
    }
    function picker(title) {
      return `<details class="play-picker" data-contacts><summary>${icon('plus',18)}${title}</summary>
        <div data-results></div><button class="social-secondary" data-more>Show more</button></details>`;
    }
    function chats() {
      root.innerHTML=`<header><h1>Chats</h1>${link('games',icon('trophy',17)+' Games')}</header>
        <p class="play-note">Private text conversations with mutual followers.</p>
        ${picker('New chat')}<div class="play-card" data-inbox>${load}</div>`;
      contactPicker();
      let revision=0;
      session.list=async()=>{
        const version=++revision;
        if (!active() || !inbox) return;
        if (failed) {
          find('[data-inbox]').innerHTML='<p>Couldn’t load chats.</p><button class="social-secondary" data-reconnect>Retry</button>';
          find('[data-reconnect]').onclick=()=>{connect(viewer);open(route);};
          return;
        }
        const rows=inbox.filter(r=>valid(r.id) && !blocked()?.has(r.id));
        const members=await Promise.all(rows.map(r=>get(r.id)));
        if (!active() || version!==revision) return;
        find('[data-inbox]').innerHTML=rows.map((r,i)=>personLink(members[i],r.id,date(r.updatedAt),r.unread)).join('') ||
          `<div class="play-empty">${icon('message',32)}<h2>No chats yet</h2><p>Choose New chat to start a conversation.</p></div>`;
      };
      void session.list();
    }

    function thread(peer) {
      root.innerHTML=`<header>${back('chats','All chats')}<button class="play-peer" data-route="profile/${esc(peer)}">Profile</button>
        ${link('games/challenge/'+peer,icon('trophy',16)+' Chess')}</header>
        <div class="play-card play-chat">
          <div class="play-scroll" tabindex="0" aria-label="Message history"><button class="social-secondary" data-older hidden>Earlier messages</button>
            <div role="log" aria-live="polite" data-log>${load}</div></div>
          <p role="status" data-status></p>
          <form data-send><textarea aria-label="Message" rows="1" placeholder="Write a message" maxlength="2000" required disabled></textarea>
            <button type="submit" aria-label="Send message" disabled>${icon('send',21)}</button></form>
        </div>
        <details class="play-info"><summary>Chat privacy and safety</summary><p>Messages are stored on Tefsen’s servers and are not end-to-end encrypted. Only mutual followers can open this chat. Removing a message removes its text for both people.</p>
        <p>For safety concerns, <a href="mailto:developer@tefsen.com?subject=Tefsen%20chat%20report&amp;body=Member%20ID%3A%20${encodeURIComponent(peer)}%0A">report this chat by email</a>. Include the date and a brief explanation. Never attach suspected child abuse material.</p>
        <button class="social-secondary" data-block>Block member</button></details>`;
      void get(peer).then(person=>{if(active())find('.play-peer').innerHTML=avatar(person,'sm')+name(person);});
      const form=find('[data-send]'), field=form.querySelector('textarea'), send=form.querySelector('button');
      const log=find('[data-log]'), scroll=find('.play-scroll'), older=find('[data-older]');
      const request = (action,params={})=>service('directChat',{actorUid:uid,peer,action,...params});
      let messages=[], next=null, version=0, sending=false, attempt=null, revision=-1, seen=0;
      function mark() {
        if (!active() || document.hidden || !seen || scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop>80) return;
        const through=seen;
        seen=0;
        void request('seen',{seen:through}).catch(()=>{seen=Math.max(seen,through);});
      }
      scroll.onscroll=mark;
      document.addEventListener('visibilitychange',mark);
      dispose(()=>document.removeEventListener('visibilitychange',mark));
      function paint(earlier) {
        const fromBottom=scroll.scrollHeight-scroll.scrollTop;
        const stick=!earlier && (fromBottom-scroll.clientHeight<80 || messages.at(-1)?.sender===uid);
        older.hidden=!next;
        log.innerHTML=messages.map(row=>{
          const own=row.sender===uid;
          return `<div class="play-line ${own?'mine':''}"><div><p dir="auto">${row.removed?'<i>Message removed</i>':esc(row.text)}</p>
            <small>${date(row.at)} ${own&&!row.removed?`<button type="button" data-remove-message="${esc(row.id)}">Remove</button>`:''}</small></div></div>`;
        }).join('') || '<p class="play-note">Start your conversation here.</p>';
        scroll.scrollTop=stick?scroll.scrollHeight:scroll.scrollHeight-fromBottom;
        mark();
      }
      async function history(earlier=false,unread=false) {
        const run=++version;
        older.disabled=true;
        try {
          const response=await request('history',earlier?{before:next}:{});
          if (!active() || run!==version) return;
          messages=mergeHistory(earlier?messages:[],response.messages);
          next=response.next;
          if (!earlier && unread) seen=response.seq;
          field.disabled=false;
          send.disabled=sending;
          warn('');
          paint(earlier);
        } catch(error) {
          if (!active() || run!==version) return;
          if (error.code==='functions/permission-denied') {messages=[];errorPage(fail(error));return;}
          warn(fail(error));
          const retry=document.createElement('button');
          retry.textContent='Retry';retry.className='social-secondary';
          retry.onclick=()=>history(earlier,unread);
          find('[data-status]').append(retry);
        } finally {if (run===version)older.disabled=false;}
      }
      older.onclick=()=>history(true);
      listen('thread',peer,meta=>{
        const rev=meta?.revision || 0;
        if (rev===revision) return;
        revision=rev;
        void history(false,Boolean(meta?.unread));
      },()=>errorPage('Unable to load this conversation.'));
      field.onkeydown=e=>{
        if (e.key==='Enter' && !e.shiftKey && !e.isComposing) {e.preventDefault();form.requestSubmit();}
      };
      form.onsubmit=async e=>{
        e.preventDefault();
        const text=field.value.trim();
        if (!active() || !text || sending || field.disabled) return;
        if (attempt?.text!==text) attempt={text,id:crypto.randomUUID()};
        sending=true;
        send.disabled=true;
        warn('Sending…');
        try {
          await request('send',attempt);
          if (!active()) return;
          attempt=null;
          if (field.value.trim()===text) field.value='';
          warn('');
          field.focus();
        } catch(error) {warn(fail(error));}
        finally {sending=false;send.disabled=false;}
      };
      log.onclick=async e=>{
        const button=e.target.closest('[data-remove-message]');
        if (!button || !confirm('Remove this message for both people?')) return;
        button.disabled=true;
        try {await request('remove',{id:button.dataset.removeMessage});}
        catch(error) {warn(fail(error));button.disabled=false;}
      };
      find('[data-block]').onclick=async()=>{
        if (!confirm('Block this member? This also ends your follow connections.')) return;
        try {
          await service('setUserBlocked',{actorUid:uid,targetUserId:peer,blocked:true});
          if (active()) go('chats');
        } catch {warn('Couldn’t block this account. Try again.');}
      };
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
      root.innerHTML=`<header><h1>Games</h1>${link('chats',icon('message',17)+' Chats')}</header>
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
  return {connect,open,leave,restrict,badges};
}
