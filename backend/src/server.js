import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import express from 'express';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
import {businessDate, validDate, validTime} from './dates.js';
import {installDolciFeatures} from './admin-features.js';
import {storefrontFonts} from './storefront-fonts.js';

const app = express();
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
const realtimeOrigin = url && new URL(url).origin.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:');
function browserKey(value) {
 if (value?.startsWith('sb_publishable_')) return value;
 try {
  if (JSON.parse(Buffer.from(value.split('.')[1], 'base64url')).role === 'anon') return value;
 } catch {
  // Only a verified publishable key shape is returned to the browser.
 }
}
const realtimeKey = browserKey(publishableKey);
if (process.env.RENDER) app.set('trust proxy', 1);
app.use(helmet({contentSecurityPolicy:{directives:{
 scriptSrc:["'self'","'unsafe-inline'"],scriptSrcAttr:["'unsafe-inline'"],
 imgSrc:["'self'","data:","https:"],mediaSrc:["'self'","data:","blob:"],
 connectSrc:["'self'", ...(realtimeOrigin ? [realtimeOrigin] : [])]
}}}));

const publicPath = fileURLToPath(new URL('../public/', import.meta.url));
const logoPath = fileURLToPath(new URL('../public/vitrine/marca.png', import.meta.url));
const logo = () => readFile(logoPath);

app.get(['/', '/index.html'], (_req, res) => {
 res.set('Cache-Control', 'no-cache').sendFile('index.html', { root: publicPath });
});
app.get('/marca.png', (_req, res) => res.sendFile(logoPath, { maxAge: '1h' }));

const require = createRequire(import.meta.url);
app.get('/fontes/:file', (req, res) => {
 const file = req.params.file;
 if (!Object.hasOwn(storefrontFonts, file)) return res.sendStatus(404);
 res.sendFile(require.resolve(storefrontFonts[file]), { maxAge: '1d' });
});
app.get('/supabase-browser.js', (_req, res) => {
 res.sendFile(require.resolve('@supabase/supabase-js/dist/umd/supabase.js'), { maxAge: '1h' });
});
app.use(express.static(publicPath));
const storefrontOrigin = process.env.PUBLIC_STOREFRONT_ORIGIN;
if (storefrontOrigin) {
 app.use('/api', (req, res, next) => {
  const method = req.method === 'OPTIONS' ? req.get('Access-Control-Request-Method') : req.method;
  const readable = method === 'GET' && (
   ['/produtos', '/tema', '/agenda'].includes(req.path) || /^\/cep\/[0-9-]+$/.test(req.path)
  );
  if (!readable && !(method === 'POST' && req.path === '/pedidos')) return next();
  res.vary('Origin');
  if (req.get('Origin') !== storefrontOrigin) return next();
  res.set('Access-Control-Allow-Origin', storefrontOrigin);
  if (req.method !== 'OPTIONS') return next();
  res.set('Access-Control-Allow-Methods', method).set('Access-Control-Allow-Headers', 'Content-Type');
  res.sendStatus(204);
 });
}
app.use(express.json({limit:'32kb'}));
app.use('/api',rateLimit({windowMs:60000,limit:120}));

