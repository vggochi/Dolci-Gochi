(()=>{
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const money=n=>Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const selectors='#grid .prod,#doces .prod,.prods.casa .prod';
const originals=new Map([...document.querySelectorAll(selectors)].map(c=>[norm(c.querySelector('h3')?.textContent),c]));
const notice=document.createElement('p');notice.setAttribute('role','status');notice.style.cssText='text-align:center;color:inherit;font-weight:600';document.querySelector('.christmas-search-wrap')?.after(notice);
const make=(tag,cls,t)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(t!=null)e.textContent=t;return e};
let signature='',busy=false;
function card(p){
 const key=norm(p.nome),old=originals.get(key),c=old||make('article','prod');
 const target=old?.parentElement|| (p.sazonal?document.querySelector('#doces'):document.querySelector('.prods.casa'));
 if(!old){const photo=make('img');photo.alt=p.nome;photo.loading='lazy';const body=make('div','pb');body.append(make('h3'),make('p'),make('div','chips'));const order=make('a','btn','Fazer pedido');order.href='#contato';const add=make('button','add-cart','🛒 Adicionar ao carrinho');add.type='button';body.append(order,add);c.append(photo,body);target?.append(c);originals.set(key,c)}
 c.dataset.liveProduct=p.id;c.hidden=false;c.style.removeProperty('display');
 c.querySelector('h3').textContent=p.nome;if(p.descricao)c.querySelector('p').textContent=p.descricao;
 const body=c.querySelector('.pb');let chips=c.querySelector('.chips');if(!chips){chips=make('div','chips');body.insertBefore(chips,body.querySelector('.btn'))}
 chips.replaceChildren();if(p.peso_volume)chips.append(make('span','',p.peso_volume));chips.append(make('span','',p.preco==null?'A consultar':money(p.preco)));
 const imgs=(p.dolci_imagens_produtos||[]).slice().sort((a,b)=>a.ordem-b.ordem).filter(i=>/^https:\/\//i.test(i.url));const photo=c.querySelector('.ph,img');if(photo&&imgs.length){const set=u=>{if(photo.tagName==='IMG')photo.src=u;else photo.style.backgroundImage='url('+JSON.stringify(u)+')'};set(imgs[0].url);photo.onmouseenter=()=>set((imgs[1]||imgs[0]).url);photo.onmouseleave=()=>set(imgs[0].url)}
 const available=p.preco!=null&&p.estoque!==0;const add=c.querySelector('.add-cart'),order=c.querySelector('.btn');if(add){add.disabled=!available;add.textContent=available?'🛒 Adicionar ao carrinho':'Indisponível para encomenda'}if(order){order.href='#contato';order.removeAttribute('target');order.setAttribute('aria-disabled',String(!available));order.textContent=available?'Fazer pedido':'Indisponível'}
}
document.addEventListener('click',e=>{const a=e.target.closest('.prod .btn');if(a?.getAttribute('aria-disabled')==='true'){e.preventDefault();e.stopImmediatePropagation()}},true);
async function refresh(){if(busy)return;busy=true;try{const r=await fetch('/api/produtos',{cache:'no-store'});if(!r.ok)throw Error();const products=await r.json();if(!Array.isArray(products))throw Error();const next=JSON.stringify(products);if(next!==signature){const active=new Set(products.map(p=>norm(p.nome)));for(const [key,c] of originals)if(!active.has(key)){c.hidden=true;c.style.display='none'}products.forEach(card);signature=next;document.querySelector('#sweetSearch')?.dispatchEvent(new Event('input'))}notice.textContent=products.length?'':'Nenhum produto disponível no momento.'}catch{notice.textContent='Não foi possível atualizar o catálogo. Confira a disponibilidade antes de encomendar.'}finally{busy=false}}
refresh();setInterval(()=>{if(!document.hidden)refresh()},60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
})();