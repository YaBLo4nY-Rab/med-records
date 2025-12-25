import { $, $$ } from './utils.js';

const loadedCss = new Set();
function ensureCss(href){
  if(loadedCss.has(href)) return;
  const link = document.createElement('link');
  link.rel='stylesheet'; link.href=href;
  document.head.appendChild(link);
  loadedCss.add(href);
}

const registry = {
  // user
  'home-user':       { html:'/static/views/home-user.html',       css:'/static/css/views/home-user.css',       js:'/static/js/views/home-user.js' },
  'my-profile':      { html:'/static/views/my-profile.html',      css:'/static/css/views/my-profile.css',      js:'/static/js/views/my-profile.js' },
  'book':            { html:'/static/views/book.html',            css:'/static/css/views/book.css',            js:'/static/js/views/book.js' },
  'my-apps':         { html:'/static/views/my-apps.html',         css:'/static/css/views/my-apps.css',         js:'/static/js/views/my-apps.js' },
  'pay':             { html:'/static/views/pay.html',             css:'/static/css/views/pay.css',             js:'/static/js/views/pay.js' },
  'medcard':         { html:'/static/views/medcard.html',         css:'/static/css/views/medcard.css',         js:'/static/js/views/medcard.js' },
  // admin
  'dashboard-admin': { html:'/static/views/dashboard-admin.html', css:'/static/css/views/dashboard-admin.css', js:'/static/js/views/dashboard-admin.js' },
  'patients':        { html:'/static/views/patients.html',        css:'/static/css/views/patients.css',        js:'/static/js/views/patients.js' },
  'doctors':         { html:'/static/views/doctors.html',         css:'/static/css/views/doctors.css',         js:'/static/js/views/doctors.js' },
  'appointments':    { html:'/static/views/appointments.html',    css:'/static/css/views/appointments.css',    js:'/static/js/views/appointments.js' },
  'medcards':        { html:'/static/views/medcards.html',        css:'/static/css/views/medcards.css',        js:'/static/js/views/medcards.js' },
};

let current = null;
export async function openView(name, ctx){
  if(current === name) return;
  const entry = registry[name];
  if(!entry) throw new Error('Unknown view: ' + name);

  ensureCss(entry.css);

  const html = await (await fetch(entry.html, {cache:'no-store'})).text();
  const host = $('#app');
  host.innerHTML = html;
  host.classList.add('view-root');

  const mod = await import(entry.js);
  if(mod.init) await mod.init(ctx||{});
  if(mod.load) await mod.load(ctx||{});

  current = name;

  $$('#menu .item').forEach(a => a.classList.toggle('active', a.dataset.view === name));
}

export function addMenuItem(view, title){
  const a=document.createElement('a');
  a.href='javascript:void(0)'; a.setAttribute('role','button'); a.setAttribute('tabindex','0');
  a.dataset.view=view; a.className='item'; a.textContent=title;
  a.addEventListener('click', (e)=>{ e.preventDefault(); openView(view); });
  a.addEventListener('keydown', (e)=>{ if(e.key==='Enter' || e.key===' ') { e.preventDefault(); openView(view); }});
  $('#menu').appendChild(a);
}

export function clearMenu(){ const menu=$('#menu'); if(menu) menu.innerHTML=''; }
