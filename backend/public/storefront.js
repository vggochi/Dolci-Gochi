import { storefrontData, storefrontFetch } from './storefront-api.js';
import { element, mountCatalog, slides } from './storefront-catalog.js';
import { addToCart } from './storefront-order.js';
import { favoriteButton, openProduct, updateProducts } from './storefront-product.js';

const motion = matchMedia('(prefers-reduced-motion: reduce)');
const desktop = matchMedia('(min-width: 901px)');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
const root = document.documentElement;
const snow = document.getElementById('snow');
const context = snow.getContext('2d');
const hero = document.querySelector('.hero');
const feature = document.getElementById('story');
const picture = document.getElementById('foto');
const imageLayers = [...picture.querySelectorAll('img')];
const title = document.getElementById('feature-title');
const position = document.getElementById('feature-position');
const play = document.getElementById('feature-play');
const progress = document.getElementById('feature-progress');
const video = document.getElementById('vbg');
const seasonalLabels = [...document.querySelectorAll('[data-ano-inteiro]')].map(node => [node, node.textContent]);

const interval = 5200;
let index = 0, visibleImage = 0, imageLoad = 0, remaining = interval, started = 0, timeout = 0, progressAnimation;
let heroVisible = true, paused = motion.matches, holding = false, hovering = false, touchStart;
let width = 0, height = 0, flakes = [], snowFrame = 0, snowLast = 0, seasonal = true;
let themeRequest, pointerFrame = 0;

function stopGallery() {
  if (!started) return;
  remaining = Math.max(1, remaining - (performance.now() - started));
  started = 0;
  clearTimeout(timeout);
  progressAnimation?.pause();
}

function syncGallery() {
  const plays = !paused && !motion.matches && !holding && !hovering && heroVisible && !document.hidden;
  if (!plays) {
    stopGallery();
    return;
  }
  if (started) return;
  const elapsed = 1 - remaining / interval;
  progressAnimation?.cancel();
  progressAnimation = progress.animate([{ scale: elapsed + ' 1' }, { scale: '1 1' }], {
    duration: remaining, fill: 'forwards'
  });
  started = performance.now();
  timeout = setTimeout(() => moveGallery(1), remaining);
}

function moveGallery(direction) {
  stopGallery();
  index = (index + direction + slides.length) % slides.length;
  const requested = ++imageLoad;
  const next = imageLayers[1 - visibleImage];
  const [name, file] = slides[index];
  next.src = '/vitrine/' + file;
  next.decode().then(() => {
    if (requested !== imageLoad) return;
    const previous = imageLayers[visibleImage];
    previous.classList.remove('is-active');
    previous.setAttribute('aria-hidden', 'true');
    visibleImage = 1 - visibleImage;
    next.classList.add('is-active');
    next.removeAttribute('aria-hidden');
    next.alt = name;
    title.textContent = name;
    position.textContent = String(index + 1).padStart(2, '0') + ' / ' + String(slides.length).padStart(2, '0');
  }).catch(() => {});
  progressAnimation?.cancel();
  remaining = interval;
  syncGallery();
}

function setPauseButton() {
  play.disabled = motion.matches;
  const stopped = paused || motion.matches;
  play.setAttribute('aria-pressed', String(stopped));
  play.setAttribute('aria-label', stopped ? 'Reproduzir vitrine' : 'Pausar vitrine');
}

function syncVideo() {
  if (!heroVisible || document.hidden || motion.matches || !desktop.matches || navigator.connection?.saveData) {
    video.pause();
    return;
  }
  video.src ||= '/vitrine/chocolate.mp4';
  video.play().catch(() => {});
}

function resizeSnow() {
  if (!context || !seasonal || motion.matches) return;
  width = innerWidth;
  height = innerHeight;
  const scale = Math.min(devicePixelRatio || 1, 1.6);
  snow.width = width * scale;
  snow.height = height * scale;
  context.setTransform(scale, 0, 0, scale, 0, 0);
  flakes = Array.from({ length: width < 680 ? 25 : 55 }, () => ({
    x: Math.random() * width, y: Math.random() * height,
    depth: Math.random(), phase: Math.random() * Math.PI * 2
  }));
}

