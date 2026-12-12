'use strict';
(()=>{
const p=JSON.parse(document.body.dataset.product);
const variants=p.variants, sizes=Array.isArray(p.sizes)&&p.sizes.length ? p.sizes : ['XS','S','M','L','XL','XXL'];
const el=id=>document.getElementById(id);
const shippingClock=p.shippingPromo && el('shipping-clock');
const shippingLabel=shippingClock && el('shipping-label');
const shippingWindowSeconds=15*60;
let shippingEnds=shippingClock&&shippingLabel ? Date.now()+shippingWindowSeconds*1000 : null;
const official='https://www.nukawastudio.com';
const gallery='https://nukawastudio-galeria-publicada.unitedguide1.chatgpt.site';
let variant=variants[0], size='', mode='look';
const editorial=p.editorialPhotos && el('floral-editorial');
const editorialStrip=editorial && el('floral-strip');
const editorialCount=editorial && el('floral-count');
const editorialTotal=editorialStrip ? editorialStrip.querySelectorAll('img').length : 0;
let editorialVariant=null;
function editorialIndex(){
  if(!editorialStrip.clientWidth)return 0;
  return Math.max(0,Math.min(editorialTotal-1, Math.round(editorialStrip.scrollLeft/editorialStrip.clientWidth)));
}
function markEditorial(index){
  const position=index+1;
  const number=position+'/'+editorialTotal;
  if(editorialCount.textContent===number)return;
  editorialCount.textContent=number;
  editorialCount.setAttribute('aria-label','Foto '+position+' de '+editorialTotal+'. Mostrar siguiente foto');
}
function moveEditorial(index, motion){
  const next=Math.max(0,Math.min(editorialTotal-1,index));
  const behavior=motion&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant';
  editorialStrip.scrollTo({left:next*editorialStrip.clientWidth,behavior});
  if(behavior==='instant')markEditorial(next);
}
if(editorialCount&&editorialTotal){
  editorialCount.addEventListener('click',()=>moveEditorial((editorialIndex()+1)%editorialTotal,true));
  editorialStrip.addEventListener('scroll',()=>markEditorial(editorialIndex()),{passive:true});
  editorialStrip.addEventListener('keydown',e=>{
    const current=editorialIndex();
    const target={ArrowLeft:current-1,ArrowRight:current+1,Home:0,End:editorialTotal-1}[e.key];
    if(typeof target!=='number')return;
    e.preventDefault();
    moveEditorial(target,true);
  });
}
function renderEditorial(){
  if(!editorialCount||!editorialTotal)return;
  const photos=p.editorialPhotos?.[variant[0]];
  const show=Array.isArray(photos)&&photos.length===editorialTotal;
  editorial.hidden=!show;
  el('frame').hidden=show;
  el('floral-views').hidden=show;
  if(!show){editorialVariant=null;return;}
  if(editorialVariant===variant[0])return;
  const label=p.name+' en '+variant[1];
  const closeup={'abrigo-flowers':'Detalle de la sherpa y el aplique floral','jacket-flowers':'Detalle de la sherpa y el aplique floral','abrigo-botones':'Detalle de la textura y los botones','abrigo-sherpa':'Detalle de la textura de sherpa'}[p.id] || 'Detalle';
  const rear={'abrigo-flowers':'Vista de espalda y capucha','jacket-flowers':'Vista de espalda y cuello alto','abrigo-botones':'Vista de espalda y capucha','abrigo-sherpa':'Vista de espalda y cuello alto'}[p.id] || 'Vista de espalda';
  const descriptions=[label+' de cuerpo entero','Plano medio: '+label,closeup+': '+label,rear+': '+label];
  editorial.setAttribute('aria-label','Galería: '+label);
  [...editorialStrip.querySelectorAll('img')].forEach((img,i)=>{
    const src='/assets/images/'+photos[i];
    if(img.getAttribute('src')===src){img.alt=descriptions[i];return;}
    const replacement=document.createElement('img');
    replacement.width=Number(img.getAttribute('width'))||1024;replacement.height=Number(img.getAttribute('height'))||1536;
    replacement.alt=descriptions[i];replacement.decoding='async';
    if(i>0)replacement.loading='lazy';
    replacement.src=src;
    img.replaceWith(replacement);
  });
  editorialVariant=variant[0];
  moveEditorial(0,false);
}
const path=v=>'/assets/images/'+v[2];
const value=Number(p.price.replace(',','.'));
const analytics={content_name:p.name,content_category:p.family,content_type:'product',value,currency:'USD'};
function meta(event,fields){try{if(typeof window.fbq==='function')window.fbq('track',event,fields)}catch{}}
function google(event,fields){try{if(typeof window.gtag==='function')window.gtag('event',event,fields)}catch{}}
function contact(help=false){
  const lines=[help?'Hola, ¿me ayudan a elegir la talla de este modelo: '+p.name+'?':size?'Hola, quiero pedir: '+p.name+'. ¿Me confirman disponibilidad y envío?':'Hola, quisiera consultar disponibilidad y envío de este modelo: '+p.name+'.','Precio: $'+p.price+' USD','Color: '+variant[1]];
  if(size)lines.push((help?'Talla que estoy considerando: ':'Talla: ')+size);
  if(help)lines.push('Todavía tengo dudas sobre las medidas.');
  if(shippingEnds!==null&&Date.now()<shippingEnds&&!help)lines.push('¿Me confirman si el envío incluido aplica a mi destino?');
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
  renderEditorial();
  const src=path(variant);
  if(el('hero').getAttribute('src')!==src)el('hero').src=src;
  el('hero').alt=(mode==='detail'?'Acercamiento de ':'')+p.name+' en '+variant[1];
  el('frame').classList.toggle('detail',mode==='detail');
  const caption=el('caption');
  if(caption)caption.textContent=p.captionColorOnly ? variant[1] : (mode==='detail'?'Acercamiento de la foto · ':p.name+' · ')+variant[1];
  const colorPhrase=p.colorPhrases && el('color-phrase');
  if(colorPhrase)colorPhrase.textContent=p.colorPhrases[variant[0]]||p.intro;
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
if(shippingEnds!==null){
  let shippingInterval;
  function updateShipping(){
    const seconds=Math.min(shippingWindowSeconds,Math.max(0,Math.ceil((shippingEnds-Date.now())/1000)));
    shippingClock.textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
    const label=seconds>0?'Envío incluido por tiempo limitado':'Consulta el envío';
    if(shippingLabel.textContent!==label)shippingLabel.textContent=label;
    if(!seconds){
      clearInterval(shippingInterval);
      for(const id of ['buy','dock-buy'])el(id).href=contact();
    }
    return seconds;
  }
  shippingClock.hidden=false;
  if(updateShipping()>0)shippingInterval=setInterval(updateShipping,250);
  window.addEventListener('pageshow',event=>{
    if(!event.persisted)return;
    clearInterval(shippingInterval);
    shippingEnds=Date.now()+shippingWindowSeconds*1000;
    render(false);
    if(updateShipping()>0)shippingInterval=setInterval(updateShipping,250);
  });
}
for(const id of ['buy','dock-buy','help'])el(id).addEventListener('click',()=>{
  const help=id==='help';
  el(id).href=contact(help);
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
