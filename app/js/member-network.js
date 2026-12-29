import { auth, db, firebaseApp } from './firebase-client.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.12.0/firebase-functions.js';
import { collection, doc, where, orderBy, getDocsFromServer, onSnapshot, query, limit, startAfter } from 'https://www.gstatic.com/firebasejs/12.12.0/firebase-firestore.js';

function assertViewer(viewer) {
  if (!viewer?.uid || viewer !== auth.currentUser) throw new Error('Sign in again to continue.');
}

export async function memberCall(viewer, name, payload) {
  assertViewer(viewer);
  const call = httpsCallable(getFunctions(firebaseApp,'us-central1'), name, {timeout:25000});
  const result = await call(payload);
  assertViewer(viewer);
  return result.data;
}

export async function pendingRequests(viewer, cursor) {
  assertViewer(viewer);
  const ref = collection(db, 'users', viewer.uid, 'follow_requests');
  const snap = await getDocsFromServer(query(ref, ...(cursor ? [startAfter(cursor)] : []), limit(25)));
  assertViewer(viewer);
  const people = snap.docs.slice(0,24).map(row => {
    const {name,username} = row.data();
    return {uid:row.id, name, username};
  });
  return {people, next:snap.size > 24 ? snap.docs[23] : null};
}

export function watchRestrictions(viewer, update) {
  const groups = new Map();
  const stops = ['blocked_users','blocked_by'].map(group =>
    onSnapshot(collection(db,'users',viewer.uid,group), {includeMetadataChanges:true}, snap => {
      if (viewer !== auth.currentUser || snap.metadata.fromCache) return;
      groups.set(group, snap.docs.flatMap(doc => [doc.id,doc.data().localUserId]).filter(Boolean));
      if (groups.size === 2) update(new Set([...groups.values()].flat()));
    }, () => { if (viewer === auth.currentUser) update(null); }));
  return () => stops.forEach(stop => stop());
}

// Never paint a cached inbox or a private match before the server allows this session.
export function liveMembers(viewer, kind, id, onValue, onError, size = 30) {
  assertViewer(viewer);
  const inbox = collection(db,'users',viewer.uid,'direct_inbox');
  const games = collection(db,'chess_matches');
  const source = kind === 'inbox' ? query(inbox,orderBy('updatedAt','desc'),limit(60))
    : kind === 'thread' ? doc(inbox,id)
    : kind === 'game' ? doc(games,id)
    : query(games,where('playerIds','array-contains',viewer.uid), orderBy('updatedAt','desc'), limit(size));
  let active = true;
  const decode = item => ({...item.data(),id:item.id});
  const stop = onSnapshot(source,{includeMetadataChanges:true}, snap => {
    if (!active || auth.currentUser !== viewer || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
    onValue(snap.docs ? snap.docs.map(decode) : snap.exists() ? decode(snap) : null);
  }, error => { if (active && auth.currentUser === viewer) onError(error); });
  return () => { active=false; stop(); };
}