function drawSnow(time) {
  const delta = snowLast ? Math.min((time - snowLast) / 1000, .06) : 0;
  snowLast = time;
  context.clearRect(0, 0, width, height);
  for (const flake of flakes) {
    const radius = .7 + flake.depth * 2.2;
    flake.phase += delta * .8;
    flake.y += (14 + flake.depth * 31) * delta;
    flake.x += Math.sin(flake.phase) * delta * 12;
    if (flake.y > height + 7) { flake.y = -7; flake.x = Math.random() * width; }
    if (flake.x > width + 7) flake.x = -7;
    if (flake.x < -7) flake.x = width + 7;
    context.globalAlpha = .22 + flake.depth * .54;
    context.beginPath();
    if (flake.depth > .8) {
      for (let arm = 0; arm < 6; arm++) {
        const angle = arm * Math.PI / 3 + flake.phase / 3;
        context.moveTo(flake.x, flake.y);
        context.lineTo(flake.x + Math.cos(angle) * radius * 1.4, flake.y + Math.sin(angle) * radius * 1.4);
      }
      context.lineWidth = 1;
      context.strokeStyle = '#ffeed0';
      context.stroke();
    } else {
      context.fillStyle = '#fff8e6';
      context.arc(flake.x, flake.y, radius, 0, Math.PI * 2);
      context.fill();
    }
  }
  snowFrame = requestAnimationFrame(drawSnow);
}

function syncSnow() {
  if (!context) return;
  if (!seasonal || motion.matches || document.hidden) {
    cancelAnimationFrame(snowFrame);
    snowFrame = snowLast = 0;
    context.clearRect(0, 0, width, height);
  } else if (!snowFrame) {
    resizeSnow();
    snowFrame = requestAnimationFrame(drawSnow);
  }
}

function applyTheme(natal) {
  seasonal = natal;
  root.dataset.natal = natal ? 'on' : 'off';
  for (const [node, festive] of seasonalLabels) node.textContent = natal ? festive : node.dataset.anoInteiro;
  syncSnow();
}

async function refreshTheme() {
  if (themeRequest) return;
  themeRequest = storefrontFetch('/api/tema', { cache: 'no-store' });
  try {
    const response = await themeRequest;
    if (!response.ok) return;
    const { natal } = await response.json();
    if (typeof natal === 'boolean') applyTheme(natal);
  } catch {
    // Em caso de interrupção, mantém o tema exibido na página.
  } finally {
    themeRequest = undefined;
  }
}

document.getElementById('feature-prev').addEventListener('click', () => moveGallery(-1));
document.getElementById('feature-next').addEventListener('click', () => moveGallery(1));
play.addEventListener('click', () => {
  paused = !paused;
  setPauseButton();
  syncGallery();
});

picture.addEventListener('pointerdown', event => {
  touchStart = { x: event.clientX, y: event.clientY, type: event.pointerType };
  holding = true;
  syncGallery();
});

function endHold(event) {
  if (event.type === 'pointerup' && touchStart && picture.contains(event.target)) {
    const distance = event.clientX - touchStart.x;
    const vertical = Math.abs(event.clientY - touchStart.y);
    if (touchStart.type === 'touch' && Math.abs(distance) > 35 && Math.abs(distance) > vertical) moveGallery(distance > 0 ? -1 : 1);
    if (touchStart.type === 'mouse' && Math.abs(distance) < 6) {
      const bounds = picture.getBoundingClientRect();
      moveGallery(event.clientX < bounds.left + bounds.width / 2 ? -1 : 1);
    }
  }
  touchStart = undefined;
  holding = false;
  syncGallery();
}

