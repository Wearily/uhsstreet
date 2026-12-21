// Shift can change event.key to punctuation, e.g. Shift+2 produces @.
export function gameKey({ code, key }) {
  return /^(Digit|Numpad)[1-4]$/.test(code)
    ? code.slice(-1)
    : key.toLowerCase();
}
export const roles = ["QB", "WR", "WR", "RB", "OL"];
