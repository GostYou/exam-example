const $=id=>document.getElementById(id), root=$('root')
const money=n=>(n/100).toLocaleString('ru-RU',{style:'currency',currency:'RUB'})
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const button=(text,action,style='')=>`<button class="${style}" onclick="${action}">${text}</button>`
const photo=p=>`<img alt="" src="/img/${esc(p.image)}" onerror="this.onerror=null;this.src='/img/picture.png'">`
const price=p=>`<div class="price">${money(p.cost)} ${p.discount?'<del>'+money(p.price)+'</del> <span class="tag">−25%</span>':''}</div>`
let token='', user, products, clients, today, staff, admin, cart={}, sales=[], client='', query='',category='',sort='',busy=false
const count=()=>Object.values(cart).reduce((a,b)=>a+b,0)
let selectedSize='',orderQuery='',catalogY=0,noticeTimer
const norm=s=>s.toLowerCase().replaceAll('ё','е').trim()
function notify(message){
 const box=$('notice')
 box.textContent=message
 box.hidden=false
 clearTimeout(noticeTimer)
 noticeTimer=setTimeout(()=>box.hidden=true,4500)
}
function remember(){
 try{sessionStorage.setItem('shoeShop',JSON.stringify({token,cart,client,query,category,sort,selectedSize}))}catch{}
}
function resetSession(){
 token='';cart={};client=query=category=sort=selectedSize=orderQuery='';catalogY=0
 user=null;sales=[];remember();login()
}
async function api(action,data={}){
 const previous=token
 const res=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-Session':token},body:JSON.stringify(data)})
 const body=await res.json()
 if(previous!==token)throw Error('Сеанс изменился')
 if(!res.ok){
  if(body.error==='Войдите заново')resetSession()
  throw Error(body.error)
 }
 return body
}
window.onunhandledrejection=e=>notify(e.reason?.message==='Failed to fetch'?'Нет связи с приложением. Проверьте терминал и обновите страницу.':e.reason.message)
window.onpagehide=remember
function login(){
 history.replaceState(null,'','#login')
 $('account').innerHTML=''
 document.title='Чудо Обувь · Вход'
 root.innerHTML=`<section class="login"><img src="/img/logo.png" alt="Чудо Обувь">
 <form class="box" onsubmit="event.preventDefault();enter($('login').value.trim())">
 <h1>Вход в магазин</h1><label for="login">Логин</label>
 <input id="login" required autofocus autocomplete="username" autocapitalize="none" spellcheck="false" pattern="[a-zA-Z0-9_]+" title="Проверьте английскую раскладку" placeholder="Введите логин">
 <button class="primary">Войти</button><button type="button" onclick="enter('')">Продолжить как гость</button>
 <small>Без пароля. Гости могут просматривать модели и размеры.</small></form></section>`
 $('login').oninput=e=>e.target.value=e.target.value.trim()
}
async function enter(login){
 if(busy)return
 busy=true
 try{
  const data=await api('login',{login})
  apply(data);remember();go('catalog',true)
 }finally{busy=false}
}
function apply(data){
 token=data.token;user=data.user;admin=user.role==='Администратор';staff=admin||user.role==='Менеджер'
 products=data.products;clients=data.clients;today=data.today
}
async function refresh(){apply(await api('catalog'))}
async function logout(){
 if(count()&&!confirm('Выйти и очистить корзину?'))return
 if(busy)return
 busy=true
 try{await api('logout');resetSession()}finally{busy=false}
}
function go(route,replace=false){
 if(!user)return
 if(location.hash==='#catalog')catalogY=window.scrollY
 history[replace?'replaceState':'pushState'](null,'','#'+route)
 return renderRoute()
}
async function renderRoute(){
 if(!user)return login()
 const route=location.hash.slice(1)
 if(route==='basket'&&user.login){
  basket()
  return
 }
 if(route==='orders'&&user.login)return orders()
 if(route.startsWith('order/')&&user.login)return orders(+route.split('/')[1])
 if(route.startsWith('item/'))return detail(+route.split('/')[1])
 if(route!=='catalog')history.replaceState(null,'','#catalog')
 catalog()
}
window.onpopstate=renderRoute
history.scrollRestoration='manual'
function page(title,body,actions=''){
 document.title='Чудо Обувь · '+title
 $('account').innerHTML=`<div><b>${esc(user.fio)}</b><br>${user.login?user.role:''}</div>`+button(user.login?'Выйти':'Войти','logout()')
 root.innerHTML=`<div class="row"><h1>${title}</h1><div class="tools">${actions}</div></div>`+body
 window.scrollTo(0,0)
}
const basketButton=()=>user.login?button('Корзина · '+count(),"go('basket')",'primary'):''
const back=()=>button('← В каталог',"go('catalog')")
function newOrder(){
 if(count()&&!confirm('Начать новый заказ и очистить текущую корзину?'))return
 cart={};client=query=category=sort=selectedSize='';catalogY=0
 remember();go('catalog')
}
function clearFilters(){
 category=query=sort=selectedSize='';catalogY=0;catalog()
}
function catalog(){
 const categories=[...new Set(products.map(p=>p.category))]
 const sizes=[...new Set(products.flatMap(p=>p.sizes.map(s=>s.size)))].sort((a,b)=>a-b)
 const options=arr=>arr.map(x=>'<option>'+esc(x)+'</option>').join('')
 page('Каталог обуви',(user.login?`<div class="tools filters">
 <input type="search" aria-label="Поиск" id="search" placeholder="Название, бренд или описание">
 <select aria-label="Категория" id="category"><option value="">Все категории</option>${options(categories)}</select>
 <select aria-label="Размер" id="filterSize"><option value="">Все размеры</option>${options(sizes)}</select>
 <select aria-label="Сортировка" id="sort"><option value="">По умолчанию</option><option value="1">Сначала дешевле</option><option value="-1">Сначала дороже</option></select>
 <button onclick="clearFilters()">Сбросить</button></div>`:'')+'<p class="muted" id="found"></p><div class="grid" id="cards"></div>',
 (user.login?button(staff?'Заказы':'Мои заказы',"go('orders')"):'')+basketButton())
 if(user.login){
  for(const [id,value] of Object.entries({search:query,category,sort,filterSize:selectedSize})){
   const field=$(id)
   field.value=value
   field.oninput=()=>{
    query=$('search').value;category=$('category').value;sort=$('sort').value;selectedSize=$('filterSize').value
    catalogY=0;drawCards()
   }
  }
 }
 drawCards();window.scrollTo(0,catalogY)
}
function drawCards(){
 remember()
 const terms=norm(query).split(/\s+/)
 const result=products.filter(p=>{
  const text=norm([p.title,p.description,p.maker,p.material,p.kind,p.category].join(' '))
  return (!category||p.category===category)&&terms.every(w=>text.includes(w))&&
   (!selectedSize||p.sizes.some(s=>s.size==selectedSize&&s.qty>0))
 })
 if(sort)result.sort((a,b)=>sort*(a.cost-b.cost))
 $('found').textContent='Показано '+result.length+' из '+products.length+' моделей'
 $('cards').innerHTML=result.map(p=>`<button onclick="go('item/${p.id}')" class="card ${p.qty<=3?'low':''}">
 <div class="visual">${photo(p)}<span class="stock">${p.qty>5?'Много':p.qty?'Мало':'Нет в наличии'} · ${p.qty}</span></div>
 <small>${esc(p.category)} · ${esc(p.maker)}</small><strong>${esc(p.title)}</strong>
 <small class="material">${esc(p.material)}</small>
 <div class="sizes">${p.sizes.filter(s=>s.qty).map(s=>`<span class="${selectedSize==s.size?'chosen':''}">${s.size}</span>`).join('')}</div>
 <div class="row">${price(p)}<span aria-hidden="true">→</span></div></button>`).join('')||'<div class="box">Ничего не найдено. Попробуйте другой размер или сбросьте фильтры.</div>'
}
async function detail(id){
 await refresh()
 if(location.hash!=='#item/'+id)return
 const p=products.find(x=>x.id===id)
 if(!p)return go('catalog',true)
 const available=p.sizes.filter(s=>s.qty>(cart[s.id]||0))
 page('Карточка товара',`<section class="detail">${photo(p)}<div>
 <p>${esc(p.category)} / ${esc(p.kind)} · ${esc(p.maker)}</p><h2>${esc(p.title)}</h2>
 ${price(p)}<br><p>${esc(p.description)}</p><p><b>Состав</b><br>${esc(p.material)}</p>
 <p>Размерный ряд · ${p.sizes.map(s=>s.size).join(' / ')}</p>
 <p>Доступные размеры · ${available.map(s=>s.size).join(', ')||'нет'}</p>
 ${user.login&&available.length?`<form class="tools" id="add"><select aria-label="Размер" id="size">${available.map(s=>`<option value="${s.id}" ${selectedSize==s.size?'selected':''}>${s.size} · остаток ${s.qty-(cart[s.id]||0)}</option>`).join('')}</select>
 <input id="qty" aria-label="Количество" type="number" min="1" value="1" required><button class="primary">В корзину</button></form>`:user.login?'<p>Свободных пар нет. Проверьте уже добавленные товары в корзине.</p>':button('Войти для заказа','logout()','primary')}</div></section>`,back()+basketButton())
 if(!$('add'))return
 const size=$('size'),qty=$('qty')
 size.onchange=()=>{qty.max=available.find(s=>s.id==size.value).qty-(cart[size.value]||0);qty.value=1}
 size.onchange()
 $('add').onsubmit=e=>{e.preventDefault();cart[size.value]=(cart[size.value]||0)+Number(qty.value);remember();go('basket')}
}
function basket(){
 const items=[]
 let lines='',changed=false,blocked=false
 for(const p of products)for(const s of p.sizes){
  if(!cart[s.id])continue
  if(cart[s.id]>s.qty&&s.qty){cart[s.id]=s.qty;changed=true}
  if(!s.qty)blocked=true
  items.push({id:s.id,qty:cart[s.id],cost:p.cost,max:s.qty})
  lines+=`<div class="line ${s.qty?'':'low'}">${photo(p)}<div class="grow"><b>${esc(p.title)}</b><br>Размер ${s.size} · ${money(p.cost)} за пару</div>
  ${s.qty?`<div class="step"><button aria-label="Уменьшить" id="minus${s.id}">−</button><input id="n${s.id}" aria-label="Количество" type="number" min="1" max="${s.qty}" required value="${cart[s.id]}"><button aria-label="Увеличить" id="plus${s.id}">+</button></div>`:'Нет в наличии'}
  <b id="total${s.id}"></b><button id="remove${s.id}">Убрать</button></div>`
 }
 page('Корзина',lines?`${staff?`<label>Клиент <select id="client"><option value="">Выберите клиента</option>${clients.map(c=>`<option value="${c.login}">${esc(c.fio)}</option>`).join('')}</select></label>`:esc(user.fio)}
 ${lines}<p id="warning" role="status"></p><div class="row sale"><strong id="grand"></strong>${button('Очистить','clearCart()')}<button class="primary" id="buy">Оформить заказ</button></div>`:'Корзина пока пуста.',back())
 remember()
 if(!lines)return
 if(staff){
  $('client').value=client
  $('client').onchange=e=>{client=e.target.value;remember()}
 }
 if(changed)notify('Количество уменьшено до доступного остатка.')
 let total
 function recalc(){
  total=0
  let warning=blocked?'Уберите позиции, которых больше нет на складе.':''
  for(const item of items){
   const {id,max,cost}=item
   if(!max)continue
   const qty=Number($('n'+id).value)
   $('minus'+id).disabled=qty<=1
   $('plus'+id).disabled=qty>=max
   if(!Number.isInteger(qty)||qty<1||qty>max){
    warning='Укажите целое количество от 1 до '+max
    $('total'+id).textContent='—';continue
   }
   item.qty=cart[id]=qty
   total+=qty*cost
   $('total'+id).textContent=money(qty*cost)
  }
  $('warning').textContent=warning
  $('buy').disabled=!!warning||busy
  $('grand').textContent=warning?'Проверьте корзину':'Итого · '+money(total)
  remember()
 }
 for(const {id,max} of items){
  $('remove'+id).onclick=()=>{delete cart[id];basket()}
  if(!max)continue
  const field=$('n'+id)
  field.oninput=recalc
  $('minus'+id).onclick=()=>{field.stepDown();recalc()}
  $('plus'+id).onclick=()=>{field.stepUp();recalc()}
 }
 recalc()
 $('buy').onclick=async()=>{
  if(staff&&!client)return notify('Выберите клиента')
  recalc()
  if($('buy').disabled||!confirm('Оформить заказ на '+money(total)+'?'))return
  busy=true;root.inert=true
  try{
   const result=await api('create',{client,items})
   cart={};client='';orderQuery='';remember()
   notify('Заказ №'+result.id+' оформлен · '+money(result.total))
   await refresh();await go('order/'+result.id,true)
  }catch(e){
   notify(e.message)
   if(user&&count()){await refresh();if(location.hash==='#basket')basket()}
   else if(user)go('orders',true)
  }finally{busy=false;root.inert=false;if($('buy')&&!$('warning').textContent)$('buy').disabled=false}
 }
}
function clearCart(){
 if(confirm('Убрать все товары?')){cart={};client='';remember();go('catalog',true)}
}
async function orders(id){
 const route=location.hash
 sales=await api(staff?'orders':'mine')
 if(route!==location.hash)return
 if(id&&sales.some(o=>o.id===id))return showOrder(id)
 if(id){notify('Заказ уже недоступен');history.replaceState(null,'','#orders')}
 page(staff?'Заказы':'Мои заказы','<input type="search" id="orderSearch" placeholder="Номер, дата или ФИО" aria-label="Найти заказ"><section id="sales"></section>',back()+(staff?button('Новый заказ',"newOrder()",'primary'):'')+basketButton())
 const field=$('orderSearch')
 field.value=orderQuery
 field.oninput=()=>{
  orderQuery=field.value
  $('sales').innerHTML=sales.filter(o=>norm('№'+o.id+' '+o.fio+' '+o.day.split('-').reverse().join('.')).includes(norm(orderQuery))).map(o=>`<div class="line"><b>№ ${o.id}</b>${o.day.split('-').reverse().join('.')}<div class="grow">${esc(o.fio)}</div>
  <strong>${money(o.total)}</strong>${button('Состав',"go('order/"+o.id+"')")}${staff?button('Удалить','removeOrder('+o.id+')','danger'):''}</div>`).join('')||'<p>Заказов не найдено</p>'
 }
 field.oninput()
}
async function mutate(action,data){
 if(busy)return
 busy=true;root.inert=true
 try{
  await api(action,data)
  notify(action==='delete'?'Заказ удалён. Товары возвращены на склад.':'Изменения сохранены')
  await refresh();await go('orders',true)
 }finally{busy=false;root.inert=false}
}
function removeOrder(id){
 if(confirm('Удалить заказ №'+id+' и вернуть товары на склад?'))return mutate('delete',{id})
}
function showOrder(id){
 const o=sales.find(x=>x.id===id)
 page('Заказ №'+id,`<h2>${esc(o.fio)}</h2>
 <form id="edit">Дата заказа <input type="date" id="day" required value="${o.day}" max="${today}" ${admin?'':'disabled'}>
 ${o.items.map(i=>`<div class="line">${photo(products.find(p=>p.sizes.some(s=>s.id===i.item)))}<div class="grow">${esc(i.maker)} | ${esc(i.title)}<br>Размер ${i.size}</div>
 ${i.qty} × ${money(i.price)} <b>${money(i.qty*i.price)}</b>
 ${admin&&o.items.length>1?`<label><input type="checkbox" value="${i.item}"> Удалить</label>`:''}</div>`).join('')}
 <div class="row sale"><strong id="sum">Итого · ${money(o.total)}</strong>${admin?'<button class="primary">Сохранить изменения</button>':''}</div></form>`,button('← К заказам',"go('orders')")+back())
 if(!admin)return
 const removed=()=>Array.from(document.querySelectorAll('#edit input:checked'),x=>+x.value)
 $('edit').onchange=()=>{
  const total=o.items.reduce((v,i)=>v+(removed().includes(i.item)?0:i.qty*i.price),0)
  $('sum').textContent='Итого · '+money(total)
 }
 $('edit').onsubmit=e=>{
  e.preventDefault()
  const remove=removed(),day=$('day').value
  if(remove.length===o.items.length)return notify('Оставьте хотя бы одну позицию или удалите весь заказ.')
  if(day===o.day&&!remove.length)return notify('Изменений нет')
  if(confirm('Сохранить изменения? Позиций к удалению — '+remove.length))return mutate('edit',{id,day,remove})
 }
}
async function start(){
 let state
 try{state=JSON.parse(sessionStorage.getItem('shoeShop'))}catch{}
 if(!state?.token)return login()
 ;({token,cart,client,query,category,sort,selectedSize}=state)
 try{
  await refresh()
 }catch(e){
  if(token){login();notify('Нет связи. Проверьте сервер и обновите страницу.')}
  return
 }
 await renderRoute()
}
start()
