import { renderCatalog, installProductForm } from './admin-catalog.js';

const $ = id => document.getElementById(id);
const setNotice = value => { $('notice').textContent = value; };
const make = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format();
const showDate = value => value.split('-').reverse().join('/');
const showTime = value => new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const brl = value => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const statusLabels = {
  aguardando_confirmacao: 'Aguardando confirmação', confirmado: 'Confirmado',
  em_producao: 'Em produção', pronto: 'Pronto', saiu_para_entrega: 'Saiu para entrega',
  concluido: 'Concluído', cancelado: 'Cancelado'
};
const paymentLabels = { pendente: 'Pendente', pago: 'Pago', estornado: 'Estornado' };
const metricLabels = {
  produtos: 'Produtos', ativos: 'Produtos visíveis', sem_preco: 'Produtos sem preço',
  pedidos: 'Encomendas', aguardando: 'Aguardando confirmação'
};
const monthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
let token = '', expires, realtime, poll, connected = false, unread, countPending;
let month, days = [], selected, page = 1, orderRequest = 0, agendaRequest = 0;
let audio, sound = false, soundAt = 0;
const seen = new Set();

async function api(path, { method = 'GET', body, download = false } = {}) {
  const current = token;
  const headers = new Headers(current ? { Authorization: 'Bearer ' + current } : {});
  if (body instanceof Blob) headers.set('Content-Type', body.type);
  else if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await fetch('/api/' + path, {
    method, headers, cache: 'no-store',
    body: body instanceof Blob || body === undefined ? body : JSON.stringify(body)
  });
  if (current !== token) throw Error('Sessão encerrada.');
  if (current && [401, 403].includes(response.status)) {
    logout();
    throw Error('Sessão encerrada. Entre novamente.');
  }
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw Error(error.erro || 'Não foi possível concluir a operação (' + response.status + ').');
  }
  return download ? response.blob() : response.json();
}

function logout() {
  token = '';
  clearTimeout(expires);
  clearInterval(poll);
  realtime?.removeAllChannels();
  realtime = undefined;
  connected = false;
  unread = undefined;
  countPending = undefined;
  seen.clear();
  days = [];
  selected = undefined;
  page = 1;
  orderRequest++;
  agendaRequest++;
  $('panel').hidden = $('header-actions').hidden = $('pagination').hidden = true;
  $('login').hidden = false;
  $('new-count').textContent = '0';
  for (const id of ['metrics', 'products', 'orders', 'calendar', 'new-announcement', 'notice']) $(id).replaceChildren();
  for (const id of ['auth', 'availability', 'backup', 'order-filters', 'create']) $(id).reset();
  $('theme').elements.natal.disabled = $('theme').querySelector('button').disabled = true;
}

function withForm(form, feedback, action) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button:not([type="button"])');
    button.disabled = true;
    feedback('');
    try {
      await action(new FormData(form));
    } catch (error) {
      feedback(error.message);
    } finally {
      button.disabled = false;
    }
  });
}

function input(form, label, name, value, type) {
  const control = make('input');
  control.type = type;
  control.name = name;
  if (type === 'checkbox') control.checked = Boolean(value);
  else control.value = value ?? '';
  const wrapper = make('label', label);
  wrapper.append(control);
  form.append(wrapper);
  return control;
}

function choices(select, labels) {
  for (const [value, label] of Object.entries(labels)) {
    const option = make('option', label);
    option.value = value;
    select.append(option);
  }
}

async function metrics() {
  const data = await api('admin/dashboard');
  $('metrics').replaceChildren(...Object.entries(data).map(([key, value]) => {
    const card = make('article');
    card.append(make('h3', metricLabels[key]), make('strong', value));
    return card;
  }));
}

function applyTheme(natal) {
  $('theme').elements.natal.checked = natal;
  $('theme').elements.natal.disabled = $('theme').querySelector('button').disabled = false;
  document.body.dataset.natal = natal ? 'on' : 'off';
}

