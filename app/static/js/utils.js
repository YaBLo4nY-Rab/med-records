export const $ = (q, root=document) => root.querySelector(q);
export const $$ = (q, root=document) => Array.from(root.querySelectorAll(q));

export function setText(id, text){ const el = document.getElementById(id); if(el) el.textContent = text; }
export function setStatus(id, cls, msg){ const el = document.getElementById(id); if(!el) return; el.className = 'status '+(cls||'muted'); el.textContent = msg || ''; }

export function computeAge(iso){
  if(!iso) return '—';
  const [y,m,d] = iso.split('-').map(Number);
  const birth = new Date(y,(m-1),d);
  const now = new Date();
  let a = now.getFullYear()-birth.getFullYear();
  const adj = (now.getMonth()<birth.getMonth()) || (now.getMonth()===birth.getMonth() && now.getDate()<birth.getDate());
  return a - (adj?1:0);
}
