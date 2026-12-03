create or replace function public.dolci_criar_pedido(d jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  produto public.dolci_produtos%rowtype;
  variacao public.dolci_variacoes_produtos%rowtype;
  item jsonb;
  novo_pedido_id uuid;
  numero bigint;
  quantidade int;
  valor numeric;
  total numeric := 0;
  linhas jsonb;
begin
  if jsonb_typeof(d->'itens') is distinct from 'array' or jsonb_array_length(d->'itens') not between 1 and 30 then
    raise exception 'Itens inválidos';
  end if;

  insert into public.dolci_pedidos (
    nome_cliente, telefone, recebimento, endereco, data_desejada, horario_desejado,
    observacoes, subtotal, preferencia_pagamento
  ) values (
    d->>'nome_cliente', d->>'telefone', d->>'recebimento', nullif(d->'endereco', 'null'::jsonb),
    (d->>'data_desejada')::date, (d->>'horario_desejado')::time,
    d->>'observacoes', 0, d->>'preferencia_pagamento'
  ) returning id, codigo into novo_pedido_id, numero;

  for item in select value from jsonb_array_elements(d->'itens') loop
    quantidade := (item->>'quantidade')::int;
    if quantidade is null or quantidade not between 1 and 100 then
      raise exception 'Quantidade inválida';
    end if;

    select p.* into produto
    from public.dolci_produtos p
    join public.dolci_categorias c on c.id = p.categoria_id
    where p.id = (item->>'produto_id')::uuid and p.ativo and c.ativo;

    if not found or produto.preco is null then
      raise exception 'Produto indisponível ou preço a consultar';
    end if;
    if produto.estoque is not null and quantidade > produto.estoque then
      raise exception 'Estoque insuficiente';
    end if;

    valor := produto.preco;
    if item->>'variacao_id' is not null then
      select * into variacao
      from public.dolci_variacoes_produtos
      where id = (item->>'variacao_id')::uuid and produto_id = produto.id and ativo;
      if not found then
        raise exception 'Variação inválida';
      end if;
      if variacao.estoque is not null and quantidade > variacao.estoque then
        raise exception 'Estoque insuficiente';
      end if;
      valor := valor + variacao.adicional;
    end if;

    insert into public.dolci_itens_pedido (
      pedido_id, produto_id, variacao_id, nome_produto, quantidade, preco_unitario, observacoes, especificacoes
    ) values (
      novo_pedido_id, produto.id, (item->>'variacao_id')::uuid, produto.nome, quantidade, valor, item->>'observacoes',
      case when item->>'variacao_id' is not null then
        jsonb_build_object('variacao', variacao.nome, 'sabor', variacao.sabor, 'tamanho', variacao.tamanho, 'recheio', variacao.recheio)
      else '{}'::jsonb end
    );
    total := total + valor * quantidade;
  end loop;

  update public.dolci_pedidos set subtotal = total where id = novo_pedido_id;
  insert into public.dolci_historico_status (pedido_id, status) values (novo_pedido_id, 'aguardando_confirmacao');
  select jsonb_agg(jsonb_build_object(
    'nome', i.nome_produto, 'quantidade', i.quantidade, 'preco_unitario', i.preco_unitario,
    'subtotal', i.subtotal, 'especificacoes', i.especificacoes, 'observacoes', i.observacoes
  )) into linhas
  from public.dolci_itens_pedido i where i.pedido_id = novo_pedido_id;

  return jsonb_build_object('codigo', numero, 'subtotal', total, 'itens', linhas);
end;
$$;

revoke execute on function public.dolci_criar_pedido(jsonb) from public, anon, authenticated;
grant execute on function public.dolci_criar_pedido(jsonb) to service_role;
