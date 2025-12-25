import { apiGET } from '../../api.js';
import { $ } from '../../utils.js';
import { openView } from '../../router.js';

export async function init(){
  const qa = $('#quickActionsAdmin');
  if(qa){
    qa.innerHTML='';
    const mk = (label, view) => { const b=document.createElement('button'); b.className='btn'; b.textContent=label; b.onclick=()=>openView(view); return b; };
    qa.appendChild(mk('Открыть пациентов','patients'));
    qa.appendChild(mk('Открыть врачей','doctors'));
    qa.appendChild(mk('Все приёмы','appointments'));
    qa.appendChild(mk('Медкарты','medcards'));
  }
}
export async function load(){
  try{ const pats = await apiGET('/patients/'); $('#mPatients').textContent = Array.isArray(pats)? pats.length : '—'; }catch{ $('#mPatients').textContent='—'; }
  try{ const docs = await apiGET('/doctors/');  $('#mDoctors').textContent  = Array.isArray(docs)? docs.length  : '—'; }catch{ $('#mDoctors').textContent='—'; }
  try{ const apps = await apiGET('/appointments/'); $('#mApps').textContent = Array.isArray(apps)? apps.length : '—'; }catch{ $('#mApps').textContent='—'; }
}