function serviceHeaders() {
 return { apikey: key, ...(key?.startsWith('eyJ') ? {Authorization:'Bearer '+key} : {}) };
}
async function dbRequest(path, { method = 'GET', body, prefer, timeout = 8000 } = {}) {
 if (!url || !key) throw Error('Database not configured');
 const response = await fetch(new URL('/rest/v1/' + path, url), {
  method,
  headers: { ...serviceHeaders(), ...(prefer ? { Prefer: prefer } : {}),
    ...(body === undefined ? {} : {'Content-Type':'application/json'}) },
  body: body === undefined ? undefined : JSON.stringify(body),
  signal: AbortSignal.timeout(timeout)
 });
 if (!response.ok) {
  const result = await response.json().catch(() => ({}));
  throw Object.assign(Error('Database request failed'), { dbStatus: response.status, code: result.message });
 }
 return response;
}
const db = async path => (await dbRequest(path)).json();
const rpc = async (name, body) => (await dbRequest('rpc/' + name, { method: 'POST', body, timeout: 20000 })).json();
async function mutate(path, method, body, prefer = 'return=representation') {
 const response = await dbRequest(path, { method, body, prefer });
 return response.status === 204 || prefer.includes('return=minimal') ? null : response.json();
}
const write = mutate;
const totalRows = response => Number(response.headers.get('content-range')?.split('/').at(-1));
const countRows = async path => totalRows(await dbRequest(path, { method: 'HEAD', prefer: 'count=exact' }));
async function pageRows(path) {
 const response = await dbRequest(path, { prefer: 'count=exact' });
 return { pedidos: await response.json(), total: totalRows(response) };
}
app.get('/api/health',async(req,res)=>{
 try{await db('dolci_categorias?select=id&limit=1');res.json({status:'ok',database:'ok', ...(process.env.RENDER_GIT_COMMIT ? { revision: process.env.RENDER_GIT_COMMIT } : {})});}
 catch{res.status(503).json({status:'unavailable'});}
});
app.get('/api/categorias',async(req,res)=>res.json(await db('dolci_categorias?select=id,nome,descricao,imagem_url&ativo=eq.true&order=ordem')));
const fields='id,nome,descricao,preco,peso_volume,sazonal,destaque,estoque,dolci_imagens_produtos(url,legenda,ordem),dolci_variacoes_produtos(id,nome,sabor,tamanho,recheio,adicional,estoque),dolci_categorias!inner(id,nome)';
app.get('/api/produtos',async(req,res)=>res.json(await db('dolci_produtos?select='+fields+'&ativo=eq.true&dolci_categorias.ativo=eq.true&dolci_variacoes_produtos.ativo=eq.true&order=nome')));
app.get('/api/produtos/:id',async(req,res)=>{
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))return res.status(400).json({erro:'ID inválido'});
 const rows=await db('dolci_produtos?select='+fields+'&ativo=eq.true&dolci_categorias.ativo=eq.true&dolci_variacoes_produtos.ativo=eq.true&id=eq.'+req.params.id);
 if(!rows.length)return res.status(404).json({erro:'Produto não encontrado'});
 res.json(rows[0]);
});

