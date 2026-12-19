// A photographic flipbook. Each exposure has its own pose and foot contacts.
// The room is a separate, stationary layer so the prints never jump.
(() => {
  const scene = document.querySelector('.about-room');
  if (!scene) return;

  const canvas = scene.querySelector('canvas');
  const ctx = canvas?.getContext('2d');
  if (!ctx || !window.IntersectionObserver) return;

  ctx.imageSmoothingQuality = 'high';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const [room, portrait] = scene.querySelectorAll('img');
  // Each row gives the time, rug position, sheet, crop edges, hip centre,
  // floor, scale, sole contacts [x,y,r], and optional neighbouring
  // hand or shoe to exclude [left,top,width,height] in sheet pixels.
  const stride = [
    [  0, 1490, 0,    0,  533,  266, 843, 1.19, [[102,841,25], [429,843,38]], [510,350,30,160]],
    [125, 1330, 0,  525,  934,  703, 846, 1.20, [[631,845,72]], [520,740,28,100]],
    [250, 1260, 0,  947, 1278, 1124, 847, 1.20, [[1075,846,72]]],
    [375, 1070, 0, 1281, 1774, 1552, 848, 1.19, [[1405,839,26], [1673,847,49]]],
    [500,  933, 1,  534,  895,  706, 847, 1.20, [[634,846,73]]],
    [625,  822, 1,  897, 1309, 1120, 848, 1.20, [[1152,847,72]], [1280,720,35,130]]
  ];
  const poses = [
    ...stride,
    [ 770, 772, 2,    0,  562,  301,  985, 1.01, [[136,982,48], [420,984,38]]],
    [ 910, 741, 2,  570,  960,  763, 1000, 1.00, [[678,986,57], [820,998,43]]],
    [1040, 730, 2, 1024, 1536, 1266, 1000, 1.00, [[1154,998,40], [1381,998,40]]],
    [1230, 730, 3,    0,  497,  266, 1016,  .94, [[122,1014,43], [419,1014,43]]],
    [1350, 730, 3,  518, 1033,  779, 1016,  .93, [[625,1014,44], [935,1014,44]]],
    [1460, 730, 3, 1039, 1536, 1286, 1016,  .92, [[1124,1014,44], [1450,1014,44]]]
  ];

  function entrance() {
    const box = scene.getBoundingClientRect();
    if (!box.width) return [];
    const edge = (document.documentElement.clientWidth - box.left) * 1254 / box.width;
    const extra = Math.max(0, Math.ceil((edge - 1170) / 800));
    const path = [];
    for (let n = extra; n > 0; n--) {
      for (const [at, x, ...frame] of stride) {
        path.push([at - 750 * n, x + 800 * n, ...frame]);
      }
    }
    path.push(...poses);
    // Start just beyond the viewport, including the forward hand on the
    // passing step. Crop edges include a small transparent safety margin.
    const startX = ([, , , left, , hip, , scale]) => edge + 8 + (hip - left) * scale;
    const first = path.findIndex(frame => frame[1] < startX(frame) - 8);
    const [at, x, ...frame] = path[first];
    const start = startX(path[first]);
    const duration = Math.max(55, Math.round((start - x) * .46));
    return [[at - duration, start, ...frame], ...path.slice(first)];
  }

  // Cut directly from the bowed pose to the sharp, front-facing portrait.
  const seatedAt = 1570;
  let arrival, sheets, ready = false, inView = false, played = false, timer;

  const offset = x => `translateX(${(x - 730) / 1254 * 100}%)`;

  function draw([, x, sheet, left, right, hip, ground, scale, contacts, exclude]) {
    const width = right - left;
    const height = ground + 2;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Move the whole canvas through the gutter. Its own edge never crops a foot.
    canvas.style.transform = offset(x);
    for (const [toe, sole, radius] of contacts) {
      ctx.save();
      ctx.translate(730 + (toe - hip) * scale, 1187 + (sole - ground) * scale);
      ctx.scale(radius * scale * 1.28, 11);
      const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      shadow.addColorStop(0, 'rgba(55,28,10,.64)');
      shadow.addColorStop(.54, 'rgba(55,28,10,.33)');
      shadow.addColorStop(1, 'rgba(55,28,10,0)');
      ctx.fillStyle = shadow;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    ctx.drawImage(sheets[sheet], left, 0, width, height,
      730 + (left - hip) * scale, 1187 - ground * scale, width * scale, height * scale);
    if (exclude) {
      const [sx, sy, w, h] = exclude;
      ctx.clearRect(730 + (sx - hip) * scale, 1187 + (sy - ground) * scale, w * scale, h * scale);
    }
  }

  function sit() {
    clearTimeout(timer);
    arrival?.cancel();
    canvas.style.transform = '';
    scene.classList.remove('is-entering');
  }

  function play() {
    if (played || !inView || !ready || reduced.matches || document.hidden) return;
    played = true;
    const frames = entrance();
    if (!frames.length) return sit();
    const start = performance.now() - frames[0][0];
    arrival = canvas.animate?.([
      { transform: offset(frames[0][1]) },
      { transform: offset(frames[1][1]) }
    ], { duration: frames[1][0] - frames[0][0], easing: 'ease-out' });
    function advance() {
      const time = performance.now() - start;
      if (time >= seatedAt) return sit();
      const next = frames.findIndex(([at]) => at > time);
      draw(frames[next < 0 ? frames.length - 1 : next - 1]);
      timer = setTimeout(advance, Math.ceil((next < 0 ? seatedAt : frames[next][0]) - time));
    }
    advance();
  }

  async function prepare() {
    if (sheets || reduced.matches) return;
    sheets = ['stride', 'pass', 'pivot', 'lower'].map(name => {
      const img = new Image();
      img.src = 'assets/about/' + name + '.webp?v=1';
      return img;
    });
    scene.classList.add('is-entering');
    try {
      await Promise.all([room, portrait, ...sheets].map(img => img.decode()));
      ready = true;
      play();
    } catch {
      // Keep the seated photograph if the motion assets cannot load.
      sit();
    }
  }

  const preload = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    preload.disconnect();
    prepare();
  }, { rootMargin: '700px 0px' });
  preload.observe(scene);

  // Trigger on the sofa, so the walk is visible even on short screens.
  new IntersectionObserver(([entry]) => {
    inView = entry.intersectionRatio >= .8;
    if (inView) play();
    else if (played && !entry.isIntersecting) sit();
  }, { threshold: [0, .8] }).observe(scene.querySelector('.about-seat'));
  reduced.addEventListener('change', () => {
    if (reduced.matches) { played = true; sit(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && played) sit();
    else play();
  });
})();
