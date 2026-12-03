alter table public.dolci_pedidos
  add column pago_em timestamptz,
  add column visualizado_em timestamptz;

update public.dolci_pedidos
set pago_em = case when pagamento_status = 'pago' then criado_em end,
    visualizado_em = case when status <> 'aguardando_confirmacao' then criado_em end;

create index dolci_pedidos_criado_idx on public.dolci_pedidos (criado_em desc, id);
create index dolci_pedidos_data_idx on public.dolci_pedidos (data_desejada);
create index dolci_pedidos_pagos_idx on public.dolci_pedidos (pago_em)
  where pagamento_status = 'pago' and status <> 'cancelado';
create index dolci_pedidos_novos_idx on public.dolci_pedidos (codigo)
  where visualizado_em is null and status <> 'cancelado';
create index dolci_itens_pedido_pedido_idx on public.dolci_itens_pedido (pedido_id);
create index dolci_historico_pedido_data_idx
  on public.dolci_historico_status (pedido_id, criado_em);

insert into public.dolci_configuracoes (chave, valor)
values ('tema_natal', 'true'::jsonb) on conflict (chave) do nothing;

-- Realtime delivers order changes exclusively to authenticated administrators.
grant select (usuario_id, administrador) on public.dolci_perfis to authenticated;
create policy dolci_consulta_proprio_perfil on public.dolci_perfis for select to authenticated
  using (usuario_id = (select auth.uid()));

grant select on public.dolci_pedidos to authenticated;
create policy dolci_admin_le_pedidos on public.dolci_pedidos for select to authenticated
  using ((select exists (
    select 1 from public.dolci_perfis
    where usuario_id = (select auth.uid()) and administrador
  )));

alter publication supabase_realtime add table public.dolci_pedidos;

create function public.dolci_validar_agenda_pedido()
returns trigger language plpgsql set search_path = '' as $$
declare
  dia public.dolci_agenda%rowtype;
begin
  if new.data_desejada is null or new.status = 'cancelado' then return new; end if;
  if tg_op = 'UPDATE' then
    if old.data_desejada is not distinct from new.data_desejada
      and old.status <> 'cancelado' then return new; end if;
  end if;

  -- Serialize booking and calendar edits for the same day.
  perform pg_catalog.pg_advisory_xact_lock(145983, new.data_desejada - date '2000-01-01');
  select * into dia from public.dolci_agenda where data = new.data_desejada;
  if dia.disponivel is false or (
    dia.limite_pedidos is not null and (
      select count(*) from public.dolci_pedidos
      where data_desejada = new.data_desejada and status <> 'cancelado' and id <> new.id
    ) >= dia.limite_pedidos
  ) then
    raise exception using errcode = 'P0001', message = 'dolci_data_indisponivel';
  end if;
  return new;
end;
$$;

create function public.dolci_bloquear_edicao_agenda()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(145983, new.data - date '2000-01-01');
  return new;
end;
$$;

create function public.dolci_atualizar_data_pagamento()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.pagamento_status = 'pago' and new.pago_em is null then new.pago_em := now(); end if;
  elsif new.pagamento_status = 'pago' and old.pagamento_status <> 'pago' then
    new.pago_em := now();
  end if;
  return new;
end;
$$;

create function public.dolci_registrar_status()
returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.dolci_historico_status (pedido_id, status) values (new.id, new.status);
  return new;
end;
$$;

revoke execute on function public.dolci_validar_agenda_pedido(),
  public.dolci_bloquear_edicao_agenda(), public.dolci_atualizar_data_pagamento(),
  public.dolci_registrar_status() from public, anon, authenticated;

create trigger dolci_pedidos_validar_agenda
before insert or update of data_desejada, status on public.dolci_pedidos
for each row execute function public.dolci_validar_agenda_pedido();

create trigger dolci_agenda_serializar
before insert or update on public.dolci_agenda
for each row execute function public.dolci_bloquear_edicao_agenda();

create trigger dolci_pedidos_data_pagamento
before insert or update of pagamento_status on public.dolci_pedidos
for each row execute function public.dolci_atualizar_data_pagamento();

create trigger dolci_pedidos_historico
after update of status on public.dolci_pedidos
for each row when (old.status is distinct from new.status)
execute function public.dolci_registrar_status();