const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const txt=(s,max=200)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
const optional=(s,max)=>s==null||s===''||txt(s,max);
app.get('/api/cep/:cep',async(req,res)=>{
 const cep=req.params.cep.replace(/-/g,'');
 if(!/^\d{8}$/.test(cep))return res.status(400).json({erro:'CEP inválido'});
 const r=await fetch('https://viacep.com.br/ws/'+cep+'/json/',{signal:AbortSignal.timeout(5000)});
 if(!r.ok)return res.status(502).json({erro:'Consulta indisponível'});
 const d=await r.json();
 if(d.erro)return res.status(404).json({erro:'CEP não encontrado'});
 res.json({cep:d.cep,rua:d.logradouro,bairro:d.bairro,cidade:d.localidade,uf:d.uf});
});
app.post('/api/pedidos',rateLimit({windowMs:60000,limit:5}),async(req,res)=>{
 const b=req.body||{}, a=b.endereco;
 const invalid=()=>res.status(400).json({erro:'Confira os dados da encomenda.'});
 if(!txt(b.nome_cliente,120)||!optional(b.telefone,25)||!['entrega','retirada'].includes(b.recebimento)||!optional(b.observacoes,500)||!['pix','dinheiro','cartao','a_combinar'].includes(b.preferencia_pagamento)||!Array.isArray(b.itens)||b.itens.length<1||b.itens.length>30)return invalid();
 if(b.recebimento==='entrega'&&(!a||!['rua','numero','bairro','cidade','uf','cep'].every(k=>txt(a[k],120))||! /^\d{5}-?\d{3}$/.test(a.cep)||!optional(a.complemento,150)||!optional(a.referencia,150)))return invalid();
 if(b.data_desejada!=null&&(!validDate(b.data_desejada)||b.data_desejada<businessDate()))return invalid();
 if(b.horario_desejado!=null&&(!b.data_desejada||!validTime(b.horario_desejado)))return invalid();
 if(b.itens.some(i=>!i||!uuid(i.produto_id)||(i.variacao_id!=null&&!uuid(i.variacao_id))||!Number.isInteger(i.quantidade)||i.quantidade<1||i.quantidade>100||!optional(i.observacoes,300)))return invalid();
 if(new Set(b.itens.map(i=>i.produto_id)).size!==b.itens.length)return res.status(400).json({erro:'Agrupe as quantidades de cada produto.'});
 const numero=process.env.WHATSAPP_NUMBER;
 if(!/^\d{10,15}$/.test(numero||''))return res.status(503).json({erro:'O atendimento pelo WhatsApp está temporariamente indisponível.'});
 const d={nome_cliente:b.nome_cliente,telefone:b.telefone||null,recebimento:b.recebimento,endereco:b.recebimento==='entrega'?Object.fromEntries(['cep','rua','numero','bairro','cidade','uf','complemento','referencia'].map(k=>[k,a[k]||''])):null,data_desejada:b.data_desejada||null,horario_desejado:b.horario_desejado||null,observacoes:b.observacoes||null,preferencia_pagamento:b.preferencia_pagamento,itens:b.itens.map(i=>({produto_id:i.produto_id,variacao_id:i.variacao_id||null,quantidade:i.quantidade,observacoes:i.observacoes||null}))};
 if(!url||!key)return res.status(503).json({erro:'O serviço de encomendas está temporariamente indisponível.'});
 let p;
 try {
  p = await rpc('dolci_criar_pedido', { d });
 } catch (error) {
  if (error.code === 'dolci_data_indisponivel') return res.status(409).json({ erro: 'A data está bloqueada ou sem vagas.' });
  return res.status(!error.dbStatus || error.dbStatus >= 500 ? 503 : 422).json({
   erro: 'Não foi possível registrar a encomenda. Confira a disponibilidade e os preços.'
  });
 }
 const brl=n=>Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const pagamento = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', a_combinar: 'A combinar' };
 const horario = d.horario_desejado || 'A combinar';
 const data = d.data_desejada?.split('-').reverse().join('/') || 'A combinar';
 const msg = [
  'Olá, Dolci Gochi! Gostaria de confirmar minha encomenda nº ' + p.codigo + '.',
  'Cliente: ' + d.nome_cliente,
  ...p.itens.flatMap(item => [
   item.quantidade + ' × ' + item.nome + ' — ' + brl(item.subtotal),
   Object.values(item.especificacoes || {}).filter(Boolean).join(' / '),
   item.observacoes && 'Observações do item: ' + item.observacoes
  ].filter(Boolean)),
  'Subtotal: ' + brl(p.subtotal),
  'Recebimento: ' + (d.recebimento === 'entrega' ? 'Entrega' : 'Retirada'),
  ...(d.endereco ? [Object.values(d.endereco).filter(Boolean).join(', '), 'Taxa de entrega: a combinar'] : []),
  'Data: ' + data, 'Horário: ' + horario, 'Pagamento: ' + pagamento[d.preferencia_pagamento],
  ...(d.observacoes ? ['Observações: ' + d.observacoes] : []),
  'Aguardo a confirmação. Agradeço desde já.'
 ].join('\n');
 res.status(201).json({codigo:p.codigo,subtotal:p.subtotal,status:'aguardando_confirmacao',whatsapp_url:'https://wa.me/'+numero+'?text='+encodeURIComponent(msg)});
});


