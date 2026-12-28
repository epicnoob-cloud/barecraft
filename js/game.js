/* barecraft — the simplest voxel game.
 * 4 blocks (grass, dirt, stone, bedrock), 1 menu button, nothing else.
 * Requires three.js r128 (vendored in js/three.min.js).
 *
 * Pure world/logic functions are exported for Node smoke tests; the
 * browser game only boots when `window` exists.
 */
(function (global) {
  "use strict";

  // ---------------------------------------------------------------- blocks

  var AIR = 0, GRASS = 1, DIRT = 2, STONE = 3, BEDROCK = 4;

  // Atlas tile order; must match TILE_FILES (the textures/blocks folder).
  var TILE_FILES = ["grass_top", "grass_side", "dirt", "stone", "bedrock"];
  var TILE_INDEX = {};
  TILE_FILES.forEach(function (n, i) { TILE_INDEX[n] = i; });

  var BLOCKS = {};
  BLOCKS[GRASS] = { name: "Grass", top: "grass_top", side: "grass_side", bottom: "dirt" };
  BLOCKS[DIRT] = { name: "Dirt", top: "dirt", side: "dirt", bottom: "dirt" };
  BLOCKS[STONE] = { name: "Stone", top: "stone", side: "stone", bottom: "stone" };
  BLOCKS[BEDROCK] = { name: "Bedrock", top: "bedrock", side: "bedrock", bottom: "bedrock" };

  // ---------------------------------------------------------------- world

  var CHUNK = 16, HEIGHT = 64, SEA = 24;

  function hash2(seed, x, z) {
    var h = seed ^ (x * 374761393) ^ (z * 668265263);
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function smooth(t) { return t * t * (3 - 2 * t); }

  function valueNoise(seed, x, z) {
    var xi = Math.floor(x), zi = Math.floor(z);
    var xf = x - xi, zf = z - zi;
    var a = hash2(seed, xi, zi), b = hash2(seed, xi + 1, zi);
    var c = hash2(seed, xi, zi + 1), d = hash2(seed, xi + 1, zi + 1);
    var u = smooth(xf), v = smooth(zf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  function terrainHeight(seed, x, z) {
    var n = 0.6 * valueNoise(seed, x / 40, z / 40) +
            0.3 * valueNoise(seed ^ 0x9e37, x / 16, z / 16) +
            0.1 * valueNoise(seed ^ 0x51f2, x / 7, z / 7);
    return Math.max(2, Math.min(HEIGHT - 8, Math.floor(SEA - 8 + n * 20)));
  }

  function chunkKey(cx, cz) { return cx + "," + cz; }
  function blockIndex(x, y, z) { return x + z * CHUNK + y * CHUNK * CHUNK; }

  function World(seed) {
    this.seed = seed >>> 0;
    this.chunks = new Map(); // key -> Uint8Array
    this.dirty = new Set();  // keys needing a mesh rebuild
  }

  World.prototype.generateChunk = function (cx, cz) {
    var data = new Uint8Array(CHUNK * CHUNK * HEIGHT);
    for (var x = 0; x < CHUNK; x++) {
      for (var z = 0; z < CHUNK; z++) {
        var h = terrainHeight(this.seed, cx * CHUNK + x, cz * CHUNK + z);
        for (var y = 0; y <= h; y++) {
          var b;
          if (y === 0) b = BEDROCK;
          else if (y < h - 3) b = STONE;
          else if (y < h) b = DIRT;
          else b = GRASS;
          data[blockIndex(x, y, z)] = b;
        }
      }
    }
    return data;
  };

  World.prototype.chunkData = function (cx, cz) {
    var key = chunkKey(cx, cz);
    var data = this.chunks.get(key);
    if (!data) {
      data = this.generateChunk(cx, cz);
      this.chunks.set(key, data);
    }
    return data;
  };

  World.prototype.getBlock = function (x, y, z) {
    if (y < 0 || y >= HEIGHT) return AIR;
    var cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    var lx = x - cx * CHUNK, lz = z - cz * CHUNK;
    return this.chunkData(cx, cz)[blockIndex(lx, y, lz)];
  };

  World.prototype.setBlock = function (x, y, z, b) {
    if (y < 0 || y >= HEIGHT) return false;
    var cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    var lx = x - cx * CHUNK, lz = z - cz * CHUNK;
    this.chunkData(cx, cz)[blockIndex(lx, y, lz)] = b;
    this.dirty.add(chunkKey(cx, cz));
    if (lx === 0) this.dirty.add(chunkKey(cx - 1, cz));
    if (lx === CHUNK - 1) this.dirty.add(chunkKey(cx + 1, cz));
    if (lz === 0) this.dirty.add(chunkKey(cx, cz - 1));
    if (lz === CHUNK - 1) this.dirty.add(chunkKey(cx, cz + 1));
    return true;
  };

  World.prototype.surfaceY = function (x, z) {
    for (var y = HEIGHT - 1; y >= 0; y--) {
      if (this.getBlock(x, y, z) !== AIR) return y;
    }
    return 0;
  };

  // ---------------------------------------------------------------- meshing

  // Face table: corners are [x, y, z, u, v]; two triangles (0,1,2)(2,1,3).
  var FACES = [
    { dir: [-1, 0, 0], shade: 0.8, tile: "side", corners: [
      [0, 1, 0, 0, 1], [0, 0, 0, 0, 0], [0, 1, 1, 1, 1], [0, 0, 1, 1, 0]] },
    { dir: [1, 0, 0], shade: 0.8, tile: "side", corners: [
      [1, 1, 1, 0, 1], [1, 0, 1, 0, 0], [1, 1, 0, 1, 1], [1, 0, 0, 1, 0]] },
    { dir: [0, -1, 0], shade: 0.55, tile: "bottom", corners: [
      [1, 0, 1, 1, 0], [0, 0, 1, 0, 0], [1, 0, 0, 1, 1], [0, 0, 0, 0, 1]] },
    { dir: [0, 1, 0], shade: 1.0, tile: "top", corners: [
      [0, 1, 1, 1, 1], [1, 1, 1, 0, 1], [0, 1, 0, 1, 0], [1, 1, 0, 0, 0]] },
    { dir: [0, 0, -1], shade: 0.65, tile: "side", corners: [
      [1, 0, 0, 0, 0], [0, 0, 0, 1, 0], [1, 1, 0, 0, 1], [0, 1, 0, 1, 1]] },
    { dir: [0, 0, 1], shade: 0.65, tile: "side", corners: [
      [0, 0, 1, 0, 0], [1, 0, 1, 1, 0], [0, 1, 1, 0, 1], [1, 1, 1, 1, 1]] }
  ];

  var NTILES = TILE_FILES.length;
  var PAD = 0.5 / 16; // half-texel inset keeps edges crisp

  function buildChunkMeshData(world, cx, cz) {
    var pos = [], norm = [], uv = [], col = [], idx = [];
    var data = world.chunkData(cx, cz);
    var ox = cx * CHUNK, oz = cz * CHUNK;
    for (var y = 0; y < HEIGHT; y++) {
      for (var z = 0; z < CHUNK; z++) {
        for (var x = 0; x < CHUNK; x++) {
          var b = data[blockIndex(x, y, z)];
          if (b === AIR) continue;
          var def = BLOCKS[b];
          for (var f = 0; f < 6; f++) {
            var face = FACES[f];
            var nb = world.getBlock(ox + x + face.dir[0], y + face.dir[1], oz + z + face.dir[2]);
            if (nb !== AIR) continue;
            var tile = TILE_INDEX[def[face.tile]];
            var base = pos.length / 3;
            for (var c = 0; c < 4; c++) {
              var corner = face.corners[c];
              pos.push(x + corner[0], y + corner[1], z + corner[2]);
              norm.push(face.dir[0], face.dir[1], face.dir[2]);
              uv.push((tile + PAD + corner[3] * (1 - 2 * PAD)) / NTILES,
                      PAD + corner[4] * (1 - 2 * PAD));
              col.push(face.shade, face.shade, face.shade);
            }
            idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
          }
        }
      }
    }
    return { positions: pos, normals: norm, uvs: uv, colors: col, indices: idx };
  }

  // ---------------------------------------------------------------- raycast

  // Voxel DDA (Amanatides & Woo). Returns {x,y,z,nx,ny,nz} or null.
  function raycast(world, origin, dir, maxDist) {
    var x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
    var stepX = dir.x > 0 ? 1 : -1, stepY = dir.y > 0 ? 1 : -1, stepZ = dir.z > 0 ? 1 : -1;
    var tDeltaX = dir.x !== 0 ? Math.abs(1 / dir.x) : Infinity;
    var tDeltaY = dir.y !== 0 ? Math.abs(1 / dir.y) : Infinity;
    var tDeltaZ = dir.z !== 0 ? Math.abs(1 / dir.z) : Infinity;
    var tMaxX = dir.x !== 0 ? (stepX > 0 ? (x + 1 - origin.x) : (origin.x - x)) * tDeltaX : Infinity;
    var tMaxY = dir.y !== 0 ? (stepY > 0 ? (y + 1 - origin.y) : (origin.y - y)) * tDeltaY : Infinity;
    var tMaxZ = dir.z !== 0 ? (stepZ > 0 ? (z + 1 - origin.z) : (origin.z - z)) * tDeltaZ : Infinity;
    var nx = 0, ny = 0, nz = 0, t = 0;
    while (t <= maxDist) {
      if (world.getBlock(x, y, z) !== AIR) {
        return { x: x, y: y, z: z, nx: nx, ny: ny, nz: nz };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0;
      } else {
        z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- physics

  var PLAYER_W = 0.3, PLAYER_H = 1.8, EYE = 1.62;
  var GRAVITY = 26, JUMP = 8.5, SPEED = 4.5;

  function boxCollides(world, px, py, pz) {
    var x0 = Math.floor(px - PLAYER_W), x1 = Math.floor(px + PLAYER_W);
    var y0 = Math.floor(py), y1 = Math.floor(py + PLAYER_H);
    var z0 = Math.floor(pz - PLAYER_W), z1 = Math.floor(pz + PLAYER_W);
    for (var y = y0; y <= y1; y++)
      for (var z = z0; z <= z1; z++)
        for (var x = x0; x <= x1; x++)
          if (world.getBlock(x, y, z) !== AIR) return true;
    return false;
  }

  // Moves the player one axis at a time, reverting on collision.
  function movePlayer(world, p, dt) {
    var steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    var h = dt / steps;
    for (var i = 0; i < steps; i++) {
      p.vy -= GRAVITY * h;
      if (p.vy < -50) p.vy = -50;

      var nx = p.x + p.vx * h;
      if (!boxCollides(world, nx, p.y, p.z)) p.x = nx; else p.vx = 0;

      var nz = p.z + p.vz * h;
      if (!boxCollides(world, p.x, p.y, nz)) p.z = nz; else p.vz = 0;

      var ny = p.y + p.vy * h;
      if (!boxCollides(world, p.x, ny, p.z)) {
        p.y = ny;
        p.onGround = false;
      } else {
        if (p.vy < 0) {
          p.y = Math.floor(p.y) + 0.0001;
          // snap to the top of the block below
          while (boxCollides(world, p.x, p.y, p.z)) p.y += 1;
          p.onGround = true;
        }
        p.vy = 0;
      }
    }
  }

  function blockOverlapsPlayer(p, bx, by, bz) {
    return bx + 1 > p.x - PLAYER_W && bx < p.x + PLAYER_W &&
           by + 1 > p.y && by < p.y + PLAYER_H &&
           bz + 1 > p.z - PLAYER_W && bz < p.z + PLAYER_W;
  }

  // ---------------------------------------------------------------- exports

  var core = {
    AIR: AIR, GRASS: GRASS, DIRT: DIRT, STONE: STONE, BEDROCK: BEDROCK,
    BLOCKS: BLOCKS, TILE_FILES: TILE_FILES,
    CHUNK: CHUNK, HEIGHT: HEIGHT,
    World: World, terrainHeight: terrainHeight, buildChunkMeshData: buildChunkMeshData,
    raycast: raycast, movePlayer: movePlayer, boxCollides: boxCollides,
    blockOverlapsPlayer: blockOverlapsPlayer,
    PLAYER_W: PLAYER_W, PLAYER_H: PLAYER_H, EYE: EYE,
    GRAVITY: GRAVITY, JUMP: JUMP, SPEED: SPEED
  };

  if (typeof module !== "undefined" && module.exports) module.exports = core;
  if (typeof window === "undefined") return;

  // ================================================================ browser

  var RENDER_DIST = 4;
  var state = "title"; // title | playing | paused
  var world, player, selected = GRASS;
  var scene, camera, renderer, material, outline;
  var meshes = new Map(); // chunk key -> THREE.Mesh
  var meshQueue = [];
  var keys = {};
  var yaw = 0, pitch = 0;
  var lastTime = 0, fps = 0, fpsAcc = 0, fpsCount = 0, debugTimer = 0;
  var audioCtx = null;

  var SPLASHES = [
    "Now with 99.7% fewer blocks!",
    "Bedrock is unbreakable. Sorry.",
    "No multiplayer. No regrets.",
    "Herobrine not included!",
    "Also try the real thing!",
    "4 blocks is enough for anyone!",
    "Zero crafting. Zero smelting. Zero worries."
  ];

  var el = {};

  function $(id) { return document.getElementById(id); }

  // ---------- textures / material

  function loadAtlas(done) {
    var canvas = document.createElement("canvas");
    canvas.width = 16 * NTILES;
    canvas.height = 16;
    var ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    var loaded = 0;
    TILE_FILES.forEach(function (name, i) {
      var img = new Image();
      img.onload = function () {
        ctx.drawImage(img, i * 16, 0, 16, 16);
        if (++loaded === NTILES) {
          var tex = new THREE.CanvasTexture(canvas);
          tex.magFilter = THREE.NearestFilter;
          tex.minFilter = THREE.NearestFilter;
          tex.generateMipmaps = false;
          done(tex);
        }
      };
      img.onerror = function () {
        console.error("Missing texture: textures/blocks/" + name + ".png");
        if (++loaded === NTILES) done(new THREE.CanvasTexture(canvas));
      };
      img.src = (global.BARECRAFT_TEXTURES && global.BARECRAFT_TEXTURES[name]) ||
                "textures/blocks/" + name + ".png";
    });
  }

  // ---------- chunk meshes

  function rebuildChunk(cx, cz) {
    var key = chunkKey(cx, cz);
    var old = meshes.get(key);
    if (old) {
      scene.remove(old);
      old.geometry.dispose();
      meshes.delete(key);
    }
    var md = buildChunkMeshData(world, cx, cz);
    if (md.indices.length === 0) return;
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(md.positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(md.normals, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(md.uvs, 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(md.colors, 3));
    geo.setIndex(md.indices);
    var mesh = new THREE.Mesh(geo, material);
    mesh.position.set(cx * CHUNK, 0, cz * CHUNK);
    scene.add(mesh);
    meshes.set(key, mesh);
  }

  function updateChunks() {
    var pcx = Math.floor(player.x / CHUNK), pcz = Math.floor(player.z / CHUNK);

    // queue missing chunks, nearest first
    if (meshQueue.length === 0) {
      var want = [];
      for (var dx = -RENDER_DIST; dx <= RENDER_DIST; dx++) {
        for (var dz = -RENDER_DIST; dz <= RENDER_DIST; dz++) {
          var key = chunkKey(pcx + dx, pcz + dz);
          if (!meshes.has(key)) want.push({ cx: pcx + dx, cz: pcz + dz, d: dx * dx + dz * dz });
        }
      }
      want.sort(function (a, b) { return a.d - b.d; });
      meshQueue = want;
    }
    for (var i = 0; i < 2 && meshQueue.length; i++) {
      var job = meshQueue.shift();
      if (!meshes.has(chunkKey(job.cx, job.cz))) rebuildChunk(job.cx, job.cz);
    }

    // rebuild edited chunks immediately
    world.dirty.forEach(function (key) {
      if (meshes.has(key)) {
        var parts = key.split(",");
        rebuildChunk(+parts[0], +parts[1]);
      }
    });
    world.dirty.clear();

    // drop far meshes
    meshes.forEach(function (mesh, key) {
      var parts = key.split(",");
      var dx = +parts[0] - pcx, dz = +parts[1] - pcz;
      if (Math.abs(dx) > RENDER_DIST + 1 || Math.abs(dz) > RENDER_DIST + 1) {
        scene.remove(mesh);
        mesh.geometry.dispose();
        meshes.delete(key);
      }
    });
  }

  // ---------- sound (tiny procedural clicks, no assets)

  function blip(freq, dur, vol) {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = "square";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(vol, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur);
    } catch (e) { /* audio unavailable; fine */ }
  }

  // ---------- interaction

  function lookDir() {
    var d = new THREE.Vector3(0, 0, -1);
    d.applyEuler(new THREE.Euler(pitch, yaw, 0, "YXZ"));
    return d;
  }

  function targetBlock() {
    var eye = { x: player.x, y: player.y + EYE, z: player.z };
    return raycast(world, eye, lookDir(), 5);
  }

  function breakBlock() {
    var hit = targetBlock();
    if (!hit) return;
    if (world.getBlock(hit.x, hit.y, hit.z) === BEDROCK) {
      blip(90, 0.08, 0.04); // dull thud: unbreakable
      return;
    }
    world.setBlock(hit.x, hit.y, hit.z, AIR);
    blip(220, 0.09, 0.06);
  }

  function placeBlock() {
    var hit = targetBlock();
    if (!hit || (hit.nx === 0 && hit.ny === 0 && hit.nz === 0)) return;
    var bx = hit.x + hit.nx, by = hit.y + hit.ny, bz = hit.z + hit.nz;
    if (by < 0 || by >= HEIGHT) return;
    if (world.getBlock(bx, by, bz) !== AIR) return;
    if (blockOverlapsPlayer(player, bx, by, bz)) return;
    world.setBlock(bx, by, bz, selected);
    blip(330, 0.07, 0.05);
  }

  function selectBlock(b) {
    selected = b;
    var slots = document.querySelectorAll(".slot");
    slots.forEach(function (s) {
      s.classList.toggle("selected", +s.dataset.block === b);
    });
  }

  // ---------- screens / state

  function show(id, visible) { $(id).classList.toggle("hidden", !visible); }

  function startGame() {
    world = new World((Math.random() * 0xffffffff) >>> 0);
    meshes.forEach(function (m) { scene.remove(m); m.geometry.dispose(); });
    meshes.clear();
    meshQueue = [];
    var sx = 8, sz = 8;
    player = {
      x: sx + 0.5, y: world.surfaceY(sx, sz) + 1.001, z: sz + 0.5,
      vx: 0, vy: 0, vz: 0, onGround: false
    };
    yaw = 0; pitch = 0;
    selectBlock(GRASS);
    state = "playing";
    show("title-screen", false);
    show("pause-screen", false);
    show("hud", true);
    renderer.domElement.requestPointerLock();
  }

  function quitToTitle() {
    state = "title";
    show("pause-screen", false);
    show("hud", false);
    show("title-screen", true);
    $("splash").textContent = SPLASHES[Math.floor(Math.random() * SPLASHES.length)];
  }

  // ---------- main loop

  function tick(now) {
    requestAnimationFrame(tick);
    var dt = Math.min(0.05, (now - lastTime) / 1000 || 0);
    lastTime = now;

    if (state === "playing") {
      var fwd = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
      var strafe = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
      var sin = Math.sin(yaw), cos = Math.cos(yaw);
      var mx = (-sin * fwd + cos * strafe);
      var mz = (-cos * fwd - sin * strafe);
      var len = Math.hypot(mx, mz) || 1;
      player.vx = (mx / len) * SPEED * (fwd || strafe ? 1 : 0);
      player.vz = (mz / len) * SPEED * (fwd || strafe ? 1 : 0);
      if (keys.Space && player.onGround) {
        player.vy = JUMP;
        player.onGround = false;
      }
      movePlayer(world, player, dt);
      updateChunks();

      camera.position.set(player.x, player.y + EYE, player.z);
      camera.rotation.set(pitch, yaw, 0, "YXZ");

      var hit = targetBlock();
      if (hit) {
        outline.visible = true;
        outline.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
      } else {
        outline.visible = false;
      }

      fpsAcc += dt; fpsCount++;
      debugTimer += dt;
      if (debugTimer > 0.25) {
        fps = Math.round(fpsCount / fpsAcc);
        fpsAcc = 0; fpsCount = 0; debugTimer = 0;
        $("debug").textContent =
          "barecraft  " + fps + " fps\n" +
          "xyz: " + player.x.toFixed(1) + " / " + player.y.toFixed(1) + " / " + player.z.toFixed(1) + "\n" +
          "holding: " + BLOCKS[selected].name;
      }
    }

    renderer.render(scene, camera);
  }

  // ---------- boot

  function init() {
    ["title-screen", "pause-screen", "hud", "debug", "splash"].forEach(function (id) {
      el[id] = $(id);
    });
    $("splash").textContent = SPLASHES[Math.floor(Math.random() * SPLASHES.length)];

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87ceeb);
    scene.fog = new THREE.Fog(0x87ceeb, RENDER_DIST * CHUNK * 0.55, RENDER_DIST * CHUNK * 0.95);

    camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 400);
    camera.rotation.order = "YXZ";

    renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(innerWidth, innerHeight);
    $("game").appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    var sun = new THREE.DirectionalLight(0xffffff, 0.45);
    sun.position.set(0.6, 1, 0.35);
    scene.add(sun);

    outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
      new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6 })
    );
    outline.visible = false;
    scene.add(outline);

    loadAtlas(function (tex) {
      material = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true });
      requestAnimationFrame(tick);
    });

    // --- events
    $("btn-singleplayer").addEventListener("click", startGame);
    $("btn-resume").addEventListener("click", function () {
      renderer.domElement.requestPointerLock();
    });
    $("btn-quit").addEventListener("click", quitToTitle);

    document.addEventListener("pointerlockchange", function () {
      var locked = document.pointerLockElement === renderer.domElement;
      if (locked) {
        state = "playing";
        show("pause-screen", false);
        show("hud", true);
      } else if (state === "playing") {
        state = "paused";
        show("pause-screen", true);
        show("hud", false);
      }
    });

    document.addEventListener("mousemove", function (e) {
      if (state !== "playing" || document.pointerLockElement !== renderer.domElement) return;
      yaw -= e.movementX * 0.0024;
      pitch -= e.movementY * 0.0024;
      pitch = Math.max(-Math.PI / 2 + 0.001, Math.min(Math.PI / 2 - 0.001, pitch));
    });

    document.addEventListener("mousedown", function (e) {
      if (state !== "playing" || document.pointerLockElement !== renderer.domElement) return;
      if (e.button === 0) breakBlock();
      else if (e.button === 2) placeBlock();
    });

    document.addEventListener("contextmenu", function (e) { e.preventDefault(); });

    document.addEventListener("keydown", function (e) {
      keys[e.code] = true;
      if (state === "playing" && e.code.indexOf("Digit") === 0) {
        var n = +e.code.slice(5);
        if (n >= 1 && n <= 4) selectBlock(n);
      }
      if (e.code === "Space") e.preventDefault();
    });
    document.addEventListener("keyup", function (e) { keys[e.code] = false; });

    document.addEventListener("wheel", function (e) {
      if (state !== "playing") return;
      var next = selected + (e.deltaY > 0 ? 1 : -1);
      if (next < 1) next = 4;
      if (next > 4) next = 1;
      selectBlock(next);
    });

    window.addEventListener("resize", function () {
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(this);
