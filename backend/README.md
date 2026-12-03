# Dolci Gochi

A loja e o painel administrativo são servidos pelo mesmo backend Node.js 22+.
A loja está em `/` e o painel em `/admin.html`. No diretório `backend`,
execute `npm ci` e `npm start`. Configure as variáveis de `.env.example`
no Render. Use uma chave publicável ou a chave legada `anon` em
`SUPABASE_PUBLISHABLE_KEY`. Guarde `SUPABASE_SECRET_KEY` somente no servidor.

## Vitrine estática no Render

Crie um **Static Site** a partir de `render-storefront.yaml` ou use estas
configurações no painel do Render:

| Configuração | Valor |
| --- | --- |
| Root Directory | `backend` |
| Build Command | `npm ci && npm run build:storefront` |
| Publish Directory | `dist-storefront` |

No serviço web da API, defina `PUBLIC_STOREFRONT_ORIGIN` com a origem HTTPS
do Static Site, sem barra final. A origem padrão da API no build estático é
`https://dolci-gochi.onrender.com`. Se mudar, ajuste
`STOREFRONT_API_URL` no build e a origem autorizada no cabeçalho
`Content-Security-Policy` do Static Site.

A vitrine mostra uma cópia pública do cardápio até validar preços e
disponibilidade na API. O servidor recebe encomendas após essa validação.
O painel administrativo continua no serviço web, em `/admin.html`.

## Supabase

As migrações em `supabase/migrations` exigem o esquema Dolci existente e a
publicação `supabase_realtime` do Supabase. Os três primeiros registros Dolci
no histórico do projeto são `dolci_gochi_initial`, `dolci_catalogo_preco_consulta`
e `dolci_checkout_atomico`. Aplique as migrações em ordem antes de publicar
o backend. Os usuários do painel são validados pelo Supabase Auth e precisam
de um perfil com `dolci_perfis.administrador = true`.

O calendário usa a data agendada. Pedidos cancelados liberam a vaga.
Os relatórios usam a data do pagamento no fuso de São Paulo. Para pedidos
já pagos antes da migração, a data de cadastro serve de referência.
As notificações usam Supabase Realtime. Ative o som no cabeçalho do painel,
pois navegadores exigem interação para iniciar o áudio.

## Backup e recuperação

Em **Configurações → Backup do banco de dados**, um administrador pode baixar
um arquivo `.dolcibak` criptografado com AES-256-GCM. O backup captura as
tabelas Dolci em um único snapshot. Use uma senha exclusiva e guarde-a
separadamente de pelo menos uma cópia externa. O backup é sob demanda e não
tem custo adicional de armazenamento no servidor.

O arquivo inclui os dados Dolci e as referências às imagens. Os arquivos
binários do Storage e as contas do Supabase Auth precisam de cópias próprias.
Para recuperar em outro projeto, prepare um banco isolado com o mesmo
esquema, vínculos de usuários e imagens antes de trocar a conexão do Render.
O script usa Node.js, `psql` e uma conexão PostgreSQL com TLS. Configure a
conexão com `PGSERVICE` e guarde a credencial no arquivo de senhas do
PostgreSQL (`.pgpass`, acesso 0600), fora do repositório.

Para verificar a integridade do arquivo no Bash:

```sh
read -rs -p 'Senha do backup: ' dolci_backup_password
printf '\n'
printf '%s\n' "$dolci_backup_password" | node scripts/restore-backup.js ./backup.dolcibak --verificar
unset dolci_backup_password
```

Para restaurar, repita o comando com `--restaurar` apontando a conexão para
o banco isolado. A restauração preserva os IDs, números e históricos das
encomendas e realiza as alterações em uma transação. O destino precisa
estar vazio de dados Dolci. Antes de reconectar o Render, verifique o acesso
ao painel, confira a contagem de encomendas e confirme o acesso às imagens.
