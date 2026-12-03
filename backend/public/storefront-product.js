import { available, element, money, normalize, photos, productPhotos, productWeight } from './storefront-catalog.js';
import { addToCart, buyProduct } from './storefront-order.js';

const favoritesKey = 'dolci-favorites-v1';
const details = document.getElementById('product-dialog');
const productClose = document.getElementById('product-close');
const favorites = document.getElementById('favorites-dialog');
const favoritesOpen = document.getElementById('favoritesFab');
const favoritesClose = document.getElementById('favorites-close');
const favoritesList = document.getElementById('favorites-list');
const favoritesEmpty = document.getElementById('favorites-empty');
const favoritesCount = document.getElementById('favoritesCount');
const preview = document.getElementById('product-image');
const noImage = document.getElementById('product-no-image');
const thumbnails = document.getElementById('product-thumbnails');
const buy = document.getElementById('product-buy');
const add = document.getElementById('product-add');
const favorite = document.getElementById('product-favorite');
const favoriteLabel = document.getElementById('product-favorite-label');
const feedback = document.getElementById('product-feedback');
const angles = new Map(Object.values(photos).filter(images => images.length === 2)
  .flatMap(([whole, cut]) => [[whole, 'Inteiro'], [cut, 'Cortado']]));

let products, currentProduct, detailOpener;
let gallery = [], photoIndex = 0;
let favoriteIds = readFavorites();

function readFavorites() {
  try {
    const ids = JSON.parse(localStorage.getItem(favoritesKey) || '[]');
    if (Array.isArray(ids)) return new Set(ids.filter(id => typeof id === 'string'));
  } catch {}
  return new Set();
}

function updateFavoriteButton(button, id, name) {
  const saved = favoriteIds.has(id);
  button.setAttribute('aria-pressed', String(saved));
  button.setAttribute('aria-label', saved ? 'Remover ' + name + ' dos favoritos' : 'Favoritar ' + name);
  if (button === favorite) favoriteLabel.textContent = saved ? 'Nos favoritos' : 'Favoritar';
}

function syncFavoriteButtons() {
  for (const button of document.querySelectorAll('[data-favorite-id]')) {
    updateFavoriteButton(button, button.dataset.favoriteId, button.dataset.productName);
  }
  if (currentProduct) updateFavoriteButton(favorite, currentProduct.id, currentProduct.nome);
}

function toggleFavorite(product) {
  if (favoriteIds.has(product.id)) favoriteIds.delete(product.id);
  else favoriteIds.add(product.id);
  try { localStorage.setItem(favoritesKey, JSON.stringify([...favoriteIds])); } catch {}
  syncFavoriteButtons();
  renderFavorites();
}

export function favoriteButton(product) {
  const button = element('button', null, 'favorite-toggle');
  const heart = element('span', null, 'heart-icon');
  heart.setAttribute('aria-hidden', 'true');
  button.type = 'button';
  button.dataset.favoriteId = product.id;
  button.dataset.productName = product.nome;
  button.append(heart);
  updateFavoriteButton(button, product.id, product.nome);
  button.addEventListener('click', () => toggleFavorite(product));
  return button;
}

function favoriteRow(product) {
  const row = element('li', null, 'favorite-row');
  const link = element('button', null, 'favorite-product');
  link.type = 'button';
  link.dataset.favoriteDetails = product.id;
  link.setAttribute('aria-haspopup', 'dialog');
  link.setAttribute('aria-label', 'Ver detalhes de ' + product.nome);
  const picture = element('span', null, 'favorite-thumb');
  const [source] = productPhotos(product);
  if (source) {
    const image = element('img');
    image.alt = '';
    image.width = image.height = 56;
    image.loading = 'lazy';
    image.src = source;
    image.addEventListener('error', () => image.remove(), { once: true });
    picture.append(image);
  }
  const text = element('span', null, 'favorite-product-copy');
  text.append(element('strong', product.nome), element('span', product.preco == null ? 'Preço sob consulta' : money(product.preco)));
  link.append(picture, text);
  link.addEventListener('click', () => openProduct(product));
  row.append(link, favoriteButton(product));
  return row;
}

function renderFavorites() {
  const visible = products ? [...favoriteIds].map(id => products.get(id)).filter(Boolean) : [];
  const count = products ? visible.length : favoriteIds.size;
  favoritesCount.textContent = count;
  favoritesCount.hidden = count === 0;
  favoritesOpen.setAttribute('aria-label', count ? 'Favoritos (' + count + ')' : 'Favoritos');
  if (!favorites.open) return;

  const active = document.activeElement;
  const focused = favoritesList.contains(active);
  const oldId = focused && (active.dataset.favoriteId || active.dataset.favoriteDetails);
  favoritesList.replaceChildren(...visible.map(favoriteRow));
  favoritesEmpty.hidden = visible.length > 0;
  if (visible.length === 0) {
    favoritesEmpty.textContent = favoriteIds.size
      ? (products ? 'Nenhum dos seus favoritos está no cardápio agora.' : 'Seus favoritos aparecem assim que o cardápio carrega.')
      : 'Toque no coração de um produto para salvá-lo aqui.';
  }
  if (focused) {
    const replacement = [...favoritesList.querySelectorAll('button')].find(button =>
      oldId && (active.dataset.favoriteId ? button.dataset.favoriteId : button.dataset.favoriteDetails) === oldId
    );
    (replacement || favoritesList.querySelector('button') || favoritesClose).focus();
  }
}

