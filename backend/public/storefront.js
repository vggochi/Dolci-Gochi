(() => {
  const root = document.documentElement;
  const snow = document.getElementById('snow');
  const context = snow.getContext('2d');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const card = document.querySelector('.hero .foto');
  const pointer = matchMedia('(hover:hover) and (pointer:fine)');
  const labels = [...document.querySelectorAll('[data-ano-inteiro]')].map(element => ({
    element, seasonal: element.textContent
  }));
  const search = document.getElementById('sweetSearch');
  const seasonalPlaceholder = search.placeholder;
  const searchBox = search.closest('[role=search]');
  const seasonalSearchLabel = searchBox.getAttribute('aria-label');
  let width, height, flakes = [], frame = 0, last = 0, enabled = true, loading = false;

  function resize() {
    if (!context || !enabled || motion.matches) return;
    width = innerWidth;
    height = innerHeight;
    const scale = Math.min(devicePixelRatio || 1, 1.65);
    snow.width = width * scale;
    snow.height = height * scale;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    flakes = Array.from({ length: width < 600 ? 30 : 64 }, () => {
      const depth = Math.random();
      return { x: Math.random() * width, y: Math.random() * height, depth, phase: Math.random() * Math.PI * 2 };
    });
  }

  function draw(time) {
    const interval = last ? (time - last) / 1000 : 0;
    last = time;
    context.clearRect(0, 0, width, height);
    for (const flake of flakes) {
      const { depth } = flake, radius = .8 + 3 * depth;
      flake.phase += interval * .8;
      flake.y += (18 + depth * 36) * interval;
      flake.x += Math.sin(flake.phase) * interval * 15;
      if (flake.y > height + 7) { flake.y = -7; flake.x = Math.random() * width; }
      if (flake.x > width + 7) flake.x = -7;
      if (flake.x < -7) flake.x = width + 7;
      context.globalAlpha = .25 + depth * .58;
      context.beginPath();
      if (depth > .7) {
        for (let ray = 0; ray < 6; ray++) {
          const angle = ray * Math.PI / 3 + flake.phase / 3;
          context.moveTo(flake.x, flake.y);
          context.lineTo(flake.x + Math.cos(angle) * radius * 1.35, flake.y + Math.sin(angle) * radius * 1.35);
        }
        context.lineWidth = 1;
        context.strokeStyle = '#fff6dd';
        context.stroke();
      } else {
        context.fillStyle = '#ffffff';
        context.arc(flake.x, flake.y, radius, 0, Math.PI * 2);
        context.fill();
      }
    }
    frame = requestAnimationFrame(draw);
  }

  function updateAnimation() {
    if (!context) return;
    if (!enabled || motion.matches || document.hidden) {
      cancelAnimationFrame(frame);
      frame = last = 0;
      context.clearRect(0, 0, width || 0, height || 0);
    } else if (!frame) {
      resize();
      frame = requestAnimationFrame(draw);
    }
  }

  function apply(active) {
    enabled = active;
    root.dataset.natal = active ? 'on' : 'off';
    for (const { element, seasonal } of labels) {
      element.textContent = active ? seasonal : element.dataset.anoInteiro;
    }
    search.placeholder = active ? seasonalPlaceholder : 'Que doce você procura? 🍫';
    searchBox.setAttribute('aria-label', active ? seasonalSearchLabel : 'Pesquisar doces');
    updateAnimation();
  }

  async function refresh() {
    if (loading) return;
    loading = true;
    try {
      const response = await fetch('/api/tema', { cache: 'no-store' });
      if (!response.ok) return;
      const { natal } = await response.json();
      if (typeof natal === 'boolean') apply(natal);
    } catch {
      // The featured theme remains visible during a network interruption.
    } finally {
      loading = false;
    }
  }

  card?.addEventListener('pointermove', event => {
    if (!pointer.matches || motion.matches) return;
    const rect = card.parentElement.getBoundingClientRect();
    card.style.setProperty('--tilt-x', (-(event.clientY - rect.top - card.offsetHeight / 2) / card.offsetHeight * 7) + 'deg');
    card.style.setProperty('--tilt-y', ((event.clientX - rect.left - rect.width / 2) / rect.width * 7) + 'deg');
  });
  card?.addEventListener('pointerleave', () => {
    card.style.removeProperty('--tilt-x');
    card.style.removeProperty('--tilt-y');
  });
  addEventListener('resize', resize);
  motion.addEventListener('change', updateAnimation);
  document.addEventListener('visibilitychange', () => {
    updateAnimation();
    if (!document.hidden) refresh();
  });
  setInterval(() => { if (!document.hidden) refresh(); }, 60000);
  updateAnimation();
  refresh();
})();
