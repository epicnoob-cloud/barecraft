/* Node smoke tests for barecraft core logic. Run: node tests/smoke.js */
"use strict";

const core = require("../js/game.js");
const { World, terrainHeight, buildChunkMeshData, raycast, movePlayer,
        blockOverlapsPlayer, GRASS, DIRT, STONE, BEDROCK, AIR, HEIGHT, CHUNK } = core;

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log("  ok  " + name); }
  else { failed++; console.log("FAIL  " + name); }
}

// --- terrain
const seed = 12345;
let inRange = true, deterministic = true;
for (let i = 0; i < 500; i++) {
  const x = (i * 37) % 400 - 200, z = (i * 91) % 400 - 200;
  const h = terrainHeight(seed, x, z);
  if (h < 2 || h > HEIGHT - 8) inRange = false;
  if (h !== terrainHeight(seed, x, z)) deterministic = false;
}
check("terrain height in range", inRange);
check("terrain is deterministic", deterministic);
check("different seeds differ", terrainHeight(1, 3, 7) !== terrainHeight(2, 3, 7) ||
      terrainHeight(1, 50, 50) !== terrainHeight(2, 50, 50));

// --- world layering
const w = new World(seed);
let layering = true;
for (const [x, z] of [[0, 0], [8, 8], [15, 15], [16, 0], [-1, -1], [31, 47]]) {
  const top = w.surfaceY(x, z);
  if (w.getBlock(x, 0, z) !== BEDROCK) layering = false;
  if (w.getBlock(x, top, z) !== GRASS) layering = false;
  if (top >= 4 && w.getBlock(x, top - 1, z) !== DIRT) layering = false;
  if (top >= 6 && w.getBlock(x, top - 5, z) !== STONE) layering = false;
  if (w.getBlock(x, top + 1, z) !== AIR) layering = false;
}
check("bedrock/stone/dirt/grass layering", layering);
check("out-of-height reads are air", w.getBlock(0, -1, 0) === AIR && w.getBlock(0, HEIGHT, 0) === AIR);

// --- edits
const sy = w.surfaceY(8, 8);
w.setBlock(8, sy, 8, AIR);
check("break roundtrip", w.getBlock(8, sy, 8) === AIR);
check("edit marks chunk dirty", w.dirty.has("0,0"));
w.setBlock(8, sy, 8, STONE);
check("place roundtrip", w.getBlock(8, sy, 8) === STONE);
w.setBlock(0, sy, 0, DIRT); // chunk boundary -> neighbor dirty too
check("boundary edit dirties neighbor chunks", w.dirty.has("-1,0") && w.dirty.has("0,-1"));

// --- meshing
const md = buildChunkMeshData(w, 0, 0);
check("mesh has faces", md.indices.length > 0);
check("mesh vertex data consistent",
  md.positions.length === md.normals.length &&
  md.positions.length === md.colors.length &&
  md.positions.length / 3 * 2 === md.uvs.length);
check("indices in range", md.indices.every(i => i < md.positions.length / 3));
check("uvs inside atlas", md.uvs.every(v => v >= 0 && v <= 1));
let buriedFaces = 0;
// a fully buried stone block must contribute no faces: count faces before/after
const before = md.positions.length;
const bx = 5, bz = 5, by = 2; // deep underground, all neighbors solid
if (w.getBlock(bx, by, bz) !== AIR) {
  w.setBlock(bx, by, bz, AIR);
  const after = buildChunkMeshData(w, 0, 0).positions.length;
  // removing a buried block exposes its 6 neighbors' faces -> more geometry, never less
  buriedFaces = after >= before ? 0 : 1;
  w.setBlock(bx, by, bz, STONE);
}
check("buried block edit behaves sanely", buriedFaces === 0);

// --- raycast
const w2 = new World(seed);
const top2 = w2.surfaceY(8, 8);
const hitDown = raycast(w2, { x: 8.5, y: top2 + 3, z: 8.5 }, { x: 0, y: -1, z: 0 }, 10);
check("raycast down hits surface", !!hitDown && hitDown.y === top2 && hitDown.x === 8 && hitDown.z === 8);
check("raycast normal points up", !!hitDown && hitDown.ny === 1 && hitDown.nx === 0 && hitDown.nz === 0);
const hitUp = raycast(w2, { x: 8.5, y: top2 + 3, z: 8.5 }, { x: 0, y: 1, z: 0 }, 60);
check("raycast at sky misses", hitUp === null);
const far = raycast(w2, { x: 8.5, y: top2 + 30, z: 8.5 }, { x: 0, y: -1, z: 0 }, 5);
check("raycast respects max distance", far === null);

// --- physics
const p = { x: 8.5, y: top2 + 12, z: 8.5, vx: 0, vy: 0, vz: 0, onGround: false };
for (let i = 0; i < 600; i++) movePlayer(w2, p, 1 / 60);
check("player lands on surface", Math.abs(p.y - (top2 + 1)) < 0.01 && p.onGround);
check("player not inside blocks", !core.boxCollides(w2, p.x, p.y, p.z));
check("block at feet overlaps player", blockOverlapsPlayer(p, 8, Math.floor(p.y), 8));
check("block above head does not overlap", !blockOverlapsPlayer(p, 8, Math.floor(p.y) + 3, 8));

// walking into a wall stops horizontal motion
const w3 = new World(seed);
const t3 = w3.surfaceY(8, 8);
w3.setBlock(10, t3 + 1, 8, STONE);
w3.setBlock(10, t3 + 2, 8, STONE);
const q = { x: 8.5, y: t3 + 1.001, z: 8.5, vx: 4.5, vy: 0, vz: 0, onGround: true };
for (let i = 0; i < 120; i++) movePlayer(w3, q, 1 / 60);
check("wall blocks movement", q.x < 10 - core.PLAYER_W + 0.001);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
