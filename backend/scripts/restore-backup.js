import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { decryptBackup } from '../src/backup.js';

const tables = [
  'dolci_categorias', 'dolci_produtos', 'dolci_imagens_produtos', 'dolci_variacoes_produtos',
  'dolci_perfis', 'dolci_pedidos', 'dolci_itens_pedido', 'dolci_historico_status', 'dolci_avaliacoes',
  'dolci_cupons', 'dolci_agenda', 'dolci_configuracoes'
];

export function restoreSql(snapshot) {
  const data = snapshot.tabelas;
  if (!tables.every(table => Object.hasOwn(data, table) && Array.isArray(data[table]))) {
    throw Error('Conjunto de tabelas incompleto.');
  }
  const quoteTag = '$dados_' + randomBytes(18).toString('hex') + '$';
  // Keep the parameter in a temporary table so arbitrary snapshot text never
  // appears in the body of the restoration block.
  return `begin;
create temporary table dolci_restore_snapshot (dados jsonb) on commit drop;
insert into dolci_restore_snapshot values (${quoteTag}${JSON.stringify(data)}${quoteTag}::jsonb);

do $dolci_restore$
declare
  tabela text;
  colunas text;
  ocupada boolean;
  dados jsonb := (select s.dados from pg_temp.dolci_restore_snapshot s);
  tabelas constant text[] := array[${tables.map(table => "'" + table + "'").join(', ')}];
  proximo bigint;
begin
  foreach tabela in array tabelas loop
    execute format('lock table public.%I in access exclusive mode', tabela);
    if tabela = 'dolci_configuracoes' then
      delete from public.dolci_configuracoes where chave = 'tema_natal' and valor = 'true'::jsonb;
    end if;
    execute format('select exists (select 1 from public.%I)', tabela) into ocupada;
    if ocupada then raise exception using errcode = '55000', message = 'dolci_destino_ocupado'; end if;
  end loop;
  foreach tabela in array tabelas loop
    select string_agg(quote_ident(attname), ', ' order by attnum) into colunas
    from pg_catalog.pg_attribute
    where attrelid = format('public.%I', tabela)::regclass and attnum > 0 and not attisdropped
      and attgenerated = '';
    execute format(
      'insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, $1)',
      tabela, colunas, colunas, tabela
    ) using dados -> tabela;
  end loop;
  select coalesce(max(codigo), 0) + 1 into proximo from public.dolci_pedidos;
  execute format('alter table public.dolci_pedidos alter column codigo restart with %s', proximo);
end
$dolci_restore$;
commit;
`;
}

async function readPassword() {
  if (process.stdin.isTTY) throw Error('Forneça a senha pela entrada padrão, conforme o README.');
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
}

async function restore(sql) {
  if (!process.env.PGSERVICE && !process.env.PGHOST) throw Error('Defina PGSERVICE ou PGHOST para o banco de destino.');
  const client = spawn('psql', ['-X', '-w', '-q', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=sqlstate'], {
    env: { ...process.env, PGSSLMODE: process.env.PGSSLMODE || 'verify-full' },
    stdio: ['pipe', 'ignore', 'pipe']
  });
  const completion = new Promise((resolve, reject) => {
    let errors = '';
    client.stderr.on('data', chunk => { errors = (errors + chunk).slice(-4096); });
    client.on('error', () => reject(Error('Não foi possível iniciar o psql.')));
    client.on('close', code => {
      const state = errors.match(/ERROR:\s+([A-Z0-9]{5})\b/)?.[1];
      if (code === 0) resolve();
      else if (state === '55000') reject(Error('A restauração exige tabelas Dolci vazias no destino.'));
      else if (state === '23503') reject(Error('Referência ausente. Confira se os usuários do Supabase Auth foram restaurados.'));
      else reject(Error('Restauração interrompida e revertida.' + (state ? ' SQLSTATE ' + state + '.' : ' Confira a conexão.')));
    });
  });
  client.stdin.on('error', () => {});
  client.stdin.end(sql);
  await completion;
}

async function main() {
  const [file, mode] = process.argv.slice(2);
  if (!file || !['--verificar', '--restaurar'].includes(mode)) {
    throw Error('Uso: node scripts/restore-backup.js ARQUIVO.dolcibak --verificar|--restaurar');
  }
  const bytes = await readFile(file);
  const password = await readPassword();
  let snapshot;
  try {
    snapshot = await decryptBackup(bytes, password);
  } catch {
    throw Error('Senha incorreta, arquivo inválido ou backup adulterado.');
  }
  const sql = restoreSql(snapshot);
  if (mode === '--verificar') {
    const count = tables.reduce((sum, table) => sum + snapshot.tabelas[table].length, 0);
    console.log('Backup verificado. ' + tables.length + ' tabelas e ' + count + ' registros.');
  } else {
    await restore(sql);
    console.log('Backup restaurado.');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
