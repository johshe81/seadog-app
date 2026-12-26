// All pass 4.5:1 against the white initial.
const COLORS = ['#b3261e', '#c2185b', '#8e24aa', '#3949ab', '#0277bd', '#00796b', '#2e7d32', '#6d4c41'];

/** Picked from the user id, so a person keeps the same color everywhere. */
export function avatarColor(id: string) {
  let hash = 0;
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) | 0;
  return COLORS[Math.abs(hash) % COLORS.length];
}
