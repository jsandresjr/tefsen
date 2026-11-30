import { auth, db, firebaseApp } from '../firebase-client.js';
import {
  onAuthStateChanged, signInWithEmailAndPassword, signInWithCustomToken, createUserWithEmailAndPassword,
  sendPasswordResetEmail, sendEmailVerification, reload, signOut, GoogleAuthProvider, signInWithPopup, updateProfile
} from 'https://www.gstatic.com/firebasejs/12.12.0/firebase-auth.js';
import { doc, getDoc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/12.12.0/firebase-firestore.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.12.0/firebase-functions.js';
import { DEMO_USERS } from './demo-data.js';
import { buildNewAccountDocument, buildExistingAccountProfilePatch } from './account-bootstrap-service.js';

const DEMO_KEY = 'tefsen_demo_user';
const demoListeners = new Set();

function emitDemo(user) {
  demoListeners.forEach(fn => fn(user));
}

function currentDemo() {
  try {
    return JSON.parse(localStorage.getItem(DEMO_KEY) || 'null');
  } catch {
    return null;
  }
}

export async function ensureUserDocument(user, { fullNameOverride = '' } = {}) {
  if (!user?.uid) return null;
  const userRef = doc(db, 'users', user.uid);
  const snap = await getDoc(userRef);

  if (!snap.exists()) {
    const timestamp = serverTimestamp();
    const payload = buildNewAccountDocument(user, {
      fullNameOverride,
      createdAt: timestamp,
      updatedAt: timestamp
    });
    await setDoc(userRef, payload);
    return payload;
  }

  const patch = buildExistingAccountProfilePatch(user, snap.data(), {
    fullNameOverride,
    updatedAt: serverTimestamp()
  });
  await setDoc(userRef, patch, { merge: true });
  return { ...snap.data(), ...patch };
}

export function observeAuth(mode, callback) {
  if (mode === 'firebase') {
    return onAuthStateChanged(auth, user => {
      if (!user) {
        callback(null);
        return;
      }
      void ensureUserDocument(user)
        .catch(error => console.error('Tefsen account bootstrap failed:', error))
        .finally(() => { if (auth.currentUser === user) callback(user); });
    });
  }
  demoListeners.add(callback);
  queueMicrotask(() => callback(currentDemo()));
  return () => demoListeners.delete(callback);
}

function parseLoginIdentifier(raw) {
  const value = raw.trim();
  if (!value.startsWith('@') && value.includes('@')) return { email: value };
  const username = value.replace(/^@/, '').toLowerCase();
  if (!/^[a-z0-9_]{2,24}$/.test(username)) throw new Error('Enter a valid email or username.');
  return { username };
}

function usernameAuthCall(name) {
  return httpsCallable(getFunctions(firebaseApp, 'us-central1'), name, { timeout: 20000 });
}

export async function signIn(mode, identifier, password) {
  if (mode === 'firebase') {
    const { email, username } = parseLoginIdentifier(identifier);
    if (email) return signInWithEmailAndPassword(auth, email, password);
    try {
      const { data } = await usernameAuthCall('signInWithUsername')({ username, password });
      if (typeof data?.customToken !== 'string' || !data.customToken) throw new Error('Sign-in could not be completed.');
      return await signInWithCustomToken(auth, data.customToken);
    } catch (error) {
      if (error.code === 'functions/unauthenticated' && error.details?.reason !== 'INVALID_LOGIN') {
        throw new Error('Username sign-in is unavailable. Use your email to sign in.', { cause: error });
      }
      throw error;
    }
  }
  if (!identifier || !password) throw new Error('Enter your email or username and password.');
  const base = { ...DEMO_USERS[0], email: identifier, displayName: DEMO_USERS[0].fullName };
  localStorage.setItem(DEMO_KEY, JSON.stringify(base));
  emitDemo(base);
  return { user: base };
}

export const NEW_PASSWORD_MIN_LENGTH = 15;

export async function register(mode, { fullName, email, password }) {
  if (!password.trim() || Array.from(password).length < NEW_PASSWORD_MIN_LENGTH) {
    throw new Error(`Use a password with at least ${NEW_PASSWORD_MIN_LENGTH} characters.`);
  }
  if (mode === 'firebase') {
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(credential.user, { displayName: fullName });
    await ensureUserDocument(credential.user, { fullNameOverride: fullName });
    return credential;
  }

  const user = {
    id: `demo-${Date.now()}`,
    uid: `demo-${Date.now()}`,
    fullName,
    displayName: fullName,
    email,
    username: '',
    role: 'student',
    verified: false
  };
  localStorage.setItem(DEMO_KEY, JSON.stringify(user));
  emitDemo(user);
  return { user };
}

export async function signInGoogle(mode) {
  if (mode === 'firebase') {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const credential = await signInWithPopup(auth, provider);
    await ensureUserDocument(credential.user);
    return credential;
  }

  const user = { ...DEMO_USERS[0], displayName: DEMO_USERS[0].fullName };
  localStorage.setItem(DEMO_KEY, JSON.stringify(user));
  emitDemo(user);
  return { user };
}

export async function resetPassword(mode, identifier) {
  if (mode === 'firebase') {
    const { email, username } = parseLoginIdentifier(identifier);
    return email ? sendPasswordResetEmail(auth, email) : usernameAuthCall('resetPasswordForUsername')({ username });
  }
  return true;
}

export async function logout(mode) {
  if (mode === 'firebase') return signOut(auth);
  localStorage.removeItem(DEMO_KEY);
  emitDemo(null);
}

/** Email verification applies to password accounts; OAuth providers follow Firebase's verified-email state. */
export async function sendConfirmationEmail(mode){
  if(mode!=='firebase')return false;
  const user=auth?.currentUser;
  if(!user)throw new Error('Sign in before requesting a verification email.');
  if(user.emailVerified)return true;
  await sendEmailVerification(user);
  return true;
}

export async function refreshConfirmationStatus(mode){
  if(mode!=='firebase')return true;
  if(!auth?.currentUser)throw new Error('Sign in to continue.');
  await reload(auth.currentUser);
  return auth.currentUser.emailVerified===true;
}
