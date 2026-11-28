const DISPLAY_FIELDS = [
  'fullName', 'displayName', 'name', 'username', 'handle', 'bio', 'about',
  'profileImageUrl', 'profilePhotoUrl', 'profilePictureUrl', 'photoURL', 'photoUrl',
  'avatarUrl', 'imageUrl', 'profilePhotoRemoved', 'role', 'verified', 'isVerified', 'hasVerifiedBadge'
];

// Android stores these display fields on the account document. Request just those fields.
export async function readAndroidProfile(projectId, userId, idToken, appCheckToken = '') {
  const url = new URL(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/users/${encodeURIComponent(userId)}`);
  for (const field of DISPLAY_FIELDS) url.searchParams.append('mask.fieldPaths', field);
  const headers = { Authorization: `Bearer ${idToken}` };
  if (appCheckToken) headers['X-Firebase-AppCheck'] = appCheckToken;
  const response = await fetch(url, { headers, cache: 'no-store', redirect: 'error' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Profile lookup failed (${response.status}).`);
  const { fields = {} } = await response.json();
  const profile = {};
  for (const field of DISPLAY_FIELDS) {
    const value = fields[field]?.stringValue ?? fields[field]?.booleanValue;
    if (value !== undefined) profile[field] = value;
  }
  return profile;
}
