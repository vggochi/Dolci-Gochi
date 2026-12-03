import { storefrontData, storefrontFetch } from './storefront-api.js';

export const photos = {
  "Cookies Natalinos": [
    "cookies-natalinos-1.jpg"
  ],
  "Guirlanda de Brownie": [
    "guirlanda-de-brownie-1.jpg"
  ],
  "Chocotone no Pote Dois Amores": [
    "chocotone-no-pote-dois-amores-1.jpg"
  ],
  "Torta Cookie": [
    "torta-cookie-1.jpg"
  ],
  "Coxinhas de Brigadeiro e Ninho com Nutella": [
    "coxinhas-de-brigadeiro-e-ninho-com-nutella-1.jpg"
  ],
  "Brownies": [
    "brownies-1.jpg"
  ],
  "Cookies Clássicos": [
    "cookies-classicos-1.jpg"
  ],
  "Cookie de Kinder Bueno": [
    "cookie-de-kinder-bueno-1.jpg"
  ],
  "Cookie de Kit Kat": [
    "cookie-de-kit-kat-1.jpg"
  ],
  "Cookie de Oreo com Nutella": [
    "cookie-de-oreo-com-nutella-1.jpg"
  ],
  "Coxinha de Morango Ferrero Rocher": [
    "coxinha-de-morango-ferrero-rocher-1.jpg"
  ],
  "Coxinha de Morango com Brigadeiro": [
    "coxinha-de-morango-com-brigadeiro-1.jpg"
  ],
  "Bombom de Morango": [
    "bombom-de-morango-1.jpg"
  ],
  "Brownie de Morango": [
    "brownie-de-morango-1.jpg"
  ],
  "Brownie de Maracujá": [
    "brownie-de-maracuja-1.jpg"
  ],
  "Brownie de Brigadeiro de Cacau": [
    "brownie-de-brigadeiro-de-cacau-1.jpg"
  ],
  "Copo da Felicidade de Nutella": [
    "copo-da-felicidade-de-nutella-1.jpg"
  ],
  "Copo da Felicidade de Ninho com Morango": [
    "copo-da-felicidade-de-ninho-com-morango-1.jpg"
  ],
  "Copo da Felicidade Trufado de Maracujá": [
    "copo-da-felicidade-trufado-de-maracuja-1.jpg"
  ],
  "Copo da Felicidade: Brigadeiro, Ninho, Brownie e Morango": [
    "copo-da-felicidade-brigadeiro-ninho-brownie-e-morango-1.jpg"
  ],
  "Panetone de Brigadeiro": [
    "panetone-de-brigadeiro-1.jpg",
    "panetone-de-brigadeiro-2.jpg"
  ],
  "Panetone de Morango": [
    "panetone-de-morango-1.jpg",
    "panetone-de-morango-2.jpg"
  ],
  "Ninho com Oreo": [
    "ninho-com-oreo-1.jpg",
    "ninho-com-oreo-2.jpg"
  ],
  "Kinder Bueno": [
    "kinder-bueno-1.jpg",
    "kinder-bueno-2.jpg"
  ],
  "Ferrero Rocher": [
    "ferrero-rocher-1.jpg",
    "ferrero-rocher-2.jpg"
  ],
  "Ninho com Nutella": [
    "ninho-com-nutella-1.jpg",
    "ninho-com-nutella-2.jpg"
  ],
  "Brownietone": [
    "brownietone-1.jpg"
  ]
};

export const slides = [
  [
    "Panetone de Brigadeiro",
    "panetone-de-brigadeiro-1.jpg"
  ],
  [
    "Panetone de Brigadeiro",
    "panetone-de-brigadeiro-2.jpg"
  ],
  [
    "Panetone de Morango",
    "panetone-de-morango-1.jpg"
  ],
  [
    "Panetone de Morango",
    "panetone-de-morango-2.jpg"
  ],
  [
    "Ninho com Oreo",
    "ninho-com-oreo-1.jpg"
  ],
  [
    "Ninho com Oreo",
    "ninho-com-oreo-2.jpg"
  ],
  [
    "Kinder Bueno",
    "kinder-bueno-1.jpg"
  ],
  [
    "Kinder Bueno",
    "kinder-bueno-2.jpg"
  ],
  [
    "Ferrero Rocher",
    "ferrero-rocher-1.jpg"
  ],
  [
    "Ferrero Rocher",
    "ferrero-rocher-2.jpg"
  ],
  [
    "Ninho com Nutella",
    "ninho-com-nutella-1.jpg"
  ],
  [
    "Ninho com Nutella",
    "ninho-com-nutella-2.jpg"
  ]
];

