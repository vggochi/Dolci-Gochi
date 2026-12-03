import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import express from 'express';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
const app=express();
app.use(helmet({contentSecurityPolicy:{directives:{scriptSrc:["'self'","'unsafe-inline'"],scriptSrcAttr:["'unsafe-inline'"],imgSrc:["'self'","data:","https:"],mediaSrc:["'self'","data:","blob:"],connectSrc:["'self'"]}}}));
app.get(['/', '/index.html'],async(req,res)=>{const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');res.set('Cache-Control','no-cache').type('html').send(html.replace('</body>','<script src="/catalog-sync.js" defer></script></body>'));});
app.use(express.static(fileURLToPath(new URL('../public/',import.meta.url))));
app.use(express.json({limit:'32kb'}));
app.use('/api',rateLimit({windowMs:60000,limit:120}));
const url=process.env.SUPABASE_URL;
const key=process.env.SUPABASE_SECRET_KEY;
async function db(path){
 if(!url||!key) throw new Error('Database not configured');
 const r=await fetch(new URL('/rest/v1/'+path,url),{headers:{apikey:key,...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})},signal:AbortSignal.timeout(8000)});
 if(!r.ok) throw new Error('Database unavailable');
 return r.json();
}
app.get('/api/health',async(req,res)=>{
 try{await db('dolci_categorias?select=id&limit=1');res.json({status:'ok',database:'ok'});}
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
app.get('/api/agenda',async(req,res)=>res.json(await db('dolci_agenda?select=data,disponivel&data=gte.'+new Date().toISOString().slice(0,10)+'&order=data&limit=90')));
app.post('/api/pedidos',rateLimit({windowMs:60000,limit:5}),async(req,res)=>{
 const b=req.body||{}, a=b.endereco;
 const invalid=()=>res.status(400).json({erro:'Confira os dados da encomenda'});
 if(!txt(b.nome_cliente,120)||!optional(b.telefone,25)||!['entrega','retirada'].includes(b.recebimento)||!optional(b.observacoes,500)||!['pix','dinheiro','cartao','a_combinar'].includes(b.preferencia_pagamento)||!Array.isArray(b.itens)||b.itens.length<1||b.itens.length>30)return invalid();
 if(b.recebimento==='entrega'&&(!a||!['rua','numero','bairro','cidade','uf','cep'].every(k=>txt(a[k],120))||! /^\d{5}-?\d{3}$/.test(a.cep)||!optional(a.complemento,150)||!optional(a.referencia,150)))return invalid();
 if(b.data_desejada!=null&&(!/^\d{4}-\d{2}-\d{2}$/.test(b.data_desejada)||b.data_desejada<new Date().toISOString().slice(0,10)))return invalid();
 if(b.horario_desejado!=null&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.horario_desejado))return invalid();
 if(b.itens.some(i=>!i||!uuid(i.produto_id)||(i.variacao_id!=null&&!uuid(i.variacao_id))||!Number.isInteger(i.quantidade)||i.quantidade<1||i.quantidade>100||!optional(i.observacoes,300)))return invalid();
 if(new Set(b.itens.map(i=>i.produto_id)).size!==b.itens.length)return res.status(400).json({erro:'Agrupe as quantidades de cada produto'});
 const numero=process.env.WHATSAPP_NUMBER;
 if(!/^\d{10,15}$/.test(numero||''))return res.status(503).json({erro:'WhatsApp não configurado'});
 const d={nome_cliente:b.nome_cliente,telefone:b.telefone||null,recebimento:b.recebimento,endereco:b.recebimento==='entrega'?Object.fromEntries(['cep','rua','numero','bairro','cidade','uf','complemento','referencia'].map(k=>[k,a[k]||''])):null,data_desejada:b.data_desejada||null,horario_desejado:b.horario_desejado||null,observacoes:b.observacoes||null,preferencia_pagamento:b.preferencia_pagamento,itens:b.itens.map(i=>({produto_id:i.produto_id,variacao_id:i.variacao_id||null,quantidade:i.quantidade,observacoes:i.observacoes||null}))};
 if(!url||!key)return res.status(503).json({erro:'Banco indisponível'});
 const r=await fetch(new URL('/rest/v1/rpc/dolci_criar_pedido',url),{method:'POST',headers:{apikey:key,'Content-Type':'application/json',...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})},body:JSON.stringify({d}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)return res.status(r.status>=500?503:422).json({erro:'Não foi possível registrar a encomenda. Confira disponibilidade e preços.'});
 const p=await r.json(), brl=n=>Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const msg=['Olá, Dolcigochi! Gostaria de confirmar minha encomenda #'+p.codigo,'Cliente: '+d.nome_cliente,...p.itens.map(i=>i.quantidade+'x '+i.nome+' — '+brl(i.subtotal)+'\n'+Object.values(i.especificacoes||{}).filter(Boolean).join(' / ')+(i.observacoes?'\nObs: '+i.observacoes:'')),'Subtotal: '+brl(p.subtotal),'Recebimento: '+d.recebimento,...(d.endereco?[Object.values(d.endereco).filter(Boolean).join(', '),'Taxa de entrega: a combinar']:[]),'Data: '+(d.data_desejada||'a combinar'),'Horário: '+(d.horario_desejado||'a combinar'),'Pagamento: '+d.preferencia_pagamento,'Observações: '+(d.observacoes||'nenhuma'),'Aguardo confirmação!'].join('\n');
 res.status(201).json({codigo:p.codigo,subtotal:p.subtotal,status:'aguardando_confirmacao',whatsapp_url:'https://wa.me/'+numero+'?text='+encodeURIComponent(msg)});
});


async function admin(req,res,next){
 const token=req.headers.authorization;
 if(!token||!/^Bearer [^\s]+$/.test(token))return res.status(401).json({erro:'Autenticação necessária'});
 const r=await fetch(new URL('/auth/v1/user',url),{headers:{apikey:process.env.SUPABASE_PUBLISHABLE_KEY||key,Authorization:token},signal:AbortSignal.timeout(8000)});
 if(!r.ok)return res.status(401).json({erro:'Sessão inválida'});
 const u=await r.json();
 if(!uuid(u.id))return res.sendStatus(401);
 const profiles=await db('dolci_perfis?select=administrador&usuario_id=eq.'+u.id);
 if(profiles[0]?.administrador!==true)return res.status(403).json({erro:'Acesso restrito'});
 res.set('Cache-Control','no-store');next();
}
async function write(path,method,body){
 const r=await fetch(new URL('/rest/v1/'+path,url),{method,headers:{apikey:key,'Content-Type':'application/json',Prefer:'return=representation',...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw new Error('Database write failed');
 return r.json();
}
app.use('/api/admin',admin);
app.get('/api/admin/produtos',async(req,res)=>res.json(await db('dolci_produtos?select=*,dolci_imagens_produtos(*),dolci_variacoes_produtos(*)&order=nome')));
app.get('/api/admin/pedidos',async(req,res)=>res.json(await db('dolci_pedidos?select=*,dolci_itens_pedido(*)&order=criado_em.desc&limit=100')));
app.get('/api/admin/dashboard',async(req,res)=>{
 const [produtos,pedidos]=await Promise.all([db('dolci_produtos?select=id,ativo,preco&limit=1000'),db('dolci_pedidos?select=id,status,subtotal&order=criado_em.desc&limit=100')]);
 res.json({produtos:produtos.length,ativos:produtos.filter(p=>p.ativo).length,sem_preco:produtos.filter(p=>p.preco===null).length,pedidos_recentes:pedidos.length,aguardando:pedidos.filter(p=>p.status==='aguardando_confirmacao').length});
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
app.patch('/api/admin/pedidos/:id',async(req,res)=>{
 if(!uuid(req.params.id))return res.sendStatus(400);
 const b=req.body||{},d={};
 if('status' in b){if(!['aguardando_confirmacao','confirmado','em_producao','pronto','saiu_para_entrega','concluido','cancelado'].includes(b.status))return res.sendStatus(400);d.status=b.status;}
 if('pagamento_status' in b){if(!['pendente','pago','estornado'].includes(b.pagamento_status))return res.sendStatus(400);d.pagamento_status=b.pagamento_status;}
 if('taxa_entrega' in b){if(b.taxa_entrega!==null&&(!Number.isFinite(b.taxa_entrega)||b.taxa_entrega<0||b.taxa_entrega>99999))return res.sendStatus(400);d.taxa_entrega=b.taxa_entrega;}
 if(!Object.keys(d).length)return res.sendStatus(400);
 const rows=await write('dolci_pedidos?id=eq.'+req.params.id,'PATCH',d);
 if(!rows.length)return res.sendStatus(404);res.json(rows[0]);
});
app.post('/api/auth/login',rateLimit({windowMs:60000,limit:5}),async(req,res)=>{
 const {email:login,senha}=req.body||{};
 const email=typeof login==='string'&&login.trim().toLowerCase()==='admin'?'admin@dolcigochi.com':login;
 if(!txt(email,254)||!txt(senha,256))return res.sendStatus(400);
 const pk=process.env.SUPABASE_PUBLISHABLE_KEY;
 if(!pk)return res.status(503).json({erro:'Autenticação não configurada'});
 const r=await fetch(new URL('/auth/v1/token?grant_type=password',url),{method:'POST',headers:{apikey:pk,'Content-Type':'application/json'},body:JSON.stringify({email,password:senha}),signal:AbortSignal.timeout(8000)});
 if(!r.ok)return res.status(401).json({erro:'Credenciais inválidas'});
 const d=await r.json();
 const profiles=await db('dolci_perfis?select=administrador&usuario_id=eq.'+d.user.id);
 if(profiles[0]?.administrador!==true)return res.sendStatus(403);
 res.set('Cache-Control','no-store').json({access_token:d.access_token,expires_in:d.expires_in});
});

app.use((err,req,res,next)=>{console.error('API error',err.name);res.status(500).json({erro:'Erro interno'});});
if(!process.env.VERCEL)app.listen(Number(process.env.PORT||3000));
export default app;