addEventListener('pointerup', endHold);
addEventListener('pointercancel', endHold);
feature.addEventListener('pointerenter', event => {
  if (event.pointerType !== 'mouse') return;
  hovering = true;
  syncGallery();
});
feature.addEventListener('pointerleave', () => {
  hovering = false;
  feature.style.removeProperty('--tilt-x');
  feature.style.removeProperty('--tilt-y');
  syncGallery();
});
feature.parentElement.addEventListener('keydown', event => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  moveGallery(event.key === 'ArrowLeft' ? -1 : 1);
});
hero.addEventListener('pointermove', event => {
  if (!finePointer.matches || motion.matches || pointerFrame) return;
  pointerFrame = requestAnimationFrame(() => {
    pointerFrame = 0;
    const bounds = hero.getBoundingClientRect();
    hero.style.setProperty('--shine-x', event.clientX - bounds.left + 'px');
    hero.style.setProperty('--shine-y', event.clientY - bounds.top + 'px');
    if (feature.contains(event.target)) {
      const frame = feature.getBoundingClientRect();
      feature.style.setProperty('--tilt-x', (-((event.clientY - frame.top) / frame.height - .5) * 6) + 'deg');
      feature.style.setProperty('--tilt-y', (((event.clientX - frame.left) / frame.width - .5) * 7) + 'deg');
    }
  });
});
hero.addEventListener('pointerleave', () => {
  hero.style.removeProperty('--shine-x');
  hero.style.removeProperty('--shine-y');
});

new IntersectionObserver(([entry]) => {
  heroVisible = entry.isIntersecting;
  syncGallery();
  syncVideo();
}, { threshold: .05 }).observe(hero);

addEventListener('resize', resizeSnow);
desktop.addEventListener('change', syncVideo);
motion.addEventListener('change', () => {
  paused = motion.matches;
  setPauseButton();
  syncGallery();
  syncSnow();
  syncVideo();
});
document.addEventListener('visibilitychange', () => {
  syncGallery();
  syncSnow();
  syncVideo();
  if (!document.hidden) refreshTheme();
});
setInterval(() => { if (!document.hidden) refreshTheme(); }, 60000);

const reviewToggle = document.getElementById('review-toggle');
const reviewPanel = document.getElementById('painel');
const reviewMessage = document.getElementById('review-message');
const ratings = {};

reviewToggle.addEventListener('click', () => {
  reviewPanel.hidden = !reviewPanel.hidden;
  reviewToggle.setAttribute('aria-expanded', String(!reviewPanel.hidden));
});

for (const group of reviewPanel.querySelectorAll('.stars')) {
  const { name } = group.dataset;
  for (let value = 1; value <= 5; value++) {
    const button = element('button', '★');
    button.type = 'button';
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', name + ' — ' + value + (value === 1 ? ' estrela' : ' estrelas') + ' de 5');
    button.addEventListener('click', () => {
      ratings[name] = value;
      reviewMessage.textContent = '';
      for (const [index, choice] of [...group.children].entries()) {
        choice.setAttribute('aria-pressed', String(index + 1 === value));
        choice.classList.toggle('on', index < value);
      }
    });
    group.append(button);
  }
}
document.getElementById('review-send').addEventListener('click', () => {
  if (!ratings.Site || !ratings.Atendimento) {
    reviewMessage.textContent = 'Dê uma nota ao site e outra ao atendimento para enviar sua avaliação.';
    return;
  }
  const message = 'Minha avaliação da Dolci Gochi\nSite: ' + ratings.Site + '/5\nAtendimento: ' + ratings.Atendimento + '/5';
  window.open('https://wa.me/551531995514?text=' + encodeURIComponent(message), '_blank', 'noopener');
});

setPauseButton();
syncGallery();
if (storefrontData) applyTheme(storefrontData.natal);
else syncSnow();
refreshTheme();
mountCatalog({ onAdd: addToCart, onDetails: openProduct, onUpdate: updateProducts, favoriteButton });
