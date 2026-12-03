/* arena/world.js — construye la arena de neón: suelo, grilla, muros,
 * postes de portal, luces y el "cielo" de partículas. */
(function () {
  "use strict";
  var A = window.Arena, U = A.util;

  A.WORLD = { half: 34, wall: 2.4 };

  A.createWorld = function (scene) {
    var W = A.WORLD;
    var group = new THREE.Group();
    scene.add(group);

    scene.background = new THREE.Color(0x070912);
    scene.fog = new THREE.Fog(0x070912, 58, 118);

    /* Luces: hemisférica suave + direccional dura (sin sombras reales). */
    scene.add(new THREE.HemisphereLight(0xa9dcff, 0x241640, 1.15));
    var key = new THREE.DirectionalLight(0xffffff, 1.35);
    key.position.set(14, 26, 10);
    scene.add(key);
    var rim = new THREE.DirectionalLight(0xff4fd8, 0.55);
    rim.position.set(-16, 10, -14);
    scene.add(rim);

    /* Suelo. */
    var floor = new THREE.Mesh(
      new THREE.PlaneGeometry(W.half * 2 + 4, W.half * 2 + 4),
      new THREE.MeshToonMaterial({ color: 0x151b36, gradientMap: U.gradientMap() })
    );
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);

    /* Grilla de neón. */
    var grid = new THREE.GridHelper(W.half * 2, 34, 0x35e6ff, 0x22306e);
    grid.position.y = 0.02;
    grid.material.transparent = true;
    grid.material.opacity = 0.55;
    group.add(grid);

    /* Anillo central decorativo. */
    var ring = new THREE.Mesh(
      new THREE.RingGeometry(6.4, 6.9, 64),
      new THREE.MeshBasicMaterial({ color: 0xff4fd8, transparent: true, opacity: 0.5, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    group.add(ring);

    /* Muros + remate luminoso. */
    var wallMat = new THREE.MeshToonMaterial({ color: 0x1d2650, gradientMap: U.gradientMap() });
    var trimMat = new THREE.MeshBasicMaterial({ color: 0x35e6ff });
    var walls = new THREE.Group();
    var h = W.wall, t = 1.2, L = W.half * 2 + t * 2;
    [[0, -W.half, L, t], [0, W.half, L, t], [-W.half, 0, t, L], [W.half, 0, t, L]].forEach(function (d) {
      var wall = new THREE.Mesh(new THREE.BoxGeometry(d[2], h, d[3]), wallMat);
      wall.position.set(d[0], h / 2, d[1]);
      walls.add(wall);
      var trim = new THREE.Mesh(new THREE.BoxGeometry(d[2], 0.16, d[3] * 1.02), trimMat);
      trim.position.set(d[0], h + 0.02, d[1]);
      walls.add(trim);
    });
    group.add(walls);

    /* Postes de portal en las esquinas: anillos que giran. */
    var portals = [];
    var portalMat = new THREE.MeshBasicMaterial({ color: 0x9d7bff });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) {
      var g = new THREE.Group();
      g.position.set(s[0] * (W.half - 3), 0, s[1] * (W.half - 3));
      var base = U.body(new THREE.CylinderGeometry(0.9, 1.1, 1.2, 12), 0x2a2350, 1.05);
      base.position.y = 0.6;
      g.add(base);
      var hoop = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.12, 8, 24), portalMat);
      hoop.position.y = 2.1;
      g.add(hoop);
      var core = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff4fd8 }));
      core.position.y = 2.1;
      g.add(core);
      group.add(g);
      portals.push({ group: g, hoop: hoop, core: core, phase: Math.random() * U.TAU });
    });

    /* Cielo de partículas. */
    var starGeo = new THREE.BufferGeometry();
    var starPos = new Float32Array(360 * 3);
    for (var i = 0; i < 360; i++) {
      var r = U.rand(24, 90), a = Math.random() * U.TAU;
      starPos[i * 3] = Math.cos(a) * r;
      starPos[i * 3 + 1] = U.rand(6, 44);
      starPos[i * 3 + 2] = Math.sin(a) * r;
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    var stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x9fdcff, size: 0.5, transparent: true, opacity: 0.8 }));
    group.add(stars);

    /* Sombra falsa (blob) reutilizable para cualquier entidad. */
    var blobGeo = new THREE.CircleGeometry(1, 20);
    var blobMat = new THREE.MeshBasicMaterial({ color: 0x000010, transparent: true, opacity: 0.34, depthWrite: false });
    A.blobShadow = function (radius) {
      var m = new THREE.Mesh(blobGeo, blobMat);
      m.rotation.x = -Math.PI / 2;
      m.scale.setScalar(radius || 1);
      m.position.y = 0.015;
      return m;
    };

    return {
      group: group,
      portals: portals,
      stars: stars,
      ring: ring,
      update: function (dt, t) {
        for (var p = 0; p < portals.length; p++) {
          var o = portals[p];
          o.hoop.rotation.z += dt * (0.6 + p * 0.1);
          o.hoop.rotation.y = Math.sin(t * 0.8 + o.phase) * 0.5;
          o.core.scale.setScalar(1 + Math.sin(t * 3 + o.phase) * 0.12);
        }
        ring.material.opacity = 0.35 + Math.sin(t * 2) * 0.15;
        stars.rotation.y += dt * 0.01;
      },
    };
  };
})();