function photoAngle(source) {
  const slug = new URL(source, location.origin).pathname.split('/').at(-1);
  if (source.startsWith('/vitrine/') && angles.has(slug)) return angles.get(slug);
  const name = normalize(decodeURIComponent(slug));
  if (/\b(?:sem corte|inteir[oa])\b/.test(name)) return 'Inteiro';
  if (/\b(?:corte|cortad[oa])\b/.test(name)) return 'Cortado';
}

function makeGallery(product) {
  const named = new Map();
  const other = [];
  for (const source of productPhotos(product)) {
    let angle;
    try { angle = photoAngle(source); } catch {}
    if (!angle) other.push(source);
    else if (!named.has(angle) || source.startsWith('/vitrine/')) named.set(angle, source);
  }
  const views = ['Inteiro', 'Cortado'].filter(label => named.has(label)).map(label => ({ source: named.get(label), label }));
  return [...views, ...other.map((source, index) => ({ source, label: 'Foto ' + (views.length + index + 1) }))];
}

function showPhoto(index) {
  photoIndex = index;
  const photo = gallery[index];
  preview.hidden = !photo;
  noImage.hidden = Boolean(photo);
  if (photo) {
    preview.alt = currentProduct.nome + ' — ' + photo.label.toLocaleLowerCase('pt-BR');
    preview.src = photo.source;
  } else {
    preview.removeAttribute('src');
  }
  for (const [i, button] of [...thumbnails.children].entries()) {
    button.setAttribute('aria-pressed', String(i === index));
  }
}

function renderGallery(index = 0) {
  thumbnails.replaceChildren(...gallery.map((photo, i) => {
    const button = element('button', null, 'product-thumbnail');
    button.type = 'button';
    const image = element('img');
    image.alt = '';
    image.width = 56;
    image.height = 48;
    image.loading = 'lazy';
    image.src = photo.source;
    image.addEventListener('error', () => { image.hidden = true; }, { once: true });
    button.append(image, element('span', photo.label));
    button.addEventListener('click', () => showPhoto(i));
    return button;
  }));
  thumbnails.hidden = gallery.length <= 1;
  showPhoto(index);
}

function fillProduct(product, canPurchase) {
  document.getElementById('product-title').textContent = product.nome;
  const category = document.getElementById('product-category');
  category.textContent = product.dolci_categorias?.nome || '';
  category.hidden = !category.textContent;
  const description = document.getElementById('product-description');
  description.textContent = product.descricao || '';
  description.hidden = !description.textContent;
  document.getElementById('product-price').textContent = product.preco == null ? 'Preço sob consulta' : money(product.preco);
  const weight = document.getElementById('product-weight');
  weight.textContent = productWeight(product) || '';
  weight.hidden = !weight.textContent;
  buy.disabled = add.disabled = !canPurchase;
  feedback.textContent = canPurchase ? '' : 'Indisponível para encomenda no momento.';
  updateFavoriteButton(favorite, product.id, product.nome);
}

export function openProduct(product) {
  detailOpener = document.activeElement;
  currentProduct = product;
  gallery = makeGallery(product);
  fillProduct(product, available(product));
  renderGallery();
  details.showModal();
}

export function updateProducts(catalog) {
  products = new Map(catalog.map(product => [product.id, product]));
  renderFavorites();
  if (!details.open) return;
  const latest = products.get(currentProduct.id);
  if (latest) currentProduct = latest;
  fillProduct(currentProduct, Boolean(latest && available(latest)));
  if (latest) {
    const updated = makeGallery(latest);
    if (JSON.stringify(updated) !== JSON.stringify(gallery)) {
      const active = gallery[photoIndex]?.source;
      gallery = updated;
      renderGallery(Math.max(0, gallery.findIndex(photo => photo.source === active)));
    }
  }
}

preview.addEventListener('error', () => {
  if (gallery[photoIndex]?.source !== preview.getAttribute('src')) return;
  gallery.splice(photoIndex, 1);
  renderGallery(Math.max(0, Math.min(photoIndex, gallery.length - 1)));
});

thumbnails.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || gallery.length <= 1) return;
  event.preventDefault();
  const direction = event.key === 'ArrowLeft' ? -1 : 1;
  const index = (photoIndex + direction + gallery.length) % gallery.length;
  showPhoto(index);
  thumbnails.children[index].focus();
});

add.addEventListener('click', () => {
  if (add.disabled || !currentProduct) return;
  const added = addToCart(currentProduct, { showCart: false });
  feedback.textContent = added ? 'Produto adicionado ao carrinho.' : 'O carrinho já contém o limite de unidades deste produto.';
});
buy.addEventListener('click', () => {
  if (!buy.disabled && currentProduct) buyProduct(currentProduct);
});
favorite.addEventListener('click', () => {
  if (currentProduct) toggleFavorite(currentProduct);
});
productClose.addEventListener('click', () => details.close());
details.addEventListener('close', () => {
  if (detailOpener?.isConnected) detailOpener.focus();
  else if (favorites.open) favoritesClose.focus();
});

favoritesOpen.addEventListener('click', () => {
  favorites.showModal();
  renderFavorites();
});
favoritesClose.addEventListener('click', () => favorites.close());
for (const dialog of [details, favorites]) {
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
}

addEventListener('storage', event => {
  if (event.key !== favoritesKey && event.key !== null) return;
  favoriteIds = readFavorites();
  syncFavoriteButtons();
  renderFavorites();
});
renderFavorites();
