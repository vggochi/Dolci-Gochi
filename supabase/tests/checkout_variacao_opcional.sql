-- Execute em um banco de testes com as migrações Dolci aplicadas.
begin;

do $teste$
declare
  categoria uuid;
  produto uuid;
  variacao uuid;
  pedido jsonb;
begin
  insert into public.dolci_categorias (nome) values ('Teste de checkout ' || gen_random_uuid())
    returning id into categoria;

  insert into public.dolci_produtos (categoria_id, nome, preco, estoque)
    values (categoria, 'Panetone de teste', 75.90, 3)
    returning id into produto;

  insert into public.dolci_variacoes_produtos (produto_id, nome, adicional, estoque)
    values (produto, 'Trufado', 9.50, 2)
    returning id into variacao;

  pedido := public.dolci_criar_pedido(jsonb_build_object(
    'nome_cliente', 'Cliente de teste', 'recebimento', 'retirada',
    'itens', jsonb_build_array(jsonb_build_object('produto_id', produto, 'quantidade', 2))
  ));
  if (pedido->>'subtotal')::numeric is distinct from 151.80
    or pedido #> '{itens,0,especificacoes}' is distinct from '{}'::jsonb then
    raise exception 'Checkout sem variação não retornou o subtotal ou as especificações esperadas.';
  end if;

  pedido := public.dolci_criar_pedido(jsonb_build_object(
    'nome_cliente', 'Cliente de teste', 'recebimento', 'retirada',
    'itens', jsonb_build_array(jsonb_build_object('produto_id', produto, 'variacao_id', variacao, 'quantidade', 1))
  ));
  if (pedido->>'subtotal')::numeric is distinct from 85.40
    or pedido #>> '{itens,0,especificacoes,variacao}' is distinct from 'Trufado' then
    raise exception 'Checkout com variação não retornou o subtotal ou as especificações esperadas.';
  end if;
end;
$teste$;

rollback;