async function admin(req,res,next){
 res.set('Cache-Control','no-store');
 const token=req.headers.authorization;
 if(!token||!/^Bearer [^\s]+$/.test(token))return res.status(401).json({erro:'Autenticação necessária'});
 const r=await fetch(new URL('/auth/v1/user',url),{headers:{apikey:publishableKey,Authorization:token},signal:AbortSignal.timeout(8000)});
 if(r.status>=500||r.status===429)return res.status(503).json({erro:'Autenticação temporariamente indisponível'});
 if(!r.ok)return res.status(401).json({erro:'Sessão inválida'});
 const u=await r.json();
 if(!uuid(u.id))return res.sendStatus(401);
 const profiles=await db('dolci_perfis?select=administrador&usuario_id=eq.'+u.id);
 if(profiles[0]?.administrador!==true)return res.status(403).json({erro:'Acesso restrito'});
 res.set('Cache-Control','no-store');next();
}
app.use('/api/admin',admin);
installDolciFeatures(app, { db, countRows, pageRows, mutate, rpc, uuid, logo });
app.get('/api/admin/produtos',async(req,res)=>res.json(await db('dolci_produtos?select=*,dolci_imagens_produtos(*),dolci_variacoes_produtos(*)&order=nome')));
app.get('/api/admin/dashboard',async(req,res)=>{
 const [produtos, ativos, sem_preco, pedidos, aguardando] = await Promise.all([
  countRows('dolci_produtos?select=id'),
  countRows('dolci_produtos?select=id&ativo=eq.true'),
  countRows('dolci_produtos?select=id&preco=is.null'),
  countRows('dolci_pedidos?select=id'),
  countRows('dolci_pedidos?select=id&status=eq.aguardando_confirmacao')
 ]);
 res.json({ produtos, ativos, sem_preco, pedidos, aguardando });
});
app.patch('/api/admin/produtos/:id',async(req,res)=>{
 if(!uuid(req.params.id))return res.sendStatus(400);
 const b=req.body||{}, d={};
 for(const k of ['nome','descricao','peso_volume','ingredientes','alergenicos'])if(k in b){if(!optional(b[k],k==='nome'?150:4000)||(k==='nome'&&!txt(b[k],150)))return res.sendStatus(400);d[k]=b[k];}
 for(const k of ['ativo','destaque','sazonal'])if(k in b){if(typeof b[k]!=='boolean')return res.sendStatus(400);d[k]=b[k];}
 if('preco' in b){if(b.preco!==null&&(!Number.isFinite(b.preco)||b.preco<0||b.preco>999999))return res.sendStatus(400);d.preco=b.preco;}
 if('estoque' in b){if(b.estoque!==null&&(!Number.isInteger(b.estoque)||b.estoque<0||b.estoque>100000))return res.sendStatus(400);d.estoque=b.estoque;}
 if(!Object.keys(d).length)return res.sendStatus(400);
 const rows=await write('dolci_produtos?id=eq.'+req.params.id,'PATCH',d);
 if(!rows.length)return res.sendStatus(404);res.json(rows[0]);
});


