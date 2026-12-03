import PDFDocument from 'pdfkit';

const palette = { wine: '#852a36', green: '#204c39', gold: '#d6ad59', cream: '#fff8ee', ink: '#393229', soft: '#f0e4d2' };
const money = amount => Number(amount).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dateLabel = date => date.split('-').reverse().join('/');
const dayLabel = date => dateLabel(date).slice(0, 5);

function bars(doc, rows, { x, y, width, labelWidth, format }) {
  if (!rows.length) {
    doc.font('Helvetica').fontSize(11).fillColor(palette.ink).text('Sem vendas neste período.', x, y);
    return;
  }
  const max = Math.max(1, ...rows.map(row => Math.abs(row.value)));
  const hasNegative = rows.some(row => row.value < 0);
  const plot = width - labelWidth - 100;
  const axis = x + labelWidth + (hasNegative ? plot / 2 : 0);
  const scale = hasNegative ? plot / 2 : plot;
  for (const [index, row] of rows.entries()) {
    const top = y + index * 24;
    doc.font('Helvetica').fontSize(9).fillColor(palette.ink)
      .text(row.label, x, top, { width: labelWidth - 9, lineBreak: false, ellipsis: true });
    doc.roundedRect(x + labelWidth, top + 1, plot, 10, 4).fill(palette.soft);
    const size = Math.abs(row.value) / max * scale;
    if (size > 0) doc.roundedRect(axis - (row.value < 0 ? size : 0), top + 1, size, 10, Math.min(4, size / 2)).fill(palette.green);
    doc.fillColor(palette.ink).text(format(row.value), x + width - 96, top, { width: 96, align: 'right' });
  }
}

function periods(dias, start, end) {
  const first = Date.parse(start);
  const length = Math.round((Date.parse(end) - first) / 86400000) + 1;
  const span = Math.ceil(length / 8);
  const groups = Array.from({ length: Math.ceil(length / span) }, (_, index) => {
    const day = offset => new Date(first + offset * 86400000).toISOString().slice(0, 10);
    const from = day(index * span), to = day(Math.min(length - 1, (index + 1) * span - 1));
    return { label: from === to ? dayLabel(from) : dayLabel(from) + ' – ' + dayLabel(to), value: 0 };
  });
  for (const { dia, valor } of dias) {
    const index = Math.floor((Date.parse(dia) - first) / 86400000 / span);
    groups[index].value += Number(valor);
  }
  return groups;
}

export function createSalesPdf({ logo, vendas, inicio, fim }) {
  const doc = new PDFDocument({
    size: 'A4', margin: 42, info: { Title: 'Relatório de vendas | Dolci Gochi', Author: 'Dolci Gochi' }
  });
  const width = doc.page.width;
  doc.rect(0, 0, width, 151).fill(palette.green);
  doc.rect(0, 151, width, 4).fill(palette.gold);
  doc.image(logo, 42, 40, { fit: [70, 70] });
  doc.fillColor(palette.cream).font('Times-Bold').fontSize(32).text('Relatório de vendas', 131, 44);
  doc.font('Helvetica').fontSize(12).text(dateLabel(inicio) + ' a ' + dateLabel(fim), 132, 87);
  doc.fillColor(palette.gold).fontSize(10).text('DOLCI GOCHI  •  SOROCABA', 132, 111);

  const columns = [
    ['Total recebido', money(vendas.total)],
    ['Encomendas pagas', String(vendas.pedidos)],
    ['Ticket médio', money(vendas.pedidos ? vendas.total / vendas.pedidos : 0)]
  ];
  const cardWidth = (width - 104) / 3;
  for (const [i, [label, value]] of columns.entries()) {
    const x = 42 + i * (cardWidth + 10);
    doc.roundedRect(x, 181, cardWidth, 68, 9).fill(palette.cream);
    doc.fillColor(palette.ink).font('Helvetica').fontSize(9).text(label, x + 11, 193);
    doc.fillColor(palette.wine).font('Helvetica-Bold').fontSize(value.length > 17 ? 11 : 14)
      .text(value, x + 11, 214, { width: cardWidth - 22, lineBreak: false });
  }
  doc.fillColor(palette.ink).font('Helvetica').fontSize(9).text(
    'Produtos: ' + money(vendas.subtotal) + '    •    Entrega: ' + money(vendas.frete) +
    '    •    Descontos: ' + money(vendas.desconto), 42, 264, { width: width - 84 }
  );
  doc.fillColor(palette.wine).font('Times-Bold').fontSize(20).text('Receita por intervalo', 42, 306);
  bars(doc, vendas.pedidos ? periods(vendas.dias, inicio, fim) : [],
    { x: 42, y: 341, width: width - 84, labelWidth: 86, format: money });
  doc.fillColor(palette.wine).font('Times-Bold').fontSize(20).text('Produtos mais vendidos', 42, 547);
  bars(doc, vendas.produtos.map(p => ({ label: p.nome, value: Number(p.quantidade) })),
    { x: 42, y: 582, width: width - 84, labelWidth: 155, format: count => count + ' un.' });
  doc.moveTo(42, 759).lineTo(width - 42, 759).strokeColor(palette.gold).stroke();
  doc.fillColor(palette.ink).font('Helvetica').fontSize(9).text(
    'Vendas pela data de pagamento em São Paulo. Encomendas canceladas e pagamentos estornados ficam fora do cálculo.',
    42, 773, { width: width - 84 }
  );
  return doc;
}