create function public.dolci_resumo_agenda(inicio date, fim date)
returns table (data date, disponivel boolean, limite_pedidos integer, pedidos bigint)
language sql stable set search_path = '' as $$
  with contagem as (
    select p.data_desejada, count(*) as quantidade
    from public.dolci_pedidos p
    where p.data_desejada between inicio and fim and p.status <> 'cancelado'
    group by p.data_desejada
  )
  select d.dia::date, coalesce(a.disponivel, true), a.limite_pedidos, coalesce(c.quantidade, 0)
  from pg_catalog.generate_series(inicio::timestamp, least(fim, inicio + 92)::timestamp, interval '1 day') d(dia)
  left join public.dolci_agenda a on a.data = d.dia::date
  left join contagem c on c.data_desejada = d.dia::date
  order by d.dia
$$;

create function public.dolci_relatorio_vendas(inicio date, fim date)
returns jsonb language sql stable set search_path = '' as $$
  with vendas as (
    select id, (pago_em at time zone 'America/Sao_Paulo')::date as dia, subtotal,
      coalesce(taxa_entrega, 0) as frete, desconto
    from public.dolci_pedidos
    where pagamento_status = 'pago' and status <> 'cancelado'
      and pago_em >= inicio::timestamp at time zone 'America/Sao_Paulo'
      and pago_em < (fim + 1)::timestamp at time zone 'America/Sao_Paulo'
      and fim - inicio between 0 and 365
  ), por_dia as (
    select dia, sum(subtotal + frete - desconto) as valor
    from vendas group by dia
  ), por_produto as (
    select i.nome_produto as nome, sum(i.quantidade) as quantidade
    from public.dolci_itens_pedido i join vendas v on v.id = i.pedido_id
    group by i.nome_produto order by quantidade desc, nome limit 6
  )
  select jsonb_build_object(
    'pedidos', count(*),
    'subtotal', coalesce(sum(subtotal), 0),
    'frete', coalesce(sum(frete), 0),
    'desconto', coalesce(sum(desconto), 0),
    'total', coalesce(sum(subtotal + frete - desconto), 0),
    'dias', (select coalesce(jsonb_agg(p order by dia), '[]') from por_dia p),
    'produtos', (select coalesce(jsonb_agg(p order by quantidade desc, nome), '[]') from por_produto p)
  ) from vendas
$$;

-- A single PostgreSQL snapshot captures all Dolci tables, without Auth credentials
-- or tables from other applications in this shared Supabase project.
create function public.dolci_backup()
returns json language sql stable set search_path = '' as $$
  select json_build_object(
    'versao', 1, 'gerado_em', statement_timestamp(),
    'tabelas', json_build_object(
      'dolci_categorias', (select coalesce(json_agg(t), '[]') from public.dolci_categorias t),
      'dolci_produtos', (select coalesce(json_agg(t), '[]') from public.dolci_produtos t),
      'dolci_imagens_produtos', (select coalesce(json_agg(t), '[]') from public.dolci_imagens_produtos t),
      'dolci_variacoes_produtos', (select coalesce(json_agg(t), '[]') from public.dolci_variacoes_produtos t),
      'dolci_perfis', (select coalesce(json_agg(t), '[]') from public.dolci_perfis t),
      'dolci_pedidos', (select coalesce(json_agg(t), '[]') from public.dolci_pedidos t),
      'dolci_itens_pedido', (select coalesce(json_agg(t), '[]') from public.dolci_itens_pedido t),
      'dolci_historico_status', (select coalesce(json_agg(t), '[]') from public.dolci_historico_status t),
      'dolci_avaliacoes', (select coalesce(json_agg(t), '[]') from public.dolci_avaliacoes t),
      'dolci_cupons', (select coalesce(json_agg(t), '[]') from public.dolci_cupons t),
      'dolci_agenda', (select coalesce(json_agg(t), '[]') from public.dolci_agenda t),
      'dolci_configuracoes', (select coalesce(json_agg(t), '[]') from public.dolci_configuracoes t)
    )
  )
$$;

revoke execute on function public.dolci_resumo_agenda(date, date),
  public.dolci_relatorio_vendas(date, date), public.dolci_backup() from public, anon, authenticated;
grant execute on function public.dolci_resumo_agenda(date, date),
  public.dolci_relatorio_vendas(date, date), public.dolci_backup() to service_role;
