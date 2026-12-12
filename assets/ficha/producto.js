'use strict';
(()=>{
const p=JSON.parse(document.body.dataset.product);
const variants=p.variants, sizes=Array.isArray(p.sizes)&&p.sizes.length ? p.sizes : ['XS','S','M','L','XL','XXL'];
const el=id=>document.getElementById(id);
const official='https://www.nukawastudio.com';
const gallery='https://nukawastudio-galeria-publicada.unitedguide1.chatgpt.site';
let variant=variants[0], size='', mode='look';
const path=v=>'/assets/images/'+v[2];
const value=Number(p.price.replace(',','.'));
const analytics={content_name:p.name,content_category:p.family,content_type:'product',value,currency:'USD'};
function meta(event,fields){try{if(typeof window.fbq==='function')window.fbq('track',event,fields)}catch{}}
function google(event,fields){try{if(typeof window.gtag==='function')window.gtag('event',event,fields)}catch{}}
function contact(help=false){
  const lines=[help?'Hola, ¿me ayudan a elegir la talla de este modelo: '+p.name+'?':size?'Hola, quiero pedir: '+p.name+'. ¿Me confirman disponibilidad y envío?':'Hola, quisiera consultar disponibilidad y envío de este modelo: '+p.name+'.','Precio: $'+p.price+' USD','Color: '+variant[1]];
  if(size)lines.push((help?'Talla que estoy considerando: ':'Talla: ')+size);
  if(help)lines.push('Todavía tengo dudas sobre las medidas.');
  if(p.shippingPromo&&!help)lines.push('¿Sigue vigente el envío incluido y aplica a mi destino?');
  lines.push('Foto: '+official+path(variant));
  return 'https://wa.me/593968604535?text='+encodeURIComponent(lines.join('\n'));
}
function button(container,name,onClick){
 const b=document.createElement('button');b.type='button';b.setAttribute('aria-pressed','false');b.textContent=name;
 b.addEventListener('click',onClick);container.append(b);return b;
}
for(const v of variants){
 const b=button(el('colors'),v[1],()=>{variant=v;render(true);});
 b.dataset.value=v[1];const im=document.createElement('img');im.src=path(v);im.alt='';im.width=44;im.height=44;im.loading='lazy';im.decoding='async';b.prepend(im);
}
for(const s of sizes)button(el('sizes'),s,()=>{size=size===s?'':s;render(true);if(size)meta('AddToCart',{...analytics,size});}).dataset.value=s;
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.view;render(false);}));
function render(announce){
  const src=path(variant);
  if(el('hero').getAttribute('src')!==src)el('hero').src=src;
  el('hero').alt=(mode==='detail'?'Acercamiento de ':'')+p.name+' en '+variant[1];
  el('frame').classList.toggle('detail',mode==='detail');
  el('caption').textContent=p.captionColorOnly ? variant[1] : (mode==='detail'?'Acercamiento de la foto · ':p.name+' · ')+variant[1];
  el('color').textContent=variant[1];el('size').textContent=size||'Sin elegir';
  document.querySelectorAll('#colors button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value===variant[1])));
  document.querySelectorAll('#sizes button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value===size)));
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===mode)));
  el('guide').href='/guia-tallas/?prenda='+encodeURIComponent(p.id)+'&color='+encodeURIComponent(variant[1]);
  for(const id of ['buy','dock-buy']){
    const cta=el(id);
    cta.href=contact();
    if(!cta.dataset.keepLabel)cta.textContent=size?'Pedir por WhatsApp':'Consultar por WhatsApp';
  }
  el('help').href=contact(true);el('dock-selection').textContent=variant[1]+(size?' · '+size:'');
  if(announce)el('announce').textContent='Color '+variant[1]+(size?', talla '+size:', sin talla elegida')+'.';
}
render(false);meta('ViewContent',analytics);
for(const id of ['buy','dock-buy','help'])el(id).addEventListener('click',()=>{
  const help=id==='help';
  if(!help&&size)meta('InitiateCheckout',analytics);
  meta('Contact',{content_name:p.name,content_category:p.family,contact_method:'whatsapp',page:location.pathname});
  google(p.event,{event_category:'conversion',event_label:p.label,color_seleccionado:variant[1],talla_seleccionada:size,ubicacion_boton:id});
});
if('IntersectionObserver' in window)new IntersectionObserver(([entry])=>{
 el('dock').hidden=entry.isIntersecting||entry.boundingClientRect.top>=0;
},{threshold:0.05}).observe(el('order'));
fetch(gallery+'/api/fotos',{credentials:'omit'}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(({photos})=>{
 if(!Array.isArray(photos))return;
 for(const photo of photos){
  if(!['taller','testimonios'].includes(photo.category)||!/^\/media\/(taller|testimonios)\/[a-f0-9-]{36}$/.test(photo.url||''))continue;
  const grid=el(photo.category+'-fotos'),figure=document.createElement('figure'),link=document.createElement('a'),img=document.createElement('img');
  link.href=gallery+photo.url;link.target='_blank';link.rel='noopener';img.src=link.href;img.alt=photo.alt||'';img.loading='lazy';img.decoding='async';
  link.append(img);figure.append(link);
  if(photo.caption){const cap=document.createElement('figcaption');cap.textContent=photo.caption;figure.append(cap);}
  grid.append(figure);grid.hidden=false;
 }
}).catch(()=>{});
})();