export const normalize = value => String(value ?? '').normalize('NFD')
  .replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export const money = value => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const available = product => !product.previewOnly && product.preco != null && product.estoque !== 0;

const staticPhotos = new Set(Object.values(photos).flat());
const byOriginalName = new Map(Object.entries(photos).map(([name, files]) => [normalize(name), files]));

const search = document.getElementById('sweetSearch');
const clear = document.getElementById('clearSweetSearch');
const status = document.getElementById('catalog-status');
const empty = document.getElementById('searchEmpty');
const panetones = document.getElementById('grid');
const doces = document.getElementById('other-products');

let pending, signature;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const reveal = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    if (!motion.matches) entry.target.dataset.revealed = '';
    reveal.unobserve(entry.target);
  }
}, { threshold: .15 });

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function productPhotos(product) {
  const originalFiles = byOriginalName.get(normalize(product.nome)) || [];
  const fallback = originalFiles.map(file => '/vitrine/' + file);
  const sources = (product.dolci_imagens_produtos || []).flatMap(image => {
    try {
      const url = new URL(image.url);
      if (url.protocol !== 'https:') return [];
      const file = url.pathname.split('/').at(-1);
      const storeRepo = url.hostname === 'raw.githubusercontent.com'
        && url.pathname.toLowerCase().startsWith('/vggochi/dolci-gochi/');
      if (storeRepo && staticPhotos.has(file)) return [{ uri: '/vitrine/' + file, order: image.ordem, priority: 0 }];
      return [{ uri: url.href, order: image.ordem, priority: storeRepo ? 2 : 1 }];
    } catch {
      return [];
    }
  });
  sources.sort((a, b) => a.order - b.order || a.priority - b.priority);
  return [...new Set([...sources.map(source => source.uri), ...fallback])];
}

export function productWeight(product) {
  return product.peso_volume?.replace(/(\d)\s*(kg|g|ml|l)\b/gi, (_match, value, unit) =>
    value + ' ' + (unit.toLowerCase() === 'ml' ? 'mL' : unit.toLowerCase())
  );
}

function createPhoto(product, sources, { onDetails, favoriteButton }) {
  const frame = element('div', null, 'product-photo');
  const details = element('button', null, 'product-photo-details');
  details.type = 'button';
  details.setAttribute('aria-label', 'Ver detalhes de ' + product.nome);
  details.setAttribute('aria-haspopup', 'dialog');
  details.addEventListener('click', () => onDetails(product));
  const label = element('span', 'Ver detalhes', 'photo-details-label');
  details.append(label);
  frame.append(details, favoriteButton(product));
  if (!sources.length) return frame;
  const photo = element('img');
  photo.loading = 'lazy';
  photo.decoding = 'async';
  photo.width = 600;
  photo.height = 600;
  let index = 0;
  const show = current => {
    photo.src = sources[current];
    photo.alt = current === 0 ? product.nome : product.nome + ' — foto ' + (current + 1);
  };
  const next = element('button', '↻', 'photo-toggle');
  next.type = 'button';
  next.hidden = sources.length < 2;
  next.setAttribute('aria-label', 'Próxima foto de ' + product.nome);
  next.addEventListener('click', () => {
    index = (index + 1) % sources.length;
    show(index);
  });
  photo.addEventListener('error', () => {
    const failed = sources.indexOf(photo.getAttribute('src'));
    if (failed !== -1) sources.splice(failed, 1);
    next.hidden = sources.length < 2;
    index = 0;
    if (sources.length) show(index);
    else photo.hidden = true;
  });
  frame.addEventListener('pointerenter', event => {
    if (sources.length > 1 && event.pointerType === 'mouse' && index === 0 && !motion.matches) show(1);
  });
  frame.addEventListener('pointerleave', () => { if (sources.length) show(index); });
  show(index);
  details.prepend(photo);
  frame.append(next);
  return frame;
}