app.post('/api/admin/produtos',async(req,res)=>{
 const b=req.body||{};
 if(!txt(b.nome,150)||!uuid(b.categoria_id)||!(b.preco===null||(Number.isFinite(b.preco)&&b.preco>=0&&b.preco<=999999)))return res.sendStatus(400);
 const rows=await write('dolci_produtos','POST',{nome:b.nome,categoria_id:b.categoria_id,preco:b.preco,ativo:false});
 res.status(201).json(rows[0]);
});
app.post('/api/admin/produtos/:id/imagens',express.raw({type:['image/png','image/jpeg'],limit:'5mb'}),async(req,res)=>{
 if(!uuid(req.params.id)||!Buffer.isBuffer(req.body))return res.sendStatus(400);
 const mime=req.get('content-type'), bytes=req.body;
 const png=mime==='image/png'&&bytes.length>24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 const jpg=mime==='image/jpeg'&&bytes.length>4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217;
 if(!png&&!jpg)return res.status(400).json({erro:'Imagem PNG ou JPG inválida'});
 const products=await db('dolci_produtos?select=id&id=eq.'+req.params.id);
 if(!products.length)return res.sendStatus(404);
 const headers={apikey:key,...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})};
 const bucket='dolci-produtos';
 const storage=(path,opts={})=>fetch(new URL('/storage/v1/'+path,url),{...opts,headers:{...headers,...opts.headers},signal:AbortSignal.timeout(20000)});
 let check=await storage('bucket/'+bucket);
 if(check.status===404||check.status===400){
  await storage('bucket',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:bucket,name:bucket,public:true,file_size_limit:5242880,allowed_mime_types:['image/png','image/jpeg']})});
  check=await storage('bucket/'+bucket);
 }
 if(!check.ok)throw Error('Storage unavailable');
 const config=await check.json();if(config.public!==true)throw Error('Bucket must be public');
 const object=req.params.id+'/'+randomUUID()+'.'+(png?'png':'jpg');
 const upload=await storage('object/'+bucket+'/'+object,{method:'POST',headers:{'Content-Type':mime,'x-upsert':'false'},body:bytes});
 if(!upload.ok)throw Error('Image upload failed');
 try{
  const images=await db('dolci_imagens_produtos?select=ordem&produto_id=eq.'+req.params.id+'&order=ordem.desc&limit=1');
  const rows=await write('dolci_imagens_produtos','POST',{produto_id:req.params.id,url:new URL('/storage/v1/object/public/'+bucket+'/'+object,url).href,ordem:images.length?Number(images[0].ordem)+1:0});
  res.status(201).json(rows[0]);
 }catch(e){await storage('object/'+bucket+'/'+object,{method:'DELETE'}).catch(()=>{});throw e}
});
app.get('/api/admin/categorias',async(req,res)=>res.json(await db('dolci_categorias?select=id,nome&order=nome')));
app.post('/api/auth/login',rateLimit({windowMs:60000,limit:5}),async(req,res)=>{
 const {email:login,senha}=req.body||{};
 const email=typeof login==='string'&&login.trim().toLowerCase()==='admin'?'admin@dolcigochi.com':login;
 if(!txt(email,254)||!txt(senha,256))return res.sendStatus(400);
 const pk=publishableKey;
 if(!pk)return res.status(503).json({erro:'Autenticação não configurada'});
 const r=await fetch(new URL('/auth/v1/token?grant_type=password',url),{method:'POST',headers:{apikey:pk,'Content-Type':'application/json'},body:JSON.stringify({email,password:senha}),signal:AbortSignal.timeout(8000)});
 if(r.status>=500||r.status===429)return res.status(503).json({erro:'Autenticação temporariamente indisponível'});
 if(!r.ok)return res.status(401).json({erro:'Credenciais inválidas'});
 const d=await r.json();
 const profiles=await db('dolci_perfis?select=administrador&usuario_id=eq.'+d.user.id);
 if(profiles[0]?.administrador!==true)return res.sendStatus(403);
 res.set('Cache-Control','no-store').json({access_token:d.access_token,expires_in:d.expires_in,realtime:realtimeKey ? {url,key:realtimeKey} : null});
});

app.use((err,req,res,next)=>{
 if(res.headersSent)return next(err);
 if(err.status===413)return res.status(413).json({erro:'Arquivo ou requisição excede o limite.'});
 if(err.status===400)return res.status(400).json({erro:'Requisição inválida.'});
 console.error('API error',err.name);
 res.status(500).json({erro:'Erro interno'});
});
if(!process.env.VERCEL)app.listen(Number(process.env.PORT||3000));
export default app;
