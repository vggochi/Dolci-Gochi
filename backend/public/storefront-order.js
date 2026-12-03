import { storefrontFetch } from './storefront-api.js';
import { available, element, getProducts, money, normalize } from './storefront-catalog.js';

const storageKey = 'dolci-cart-v2';
const cartPanel = document.getElementById('cartPanel');
const cartButton = document.getElementById('cartFab');
const cartClose = document.getElementById('cartClose');
const cartItems = document.getElementById('cartItems');
const cartTotal = document.getElementById('cartTotal');
const cartCount = document.getElementById('cartCount');
const checkout = document.getElementById('cartCheckout');
const dialog = document.getElementById('order-dialog');
const form = document.getElementById('orderForm');
const orderStatus = document.getElementById('orderStatus');
const orderProduct = document.getElementById('order-product');
const orderClose = document.getElementById('cancelOrder');
const submit = form.querySelector('button[type="submit"]');
let unavailableDays = new Set();
let orderOpen = 0;
let sending = false;
let directProduct;

function readCart() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return Object.entries(data).filter(([, item]) => Number.isInteger(item?.qty) && item.qty > 0)
      .map(([name, item]) => ({ name, ...item, qty: Math.min(item.qty, 100) }));
  } catch {
    return [];
  }
}

let cart = readCart();

function storeCart() {
  const data = Object.fromEntries(cart.map(({ name, id, price, qty }) => [name, { id, price, qty }]));
  try { localStorage.setItem(storageKey, JSON.stringify(data)); } catch {}
}

function toggleCart(open) {
  cartPanel.hidden = !open;
  cartButton.setAttribute('aria-expanded', String(open));
}

function qtyButton(content, label, action) {
  const button = element('button', content, 'qty-button');
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.addEventListener('click', action);
  return button;
}

function updateQuantity(item, quantity) {
  const focused = cartItems.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
  item.qty = Math.min(quantity, 100);
  cart = cart.filter(row => row.qty > 0);
  storeCart();
  renderCart();
  if (focused) {
    const replacement = [...cartItems.querySelectorAll('button')].find(button =>
      !button.disabled && button.getAttribute('aria-label') === focused
    );
    (replacement || cartItems.querySelector('button') || cartClose).focus();
  }
}

function cartRow(item) {
  const row = element('div', null, 'cart-row');
  const group = element('div', null, 'cart-qty');
  const minus = qtyButton('−', 'Diminuir quantidade de ' + item.name, () => updateQuantity(item, item.qty - 1));
  const plus = qtyButton('+', 'Aumentar quantidade de ' + item.name, () => updateQuantity(item, item.qty + 1));
  plus.disabled = item.qty >= 100;
  const remove = qtyButton('×', 'Remover ' + item.name, () => updateQuantity(item, 0));
  remove.classList.add('cart-remove');
  group.append(minus, element('span', item.qty), plus);
  row.append(element('span', item.name, 'cart-name'), group,
    element('span', item.price == null ? 'Sob consulta' : money(item.price * item.qty), 'cart-line-total'), remove);
  return row;
}

function renderCart() {
  cartItems.replaceChildren(...(cart.length ? cart.map(cartRow) : [element('p', 'Seu carrinho está vazio.', 'cart-empty')]));
  cartCount.textContent = cart.reduce((sum, item) => sum + item.qty, 0);
  cartTotal.textContent = cart.length ? 'Subtotal estimado: ' + money(cart.reduce((sum, item) => sum + item.price * item.qty, 0)) : '';
  if (cart.some(item => item.price == null)) cartTotal.textContent += ' + valores sob consulta';
  checkout.disabled = cart.length === 0;
}

export function addToCart(product, { showCart = true } = {}) {
  if (!available(product)) return false;
  const item = cart.find(row => row.id ? row.id === product.id : normalize(row.name) === normalize(product.nome));
  if (item?.qty >= 100) {
    if (showCart) toggleCart(true);
    return false;
  }
  if (item) {
    item.qty++;
    item.price = Number(product.preco);
    item.id = product.id;
  } else {
    cart.push({ name: product.nome, id: product.id, price: Number(product.preco), qty: 1 });
  }
  storeCart();
  renderCart();
  if (showCart) toggleCart(true);
  return true;
}

function syncAddress() {
  const fieldset = document.getElementById('address');
  fieldset.hidden = fieldset.disabled = form.elements.recebimento.value === 'retirada';
}

function checkDate() {
  const date = form.elements.data_desejada;
  date.required = Boolean(form.elements.horario_desejado.value);
  date.setCustomValidity(unavailableDays.has(date.value) ? 'Não há vagas nesta data. Escolha outro dia.' : '');
}

