// ============================================================
//  ROSTER: edit this file to put you and your friends in the game.
// ============================================================
//
// Each team has 5 players. Everyone plays both ways (street rules):
//
//   slot 1  -> QB on offense,  Safety on defense
//   slot 2  -> WR (top)        Cornerback (top)
//   slot 3  -> WR (bottom)     Cornerback (bottom)
//   slot 4  -> Running back    Linebacker
//   slot 5  -> Center/blocker  Rusher
//
// Ratings go from 40 to 99:
//   speed  : how fast they run
//   hands  : catching and picking off passes
//   arm    : throw speed and accuracy (matters most for slot 1)
//   tackle : how often their tackles stick
//   power  : breaking tackles and blocking
//
// photo (optional): a square picture of the person's face, e.g. "photos/laya.png".
// Put the image in the photos/ folder. Without one, the game draws a face
// using skin and hair.

window.ROSTER = {
  teams: [
    {
      name: "Home Crew",
      short: "HOME",
      color: "#e4572e",   // jersey
      trim: "#fff4e0",    // numbers and trim
      pants: "#2b2d42",
      players: [
        { name: "You",      number: 7,  speed: 82, hands: 75, arm: 88, tackle: 60, power: 65, skin: "#c68642", hair: "#2b1a10", photo: null },
        { name: "Friend 1", number: 1,  speed: 92, hands: 88, arm: 50, tackle: 55, power: 55, skin: "#8d5524", hair: "#120c08", photo: null },
        { name: "Friend 2", number: 11, speed: 88, hands: 84, arm: 45, tackle: 62, power: 58, skin: "#f1c27d", hair: "#a0522d", photo: null },
        { name: "Friend 3", number: 22, speed: 86, hands: 70, arm: 40, tackle: 75, power: 80, skin: "#e0ac69", hair: "#3b2416", photo: null },
        { name: "Friend 4", number: 55, speed: 70, hands: 55, arm: 40, tackle: 85, power: 92, skin: "#ffdbac", hair: "#d9a441", photo: null },
      ],
    },
    {
      name: "Block Kings",
      short: "KINGS",
      color: "#2a9df4",
      trim: "#0b1d33",
      pants: "#f2f2f2",
      players: [
        { name: "Ace",    number: 12, speed: 80, hands: 70, arm: 85, tackle: 58, power: 62, skin: "#ffdbac", hair: "#4a2c17", photo: null },
        { name: "Jet",    number: 3,  speed: 90, hands: 85, arm: 45, tackle: 58, power: 52, skin: "#8d5524", hair: "#0d0d0d", photo: null },
        { name: "Hops",   number: 81, speed: 86, hands: 86, arm: 42, tackle: 60, power: 60, skin: "#c68642", hair: "#1a1a1a", photo: null },
        { name: "Tank",   number: 34, speed: 82, hands: 65, arm: 40, tackle: 78, power: 86, skin: "#e0ac69", hair: "#2d1b0e", photo: null },
        { name: "Wall",   number: 72, speed: 68, hands: 50, arm: 40, tackle: 86, power: 90, skin: "#f1c27d", hair: "#7a4a24", photo: null },
      ],
    },
  ],
};