async function theme() {
  applyTheme((await api('tema')).natal);
}

async function catalog() {
  const [products, categories] = await Promise.all([api('admin/produtos'), api('admin/categorias')]);
  renderCatalog(products, categories, { $, api, make, input, withForm, reload: catalog });
}

function renderAvailability() {
  const day = days.find(item => item.data === selected);
  const form = $('availability');
  $('agenda-feedback').textContent = '';
  form.hidden = !day || day.data < today();
  $('agenda-heading').textContent = day ? 'Disponibilidade em ' + showDate(day.data) : 'Disponibilidade';
  $('agenda-description').textContent = day
    ? day.pedidos + ' encomenda(s) agendada(s).' + (form.hidden ? ' Data anterior a hoje.' : '')
    : 'Selecione uma data no calendário.';
  if (day) {
    form.elements.disponivel.checked = day.disponivel;
    form.elements.limite_pedidos.value = day.limite_pedidos ?? '';
  }
}

async function calendar() {
  const current = ++agendaRequest;
  const entries = await api('admin/agenda?mes=' + month);
  if (current !== agendaRequest) return;
  days = entries;
  const first = new Date(month + '-01T00:00:00Z');
  $('month-label').textContent = monthFormatter.format(first);
  const grid = $('calendar');
  grid.replaceChildren(...['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(name => make('span', name, 'weekday')));
  for (let i = 0; i < first.getUTCDay(); i++) grid.append(make('span'));
  for (const day of days) {
    const full = day.limite_pedidos !== null && day.pedidos >= day.limite_pedidos;
    const unavailable = !day.disponivel || full;
    const button = make('button', Number(day.data.slice(-2)), 'calendar-day');
    button.type = 'button';
    button.dataset.day = day.data;
    button.classList.toggle('unavailable', unavailable);
    button.classList.toggle('is-today', day.data === today());
    const label = !day.disponivel ? 'Bloqueado' : full ? 'Sem vagas' : 'Disponível';
    button.setAttribute('aria-label', showDate(day.data) + ', ' + day.pedidos + ' encomenda(s), ' + label);
    button.setAttribute('aria-pressed', String(day.data === selected));
    button.append(make('span', day.pedidos || (unavailable ? '×' : ''), 'day-count'));
    button.addEventListener('click', () => {
      selected = day.data;
      page = 1;
      syncDateFilter();
      grid.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      renderAvailability();
      openOrders().catch(error => setNotice(error.message));
    });
    grid.append(button);
  }
  renderAvailability();
}

function syncDateFilter() {
  const filter = $('order-filters').elements.data;
  filter.querySelector('[data-selected]')?.remove();
  if (selected) {
    const option = make('option', showDate(selected));
    option.value = selected;
    option.dataset.selected = 'true';
    filter.append(option);
  }
  filter.value = selected || '';
}

function changeMonth(offset) {
  const date = new Date(month + '-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + offset);
  const next = date.toISOString().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(next) || next < '1001-01' || next > '9998-12') return;
  month = next;
  if (selected) {
    selected = undefined;
    page = 1;
    syncDateFilter();
    openOrders().catch(error => setNotice(error.message));
  }
  calendar().catch(error => setNotice(error.message));
}

function displayOrder(order, opened) {
  const card = make('article');
  card.dataset.order = order.id;
  const fresh = !order.visualizado_em && order.status !== 'cancelado';
  card.append(
    make('h3', '#' + order.codigo + ' · ' + order.nome_cliente),
    make('p', (statusLabels[order.status] || order.status) + ' · ' + brl(order.subtotal), 'subtle'),
    make('p', order.data_desejada ? showDate(order.data_desejada) + (order.horario_desejado ? ' às ' + order.horario_desejado.slice(0, 5) : '') : 'Data a combinar', 'subtle')
  );
  const badge = make('span', 'Nova encomenda', 'order-new');
  if (fresh) card.append(badge);
  const details = make('details');
  details.open = opened;
  details.append(make('summary', 'Ver detalhes e editar'));
  details.append(
    make('p', 'Registrada em ' + showTime(order.criado_em)),
    make('p', 'Telefone: ' + (order.telefone || 'Não informado')),
    make('p', 'Recebimento: ' + (order.recebimento === 'entrega' ? 'Entrega' : 'Retirada')),
    make('p', 'Pagamento preferido: ' + (order.preferencia_pagamento || 'A combinar').replaceAll('_', ' ')),
    make('p', 'Observações: ' + (order.observacoes || 'Nenhuma'))
  );
  if (order.endereco && typeof order.endereco === 'object') {
    const address = ['rua', 'numero', 'bairro', 'cidade', 'uf', 'cep', 'complemento', 'referencia']
      .map(key => order.endereco[key]).filter(Boolean).join(', ');
    details.append(make('p', address));
  }
  const items = make('ul');
  for (const item of order.dolci_itens_pedido || []) {
    const extra = [...Object.values(item.especificacoes || {}).filter(Boolean), item.observacoes].filter(Boolean);
    items.append(make('li', item.quantidade + ' × ' + item.nome_produto + ' · ' + brl(item.subtotal)
      + (extra.length ? ' · ' + extra.join(' / ') : '')));
  }
  details.append(items);

  const history = [...(order.dolci_historico_status || [])].sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  if (history.length) {
    const historyDetails = make('details');
    historyDetails.append(make('summary', 'Histórico de status'));
    const list = make('ol', null, 'history');
    for (const entry of history) list.append(make('li', showTime(entry.criado_em) + ' · ' + (statusLabels[entry.status] || entry.status)));
    historyDetails.append(list);
    details.append(historyDetails);
  }

  const form = make('form');
  for (const [label, name, options] of [
    ['Status da encomenda', 'status', statusLabels], ['Pagamento', 'pagamento_status', paymentLabels]
  ]) {
    const wrapper = make('label', label);
    const select = make('select');
    select.name = name;
    choices(select, options);
    select.value = order[name];
    wrapper.append(select);
    form.append(wrapper);
  }
  input(form, 'Data agendada', 'data_desejada', order.data_desejada, 'date');
  input(form, 'Horário', 'horario_desejado', order.horario_desejado?.slice(0, 5), 'time');
  const fee = input(form, 'Taxa de entrega', 'taxa_entrega', order.taxa_entrega, 'number');
  fee.min = '0';
  fee.max = '99999';
  fee.step = '.01';
  const feedback = make('p');
  feedback.setAttribute('role', 'status');
  form.append(make('button', 'Salvar encomenda'), feedback);
  withForm(form, message => { feedback.textContent = message; }, async data => {
    const changes = {};
    for (const key of ['status', 'pagamento_status', 'data_desejada', 'horario_desejado', 'taxa_entrega']) {
      const value = data.get(key) || null;
      const original = key === 'horario_desejado' ? order[key]?.slice(0, 5) ?? null : order[key];
      if ((original === null ? null : String(original)) !== value) changes[key] = key === 'taxa_entrega' && value !== null ? Number(value) : value;
    }
    if (changes.data_desejada === null) {
      changes.horario_desejado = null;
    } else if (changes.horario_desejado && !data.get('data_desejada')) {
      throw Error('Informe a data do horário.');
    }
    if (!Object.keys(changes).length) {
      feedback.textContent = 'Nenhuma alteração.';
      return;
    }
    const saved = await api('admin/pedidos/' + order.id, { method: 'PATCH', body: changes });
    Object.assign(order, saved);
    feedback.textContent = 'Encomenda atualizada.';
    await openOrders({ keepOpen: true, message: 'Encomenda atualizada.' });
    await Promise.all([calendar(), metrics()]);
  });
  details.append(form);
  let marking = false;
  details.addEventListener('toggle', async () => {
    if (!details.open || !badge.isConnected || marking) return;
    marking = true;
    try {
      await api('admin/pedidos/' + order.id + '/visualizado', { method: 'PUT' });
      badge.remove();
      updateCount().catch(() => {});
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      marking = false;
    }
  });
  card.append(details);
  return card;
}

async function openOrders({ keepOpen = false, message = '' } = {}) {
  const current = ++orderRequest;
  const query = new URLSearchParams(new FormData($('order-filters')));
  query.set('pagina', page);
  const data = await api('admin/pedidos?' + query);
  if (current !== orderRequest) return;
  const pages = Math.max(1, Math.ceil(data.total / data.por_pagina));
  if (page > pages) {
    page = pages;
    return openOrders({ keepOpen, message });
  }
  const opened = keepOpen ? new Set([...$('orders').children].filter(card => card.querySelector('details')?.open).map(card => card.dataset.order)) : new Set();
  $('orders').replaceChildren(...data.pedidos.map(order => displayOrder(order, opened.has(order.id))));
  $('order-summary').textContent = (message ? message + ' ' : '') + (data.total ? data.total + ' encomenda(s).' : 'Nenhuma encomenda neste filtro.');
  $('pagination').hidden = pages <= 1;
  $('page-label').textContent = 'Página ' + page + ' de ' + pages;
  $('previous-page').disabled = page <= 1;
  $('next-page').disabled = page >= pages;
}

function chime() {
  if (!sound || audio?.state !== 'running' || Date.now() - soundAt < 600) return;
  soundAt = Date.now();
  for (const [index, frequency] of [523.25, 659.25, 783.99].entries()) {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const time = audio.currentTime + index * .12;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(.001, time);
    gain.gain.exponentialRampToValueAtTime(.18, time + .035);
    gain.gain.exponentialRampToValueAtTime(.001, time + .24);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(time);
    oscillator.stop(time + .25);
  }
}

function updateCount({ audible = false } = {}) {
  if (countPending) {
    return countPending.catch(() => {}).then(() => {
      if (token) return updateCount({ audible });
    });
  }
  const request = api('admin/pedidos/novos').then(({ total }) => {
    if (audible && unread !== undefined && total > unread) chime();
    unread = total;
    $('new-count').textContent = total;
  }).finally(() => {
    if (countPending === request) countPending = undefined;
  });
  countPending = request;
  return request;
}

function connect(config) {
  const reconcile = (audible = false) => updateCount({ audible }).catch(() => {});
  $('live-status').textContent = 'Conectando aos avisos de encomendas…';
  if (config && window.supabase) {
    try {
      realtime = window.supabase.createClient(config.url, config.key, {
        accessToken: async () => token || null, auth: { persistSession: false }
      });
      const session = realtime;
      const table = { schema: 'public', table: 'dolci_pedidos' };
      session.channel('dolci-encomendas')
        .on('postgres_changes', { ...table, event: 'INSERT' }, payload => {
          if (session !== realtime || seen.has(payload.new.id)) return;
          if (seen.size >= 1000) seen.delete(seen.values().next().value);
          seen.add(payload.new.id);
          $('new-announcement').textContent = 'Nova encomenda número ' + payload.new.codigo;
          chime();
          reconcile();
        })
        .on('postgres_changes', { ...table, event: 'UPDATE' }, () => reconcile())
        .subscribe(state => {
          if (session !== realtime) return;
          connected = state === 'SUBSCRIBED';
          $('live-status').textContent = connected ? 'Avisos em tempo real ativos.' : 'Avisos atualizados a cada 20 segundos.';
          reconcile(true);
        });
    } catch {
      $('live-status').textContent = 'Avisos atualizados a cada 20 segundos.';
    }
  } else {
    $('live-status').textContent = 'Avisos atualizados a cada 20 segundos.';
  }
  poll = setInterval(() => reconcile(!connected), 20000);
  reconcile();
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = make('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function load() {
  return Promise.all([metrics(), catalog(), openOrders(), calendar(), theme(), updateCount()]);
}

withForm($('auth'), setNotice, async data => {
  const result = await api('auth/login', { method: 'POST', body: Object.fromEntries(data) });
  token = result.access_token;
  expires = setTimeout(() => { logout(); setNotice('Sessão expirada. Entre novamente.'); }, result.expires_in * 1000);
  $('auth').reset();
  $('login').hidden = true;
  $('panel').hidden = $('header-actions').hidden = false;
  const now = today();
  month = now.slice(0, 7);
  $('report').elements.inicio.value = month + '-01';
  $('report').elements.fim.value = now;
  connect(result.realtime);
  await load();
});
$('logout').addEventListener('click', logout);
$('refresh').addEventListener('click', () => load().catch(error => setNotice(error.message)));
$('previous-month').addEventListener('click', () => changeMonth(-1));
$('next-month').addEventListener('click', () => changeMonth(1));
$('previous-page').addEventListener('click', () => { page--; openOrders().catch(error => setNotice(error.message)); });
$('next-page').addEventListener('click', () => { page++; openOrders().catch(error => setNotice(error.message)); });
choices($('order-filters').elements.status, statusLabels);
$('order-filters').addEventListener('change', () => {
  if ($('order-filters').elements.data.value !== selected && selected) {
    selected = undefined;
    $('calendar').querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
    renderAvailability();
  }
  page = 1;
  openOrders().catch(error => setNotice(error.message));
});
$('new-orders').addEventListener('click', () => {
  selected = undefined;
  syncDateFilter();
  $('calendar').querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
  renderAvailability();
  const filter = $('order-filters');
  filter.elements.status.value = '';
  filter.elements.novos.checked = true;
  page = 1;
  $('requests').scrollIntoView();
  openOrders().catch(error => setNotice(error.message));
});
$('sound').addEventListener('click', async () => {
  try {
    audio ||= new AudioContext();
    if (!sound) await audio.resume();
    sound = !sound;
    $('sound').setAttribute('aria-pressed', String(sound));
    $('sound').textContent = sound ? 'Silenciar' : 'Ativar som';
  } catch {
    setNotice('Não foi possível ativar o som neste navegador.');
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && token) updateCount({ audible: !connected }).catch(() => {});
});

withForm($('availability'), message => { $('agenda-feedback').textContent = message; }, async data => {
  await api('admin/agenda/' + selected, {
    method: 'PUT',
    body: { disponivel: data.has('disponivel'), limite_pedidos: Number(data.get('limite_pedidos')) || null }
  });
  await calendar();
  $('agenda-feedback').textContent = 'Disponibilidade atualizada.';
});
withForm($('report'), message => { $('report-feedback').textContent = message; }, async data => {
  const query = new URLSearchParams(data);
  const pdf = await api('admin/relatorio/vendas.pdf?' + query, { download: true });
  download(pdf, 'dolci-gochi-vendas-' + data.get('inicio') + '-' + data.get('fim') + '.pdf');
  $('report-feedback').textContent = 'Relatório gerado.';
});
withForm($('theme'), message => { $('theme-feedback').textContent = message; }, async data => {
  const result = await api('admin/tema', { method: 'PUT', body: { natal: data.has('natal') } });
  applyTheme(result.natal);
  $('theme-feedback').textContent = 'Tema atualizado na loja.';
});
withForm($('backup'), message => { $('backup-feedback').textContent = message; }, async data => {
  const senha = data.get('senha');
  if (senha !== data.get('confirmacao')) throw Error('As senhas precisam ser iguais.');
  const file = await api('admin/backup', { method: 'POST', body: { senha }, download: true });
  download(file, 'dolci-gochi-' + today() + '.dolcibak');
  $('backup').reset();
  $('backup-feedback').textContent = 'Backup criptografado gerado.';
});
installProductForm({ $, make, api, withForm, reload: catalog });
