// ============================================================
//  ROSTER: edit this file to put you and your friends in the game.
// ============================================================
//
// The first two teams are the default matchup; pick any on the title screen.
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
    {
      name: "Night Shift", short: "SHIFT", color: "#7a3cff", trim: "#eaff3d", pants: "#15131f",
      players: [
        { name: "Volt",   number: 9,  speed: 84, hands: 72, arm: 90, tackle: 55, power: 60, skin: "#8d5524", hair: "#101010", photo: null },
        { name: "Dash",   number: 2,  speed: 95, hands: 82, arm: 45, tackle: 50, power: 50, skin: "#f1c27d", hair: "#e8e0c8", photo: null },
        { name: "Glide",  number: 18, speed: 89, hands: 90, arm: 42, tackle: 58, power: 56, skin: "#5c3a1e", hair: "#0d0d0d", photo: null },
        { name: "Bruno",  number: 40, speed: 80, hands: 62, arm: 40, tackle: 80, power: 88, skin: "#e0ac69", hair: "#3a2414", photo: null },
        { name: "Moose",  number: 77, speed: 66, hands: 50, arm: 40, tackle: 90, power: 95, skin: "#ffdbac", hair: "#b5651d", photo: null },
      ],
    },
    {
      name: "Dockside", short: "DOCKS", color: "#1f8a70", trim: "#fdf6e3", pants: "#3b3b3b",
      players: [
        { name: "Cap",    number: 5,  speed: 78, hands: 74, arm: 82, tackle: 66, power: 72, skin: "#c68642", hair: "#2b1a10", photo: null },
        { name: "Reel",   number: 14, speed: 87, hands: 88, arm: 45, tackle: 60, power: 60, skin: "#ffdbac", hair: "#c0392b", photo: null },
        { name: "Tide",   number: 88, speed: 85, hands: 85, arm: 44, tackle: 66, power: 68, skin: "#8d5524", hair: "#141414", photo: null },
        { name: "Anchor", number: 44, speed: 78, hands: 66, arm: 40, tackle: 84, power: 92, skin: "#5c3a1e", hair: "#0a0a0a", photo: null },
        { name: "Crane",  number: 66, speed: 70, hands: 52, arm: 40, tackle: 88, power: 94, skin: "#f1c27d", hair: "#5a3a1a", photo: null },
      ],
    },
    {
      name: "Heatwave", short: "HEAT", color: "#ff2e63", trim: "#ffe66d", pants: "#f7f7f7",
      players: [
        { name: "Blaze",  number: 10, speed: 86, hands: 76, arm: 86, tackle: 52, power: 58, skin: "#e0ac69", hair: "#1c1c1c", photo: null },
        { name: "Flash",  number: 4,  speed: 96, hands: 80, arm: 42, tackle: 48, power: 48, skin: "#8d5524", hair: "#f5d76e", photo: null },
        { name: "Ember",  number: 21, speed: 91, hands: 86, arm: 46, tackle: 55, power: 54, skin: "#c68642", hair: "#7b241c", photo: null },
        { name: "Scorch", number: 33, speed: 88, hands: 68, arm: 40, tackle: 70, power: 76, skin: "#ffdbac", hair: "#2d1b0e", photo: null },
        { name: "Kiln",   number: 58, speed: 72, hands: 52, arm: 40, tackle: 80, power: 86, skin: "#5c3a1e", hair: "#111111", photo: null },
      ],
    },
    {
      name: "Iron Yard", short: "IRON", color: "#aeb6bf", trim: "#c0392b", pants: "#1b2631",
      players: [
        { name: "Rivet",  number: 16, speed: 76, hands: 70, arm: 84, tackle: 70, power: 78, skin: "#f1c27d", hair: "#4a2c17", photo: null },
        { name: "Bolt",   number: 80, speed: 86, hands: 84, arm: 44, tackle: 68, power: 70, skin: "#5c3a1e", hair: "#0d0d0d", photo: null },
        { name: "Girder", number: 85, speed: 82, hands: 82, arm: 44, tackle: 72, power: 78, skin: "#ffdbac", hair: "#d4ac0d", photo: null },
        { name: "Anvil",  number: 45, speed: 78, hands: 62, arm: 40, tackle: 90, power: 96, skin: "#8d5524", hair: "#1a1a1a", photo: null },
        { name: "Forge",  number: 99, speed: 68, hands: 50, arm: 40, tackle: 94, power: 99, skin: "#c68642", hair: "#2b1a10", photo: null },
      ],
    },
  ],
};