async function openOrder(product = null) {
  if (dialog.open || sending || (!product && !cart.length)) return;
  directProduct = product;
  orderProduct.hidden = !product;
  orderProduct.textContent = product ? '1 × ' + product.nome + ' · ' + money(product.preco) : '';
  orderClose.setAttribute('aria-label', product ? 'Voltar aos detalhes' : 'Voltar ao carrinho');
  form.reset();
  syncAddress();
  const date = form.elements.data_desejada;
  date.min = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format();
  unavailableDays = new Set();
  checkDate();
  submit.hidden = false;
  orderStatus.textContent = '';
  const opening = ++orderOpen;
  dialog.showModal();

  try {
    const response = await storefrontFetch('/api/agenda', { cache: 'no-store' });
    if (!response.ok) return;
    const days = await response.json();
    if (opening !== orderOpen) return;
    unavailableDays = new Set(days.filter(day => !day.disponivel).map(day => day.data));
    checkDate();
  } catch {
    // O servidor confere a disponibilidade ao registrar a encomenda.
  }
}

export function buyProduct(product) {
  if (available(product)) return openOrder(product);
}

async function findCep() {
  const button = document.getElementById('lookup');
  const cep = form.elements.cep;
  if (!cep.reportValidity()) return;
  button.disabled = true;
  orderStatus.textContent = '';
  try {
    const response = await storefrontFetch('/api/cep/' + encodeURIComponent(cep.value));
    if (!response.ok) throw Error();
    const address = await response.json();
    for (const key of ['rua', 'bairro', 'cidade', 'uf']) form.elements[key].value = address[key] || '';
    orderStatus.textContent = 'Confira o endereço e informe o número.';
    form.elements.numero.focus();
  } catch {
    orderStatus.textContent = 'Não foi possível consultar o CEP. Preencha o endereço manualmente.';
  } finally {
    button.disabled = false;
  }
}

async function placeOrder(event) {
  event.preventDefault();
  if (sending) return;
  const productToBuy = directProduct;
  const items = productToBuy
    ? [{ id: productToBuy.id, name: productToBuy.nome, qty: 1 }]
    : cart;
  sending = true;
  submit.disabled = orderClose.disabled = true;
  orderStatus.textContent = 'Registrando a encomenda…';
  try {
    const products = await getProducts();
    const quantities = new Map();
    for (const item of items) {
      const product = products.find(current => item.id === current.id || (!item.id && normalize(item.name) === normalize(current.nome)));
      if (!product || !available(product)) throw Error(item.name + ' está indisponível para encomenda.');
      const quantity = (quantities.get(product.id) || 0) + item.qty;
      if (quantity > 100) throw Error('O limite por encomenda é de 100 unidades por produto.');
      quantities.set(product.id, quantity);
    }
    if (!quantities.size) throw Error('Seu carrinho está vazio.');
    const data = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
    const endereco = data.recebimento === 'entrega'
      ? Object.fromEntries(['cep', 'rua', 'numero', 'bairro', 'cidade', 'uf', 'complemento', 'referencia'].map(key => [key, data[key] || '']))
      : null;
    const response = await storefrontFetch('/api/pedidos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome_cliente: data.nome_cliente, telefone: data.telefone, recebimento: data.recebimento,
        endereco, data_desejada: data.data_desejada || null, horario_desejado: data.horario_desejado || null,
        preferencia_pagamento: data.preferencia_pagamento, observacoes: data.observacoes,
        itens: [...quantities].map(([produto_id, quantidade]) => ({ produto_id, quantidade }))
      })
    });
    const order = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(order.erro || 'Não foi possível registrar a encomenda. Tente novamente.');
    const link = element('a', 'Abrir WhatsApp');
    link.href = order.whatsapp_url;
    link.target = '_blank';
    link.rel = 'noopener';
    orderStatus.textContent = 'Encomenda nº ' + order.codigo + ' registrada. Envie a mensagem para confirmar. ';
    orderStatus.append(link);
    link.focus();
    submit.hidden = true;
    if (!productToBuy) {
      cart = [];
      storeCart();
      renderCart();
      toggleCart(false);
    }
  } catch (error) {
    orderStatus.textContent = error.message;
  } finally {
    sending = false;
    submit.disabled = orderClose.disabled = false;
  }
}

cartButton.addEventListener('click', () => toggleCart(cartPanel.hidden));
cartClose.addEventListener('click', () => {
  toggleCart(false);
  cartButton.focus();
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || cartPanel.hidden || document.querySelector('dialog[open]')) return;
  toggleCart(false);
  cartButton.focus();
});
document.addEventListener('pointerdown', event => {
  if (cartPanel.hidden || document.querySelector('dialog[open]') || event.target.closest('#cartPanel, #cartFab, .add-cart')) return;
  toggleCart(false);
});
checkout.addEventListener('click', () => openOrder());
orderClose.addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', event => { if (sending) event.preventDefault(); });
document.getElementById('lookup').addEventListener('click', findCep);
dialog.addEventListener('close', () => {
  orderOpen++;
  if (cartPanel.hidden && !directProduct) cartButton.focus();
  directProduct = null;
});
form.elements.recebimento.addEventListener('change', syncAddress);
form.elements.data_desejada.addEventListener('change', checkDate);
form.elements.horario_desejado.addEventListener('change', checkDate);
form.addEventListener('submit', placeOrder);
renderCart();
