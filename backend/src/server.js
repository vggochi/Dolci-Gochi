import express from 'express';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
const app=express();
app.use(helmet());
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
app.use((err,req,res,next)=>{console.error('API error',err.name);res.status(500).json({erro:'Erro interno'});});
if(!process.env.VERCEL)app.listen(Number(process.env.PORT||3000));
export default app;
