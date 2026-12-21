export const BASE_STARS = 5;
export function stars(value) {
  const full = Math.min(BASE_STARS, Math.floor(value));
  const bonus = value > BASE_STARS;
  const label = full + " of 5 stars" + (bonus ? " plus one bonus star" : "");
  return `<span class="stars" role="img" aria-label="${label}" title="${label}">${"★".repeat(full)}<span>${"☆".repeat(BASE_STARS - full)}</span><em>${bonus ? "★" : ""}</em></span>`;
}
export function overall(value) {
  return `<span class="rating">${value.toFixed(1)}<span class="${value > BASE_STARS ? "bonus" : ""}">★</span></span>`;
}
