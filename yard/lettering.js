// Original paths for the two stacked words. Multiple ink passes give the
// outline a solid silhouette even where neighboring letters overlap.
export function wordmark() {
  const letters = `<g id="letters" fill-rule="evenodd">
 <path d="M50 126L128 106 120 148 88 161 91 174 122 182 111 246 23 270 31 223 82 214 84 206 38 194Z"/>
 <path d="M119 130L211 119 201 155 177 159 161 256 122 263 141 164 114 168Z"/>
 <path d="M201 127L278 118 294 132 279 184 256 193 290 254 245 247 226 204 219 243 181 251ZM236 151L230 173 249 168 256 149Z"/>
 <path d="M296 129L371 120 362 153 325 156 321 171 354 165 347 193 315 196 311 211 355 205 348 239 267 247Z"/>
 <path d="M372 122L450 113 437 149 401 151 398 165 431 162 422 190 391 193 388 210 425 204 417 238 348 241Z"/>
 <path d="M441 121L557 100 533 145 503 147 472 260 430 248 461 152 431 157Z"/>
 </g>`;
  const block = `<path id="block" d="M133 32H196V53H187V99H212V53H203V32H263V53H254V114L234 131H164L144 114V53H133Z M269 32H329V53H321V67H349V53H341V32H401V53H391V107H402V130H341V107H349V91H321V107H329V130H269V107H278V53H269Z M425 32H496L515 50V65H475V56H448V68L498 74L515 88V114L497 131H426L407 115V98H447V108H475V95L424 89L407 75V49Z"/>`;
  const pass = (name, fill, stroke, w, dy = 0) =>
    `<use href="#${name}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" transform="translate(0 ${dy})" stroke-linejoin="round"/>`;
  return `<svg viewBox="0 0 600 330" role="img" aria-label="UHS Street">
 <defs>${letters}${block}
 <linearGradient id="paint" x2="0" y2="1"><stop stop-color="#ffed83"/><stop offset=".48" stop-color="#ffb51f"/><stop offset="1" stop-color="#ef5714"/></linearGradient>
 <pattern id="scuffs" patternUnits="userSpaceOnUse" width="41" height="37" patternTransform="rotate(-22)"><path d="M4 9h12M5 11h4M21 27h9M22 29h2M25 8h2M36 15h3M17 4h1" stroke="#161516" opacity=".28" stroke-width="1.6"/></pattern>
 </defs>
 <g transform="translate(8 10) rotate(-5 290 165)">
 <path fill="#100f10" d="M15 124L122 109 56 72 145 81 89 44 501 32 588 70 487 96 574 106 515 184 561 182 485 228 497 286 371 262 122 287 5 297 36 243 10 239 49 180Z"/>
 <g transform="translate(-3 1) skewX(-7)">
 ${pass("block", "#131213", "#121011", 21, 4)}${pass("block", "#f5f1df", "#f5f1df", 5)}${pass("block", "#faf2d9", "#191618", 5)}${pass("block", "url(#scuffs)", "none", 0)}</g>
 ${pass("letters", "#171314", "#171314", 21, 10)}
 ${pass("letters", "#121012", "#fff8db", 14)}
 ${pass("letters", "url(#paint)", "#161415", 8)}
 ${pass("letters", "url(#scuffs)", "none", 0)}
 <path fill="#fc8b17" d="M72 281Q240 235 530 267L496 272 539 284Q310 252 135 298L180 279Z"/>
 <path fill="#fff6d4" d="M86 49l9 20 24-5-16 17 13 18-24-9-15 11 6-18-21-9 22-2Z M530 40l5 17 17 5-17 5-5 19-5-19-19-5 19-5Z"/>
 </g></svg>`;
}

export function diagram(i, defense) {
  const routes = defense
    ? [
        "M10 32L10 12M41 32V10M72 32V12",
        "M10 32L30 9M41 32V6M72 32L53 9",
        "M10 32Q3 6 25 11M41 32V6M72 32Q79 6 57 11",
      ]
    : [
        "M10 32V21L32 6M41 32L55 22M72 32V21L50 6",
        "M10 32V5M41 32L60 21M72 32V5",
        "M10 32V22L65 8M41 32L64 29M72 32V22L17 8",
        "M10 32V23L65 6M41 32L68 26M72 32V20L78 14",
        "M10 32V25L60 6M41 32L55 26M72 32V25L17 16",
        "M10 32V20L50 5M41 32L14 25M72 32V20L78 6",
        "M10 32V28L69 23M41 32V6M72 32V26L14 18",
        "M10 32V7L4 20M41 32L28 6M72 32V7L78 20",
        "M10 32V21L54 6M41 32L7 26V6M72 32V21L36 14",
      ];
  return `<svg viewBox="0 0 82 38" fill="none" stroke="currentColor" stroke-width="2"><defs><marker id="a${i}" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L6 3 0 6Z" stroke="none" fill="currentColor"/></marker></defs>${routes[
    i
  ]
    .split("M")
    .slice(1)
    .map((d) => `<path d="M${d}" marker-end="url(#a${i})"/>`)
    .join(
      "",
    )}<circle cx="10" cy="32" r="3"/><circle cx="41" cy="32" r="3"/><circle cx="72" cy="32" r="3"/></svg>`;
}
