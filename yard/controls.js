const shifted = { "!": "1", "@": "2", '"': "2", "#": "3", "£": "3", $: "4" };
export function gameKey({ code, key, keyCode }) {
  if (/^(Digit|Numpad)[1-4]$/.test(code)) return code.slice(-1);
  if (keyCode >= 49 && keyCode <= 52) return String(keyCode - 48);
  return shifted[key] ?? key.toLowerCase();
}
export function wantsLob(e, held, armed) {
  return !!(
    armed ||
    held ||
    e.shiftKey ||
    e.getModifierState?.("Shift") ||
    shifted[e.key]
  );
}
export const roles = ["QB", "WR", "WR", "RB", "OL"];
