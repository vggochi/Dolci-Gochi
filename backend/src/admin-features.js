import { pipeline } from 'node:stream/promises';
import { rateLimit } from 'express-rate-limit';
import { businessDate, shiftDate, validDate, validTime } from './dates.js';
import { createSalesPdf } from './report.js';
import { encryptBackup } from './backup.js';

const statuses = [
  'aguardando_confirmacao', 'confirmado', 'em_producao', 'pronto',
  'saiu_para_entrega', 'concluido', 'cancelado'
];
const payments = ['pendente', 'pago', 'estornado'];
const dateUnavailable = 'A data está bloqueada ou sem vagas.';
const badRequest = (res, erro = 'Dados inválidos.') => res.status(400).json({ erro });

export function installDolciFeatures(app, { db, countRows, pageRows, mutate, rpc, uuid, logo }) {
  const theme = async () => (await db('dolci_configuracoes?select=valor&chave=eq.tema_natal'))[0]?.valor !== false;

  app.get('/api/tema', async (_req, res) => {
    res.set('Cache-Control', 'no-cache').json({ natal: await theme() });
  });

  app.get('/api/agenda', async (_req, res) => {
    const inicio = businessDate();
    const days = await rpc('dolci_resumo_agenda', { inicio, fim: shiftDate(inicio, 89) });
    res.json(days.map(day => ({
      data: day.data,
      disponivel: day.disponivel && (day.limite_pedidos == null || day.pedidos < day.limite_pedidos)
    })));
  });

  app.put('/api/admin/tema', async (req, res) => {
    const natal = req.body?.natal;
    if (typeof natal !== 'boolean') return badRequest(res);
    await mutate('dolci_configuracoes?on_conflict=chave', 'POST',
      { chave: 'tema_natal', valor: natal }, 'resolution=merge-duplicates,return=minimal');
    res.json({ natal });
  });

  app.get('/api/admin/pedidos', async (req, res) => {
    const { data, status, novos, pagina } = req.query;
    const page = pagina == null ? 1 : Number(pagina);
    if (!Number.isSafeInteger(page) || page < 1 || (data && data !== 'sem-data' && !validDate(data))
      || (status && !statuses.includes(status)) || (novos && novos !== '1')) return badRequest(res);
    const query = new URLSearchParams({
      select: '*,dolci_itens_pedido(*),dolci_historico_status(status,criado_em)',
      order: 'criado_em.desc,id',
      limit: '24',
      offset: String((page - 1) * 24)
    });
    if (data) query.set('data_desejada', data === 'sem-data' ? 'is.null' : 'eq.' + data);
    if (status) query.set('status', 'eq.' + status);
    if (novos) {
      query.set('visualizado_em', 'is.null');
      query.append('status', 'neq.cancelado');
    }
    const result = await pageRows('dolci_pedidos?' + query);
    res.json({ ...result, pagina: page, por_pagina: 24 });
  });

  app.get('/api/admin/pedidos/novos', async (_req, res) => {
    const total = await countRows('dolci_pedidos?select=id&visualizado_em=is.null&status=neq.cancelado');
    res.json({ total });
  });

  app.put('/api/admin/pedidos/:id/visualizado', async (req, res) => {
    if (!uuid(req.params.id)) return badRequest(res);
    await mutate('dolci_pedidos?id=eq.' + req.params.id + '&visualizado_em=is.null',
      'PATCH', { visualizado_em: new Date().toISOString() }, 'return=minimal');
    res.json({ visualizado: true });
  });

  app.patch('/api/admin/pedidos/:id', async (req, res) => {
    if (!uuid(req.params.id)) return badRequest(res);
    const body = req.body || {}, changes = {};
    if ('status' in body) {
      if (!statuses.includes(body.status)) return badRequest(res);
      changes.status = body.status;
    }
    if ('pagamento_status' in body) {
      if (!payments.includes(body.pagamento_status)) return badRequest(res);
      changes.pagamento_status = body.pagamento_status;
    }
    if ('taxa_entrega' in body) {
      const fee = body.taxa_entrega;
      if (fee !== null && (!Number.isFinite(fee) || fee < 0 || fee > 99999)) return badRequest(res);
      changes.taxa_entrega = fee;
    }
    if ('data_desejada' in body) {
      if (body.data_desejada !== null && (!validDate(body.data_desejada) || body.data_desejada < businessDate())) {
        return badRequest(res, 'Escolha a data de hoje ou uma data futura.');
      }
      changes.data_desejada = body.data_desejada;
      if (body.data_desejada === null && !('horario_desejado' in body)) changes.horario_desejado = null;
    }
    if ('horario_desejado' in body) {
      if (body.horario_desejado !== null && !validTime(body.horario_desejado)) return badRequest(res);
      if (changes.data_desejada === null && body.horario_desejado !== null) return badRequest(res, 'Informe a data do horário.');
      changes.horario_desejado = body.horario_desejado;
    }
    if (!Object.keys(changes).length) return badRequest(res);
    try {
      const [row] = await mutate('dolci_pedidos?id=eq.' + req.params.id, 'PATCH', changes);
      if (!row) return res.status(404).json({ erro: 'Encomenda não encontrada.' });
      res.json(row);
    } catch (error) {
      if (error.code === 'dolci_data_indisponivel') return res.status(409).json({ erro: dateUnavailable });
      throw error;
    }
  });

  app.get('/api/admin/agenda', async (req, res) => {
    const month = req.query.mes;
    if (typeof month !== 'string' || !validDate(month + '-01') || month.length !== 7) return badRequest(res);
    const inicio = month + '-01';
    const date = new Date(inicio);
    date.setUTCMonth(date.getUTCMonth() + 1, 0);
    const fim = date.toISOString().slice(0, 10);
    res.json(await rpc('dolci_resumo_agenda', { inicio, fim }));
  });

  app.put('/api/admin/agenda/:data', async (req, res) => {
    const data = req.params.data;
    const { disponivel, limite_pedidos } = req.body || {};
    if (!validDate(data) || data < businessDate() || typeof disponivel !== 'boolean'
      || (limite_pedidos !== null && (!Number.isInteger(limite_pedidos) || limite_pedidos < 1 || limite_pedidos > 10000))) {
      return badRequest(res, 'Escolha uma data atual ou futura e um limite válido.');
    }
    const [row] = await mutate('dolci_agenda?on_conflict=data', 'POST', { data, disponivel, limite_pedidos },
      'resolution=merge-duplicates,return=representation');
    res.json(row);
  });

  app.get('/api/admin/relatorio/vendas.pdf', async (req, res) => {
    const { inicio, fim } = req.query;
    if (!validDate(inicio) || !validDate(fim) || fim < inicio || fim > shiftDate(inicio, 365)) {
      return badRequest(res, 'Escolha um período de até 366 dias.');
    }
    const vendas = await rpc('dolci_relatorio_vendas', { inicio, fim });
    const pdf = createSalesPdf({ logo: await logo(), vendas, inicio, fim });
    res.attachment('dolci-gochi-vendas-' + inicio + '-' + fim + '.pdf');
    const transfer = pipeline(pdf, res);
    pdf.end();
    await transfer;
  });

  let backingUp = false;
  app.post('/api/admin/backup', rateLimit({ windowMs: 60000, limit: 3 }), async (req, res) => {
    const { senha } = req.body || {};
    if (typeof senha !== 'string' || senha.trim().length < 16 || Buffer.byteLength(senha) > 256) {
      return badRequest(res, 'Use uma senha de backup de 16 a 256 caracteres, com até 256 bytes.');
    }
    if (backingUp) return res.status(429).json({ erro: 'Já existe um backup em andamento.' });
    backingUp = true;
    try {
      const snapshot = await rpc('dolci_backup', {});
      const encrypted = await encryptBackup(snapshot, senha);
      res.attachment('dolci-gochi-' + businessDate() + '.dolcibak').type('application/octet-stream').send(encrypted);
    } finally {
      backingUp = false;
    }
  });
}