function card(product, actions) {
  const article = element('article', null, 'prod');
  article.dataset.liveProduct = product.id;
  article.dataset.search = normalize([product.nome, product.descricao, product.dolci_categorias?.nome].join(' '));
  const body = element('div', null, 'product-body');
  body.append(element('h4', product.nome));
  if (product.descricao) body.append(element('p', product.descricao));
  const details = element('div', null, 'product-end');
  details.append(element('span', product.preco == null ? 'Preço sob consulta' : money(product.preco), 'product-price'));
  const weight = productWeight(product);
  if (weight) details.append(element('span', weight, 'product-weight'));
  const label = product.previewOnly
    ? 'Aguardando confirmação'
    : available(product) ? 'Adicionar ao carrinho' : 'Indisponível para encomenda';
  const button = element('button', label, 'btn btn-outline add-cart');
  button.type = 'button';
  button.disabled = !available(product);
  let feedbackTimeout;
  button.addEventListener('click', () => {
    if (!actions.onAdd(product)) return;
    button.textContent = 'Adicionado ✓';
    button.dataset.added = '';
    clearTimeout(feedbackTimeout);
    feedbackTimeout = setTimeout(() => {
      delete button.dataset.added;
      button.textContent = label;
    }, 1300);
  });
  body.append(details, button);
  article.append(createPhoto(product, productPhotos(product), actions), body);
  reveal.observe(article);
  return article;
}

function filter() {
  const query = normalize(search.value);
  let count = 0;
  for (const grid of [panetones, doces]) {
    let visible = 0;
    for (const item of grid.children) {
      item.hidden = !item.dataset.search.includes(query);
      if (!item.hidden) visible++;
    }
    grid.closest('.catalog-group').hidden = visible === 0;
    count += visible;
  }
  clear.hidden = !search.value;
  empty.hidden = count > 0 || !query || !signature;
}

export async function getProducts() {
  if (!pending) pending = storefrontFetch('/api/produtos', { cache: 'no-store' }).then(async response => {
    if (!response.ok) throw Error('Não foi possível consultar o cardápio. Tente novamente em instantes.');
    return response.json();
  }).finally(() => { pending = undefined; });
  return pending;
}

export function mountCatalog(actions) {
  let retries = 0, retryTimer;
  const render = (products) => {
    const next = JSON.stringify(products);
    if (next === signature) return;
    for (const product of [...panetones.children, ...doces.children]) reveal.unobserve(product);
    const seasonal = [], other = [];
    for (const product of products) {
      const isPanetone = normalize(product.dolci_categorias?.nome) === 'panetones'
        || (!product.dolci_categorias && photos[product.nome]?.length > 1);
      (isPanetone ? seasonal : other).push(card(product, actions));
    }
    panetones.replaceChildren(...seasonal);
    doces.replaceChildren(...other);
    signature = next;
    filter();
    actions.onUpdate(products);
  };

  const refresh = async () => {
    try {
      const products = await getProducts();
      clearTimeout(retryTimer);
      render(products);
      status.textContent = products.length ? '' : 'Nenhum doce está disponível no momento.';
    } catch {
      status.textContent = 'Não foi possível atualizar o cardápio. Tente novamente ou fale com a loja pelo WhatsApp.';
      if (storefrontData && retries < 3 && !document.hidden) {
        retries++;
        clearTimeout(retryTimer);
        retryTimer = setTimeout(refresh, 8000);
      }
    }
  };

  search.addEventListener('input', filter);
  clear.addEventListener('click', () => {
    search.value = '';
    filter();
    search.focus();
  });
  for (const link of document.querySelectorAll('[href="#panetones"], [href="#doces"]')) {
    link.addEventListener('click', () => {
      if (!search.value) return;
      search.value = '';
      filter();
    });
  }
  if (storefrontData?.catalog.length) {
    render(storefrontData.catalog.map(product => ({ ...product, previewOnly: true })));
    status.textContent = 'Confirmando preços e disponibilidade…';
  } else {
    filter();
  }
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}
