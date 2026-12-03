const mimeTypes = ['image/png', 'image/jpeg'];
const fileLabel = 'Imagem do produto (PNG ou JPG, até 5 MB)';
const numeric = value => value === '' ? null : Number(value);

function validatePhoto(file) {
  if (file?.size && (!mimeTypes.includes(file.type) || file.size > 5 * 1024 * 1024)) {
    throw Error('Selecione PNG ou JPG de até 5 MB.');
  }
}

async function upload(api, id, file) {
  if (!file?.size) return;
  await api('admin/produtos/' + id + '/imagens', { method: 'POST', body: file });
}

export function renderCatalog(products, categories, { $, api, make, input, withForm, reload }) {
  const category = $('create').elements.categoria_id;
  const value = category.value;
  category.replaceChildren(...categories.map(item => {
    const option = make('option', item.nome);
    option.value = item.id;
    return option;
  }));
  if (categories.some(item => item.id === value)) category.value = value;
  $('products').replaceChildren(...products.map(item => {
    const card = make('article'), form = make('form'), photos = make('div');
    const images = [...(item.dolci_imagens_produtos || [])].sort((a, b) => a.ordem - b.ordem);
    for (const { url } of images) {
      const photo = make('img');
      photo.src = url;
      photo.alt = item.nome;
      photo.loading = 'lazy';
      photo.referrerPolicy = 'no-referrer';
      photo.style.cssText = 'width:88px;height:88px;object-fit:cover;border-radius:8px;margin:4px';
      photos.append(photo);
    }
    card.append(make('h3', item.nome), photos, form);
    const image = input(form, fileLabel, 'imagem', '', 'file');
    image.accept = mimeTypes.join(',');
    input(form, 'Nome', 'nome', item.nome, 'text').required = true;
    const price = input(form, 'Preço', 'preco', item.preco, 'number');
    price.min = '0';
    price.step = '.01';
    const stock = input(form, 'Estoque', 'estoque', item.estoque, 'number');
    stock.min = '0';
    input(form, 'Visível', 'ativo', item.ativo, 'checkbox');
    const feedback = make('p');
    feedback.setAttribute('role', 'status');
    form.append(make('button', 'Salvar produto'), feedback);
    withForm(form, message => { feedback.textContent = message; }, async formData => {
      const file = formData.get('imagem');
      validatePhoto(file);
      const saved = await api('admin/produtos/' + item.id, {
        method: 'PATCH', body: {
          nome: formData.get('nome'), estoque: numeric(formData.get('estoque')),
          preco: numeric(formData.get('preco')), ativo: formData.has('ativo')
        }
      });
      card.querySelector('h3').textContent = saved.nome;
      try {
        await upload(api, item.id, file);
      } catch (error) {
        throw Error('Produto salvo. ' + error.message);
      }
      if (file?.size) await reload();
      else feedback.textContent = 'Produto atualizado.';
    });
    return card;
  }));
}

export function installProductForm({ $, api, make, withForm, reload }) {
  const form = $('create');
  const feedback = make('p');
  feedback.setAttribute('role', 'status');
  form.after(feedback);
  withForm(form, message => { feedback.textContent = message; }, async data => {
    const file = data.get('imagem');
    validatePhoto(file);
    const item = await api('admin/produtos', {
      method: 'POST', body: {
        nome: data.get('nome'), categoria_id: data.get('categoria_id'), preco: numeric(data.get('preco'))
      }
    });
    form.reset();
    try {
      await upload(api, item.id, file);
      feedback.textContent = 'Produto cadastrado como inativo.';
    } catch {
      feedback.textContent = 'Produto cadastrado. Reenvie a imagem no cartão do produto.';
    }
    await reload();
  });
}
