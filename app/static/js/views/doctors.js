import { apiGET, apiSEND } from '../../api.js';
import { $, setStatus } from '../../utils.js';

export async function init(){
  $('#openDocModal')?.addEventListener('click', ()=> $('#docModal')?.classList.remove('hidden'));
  $('#closeDocModal')?.addEventListener('click', ()=> $('#docModal')?.classList.add('hidden'));
  $('#btnCreateDoctor')?.addEventListener('click', createDoctor);
}
export async function load(){ await loadDoctors(); }

async function loadDoctors(){
  try{
    const DOCTORS = await apiGET('/doctors/');
    const tb = $('#doctorsTable'); if(tb){ tb.innerHTML='';
      (DOCTORS||[]).forEach(d=>{
        const tr=document.createElement('tr');
        tr.innerHTML=`<td>${d.id??''}</td><td>${d.full_name??''}</td><td>${d.specialty??d.specialization??''}</td><td>${d.room??''}</td><td>${d.user_id??''}</td>`;
        tb.appendChild(tr);
      });
    }
  }catch(e){ console.error(e); }
}

async function createDoctor(){
  const full_name = $('#md_fullname').value.trim();
  const specialization = $('#md_spec').value.trim();
  const room = $('#md_room').value.trim() || null;
  const user_id = $('#md_user').value ? Number($('#md_user').value) : null;
  if(!full_name || !specialization){ setStatus('md_status','err','Заполните ФИО и специализацию'); return; }
  setStatus('md_status','muted','Создаю...');
  try{
    try{ await apiSEND('POST','/doctors/', { full_name, specialty: specialization, room, user_id }); }
    catch{ await apiSEND('POST','/doctors/create', { full_name, specialty: specialization, room, user_id }); }
    setStatus('md_status','ok','Создано');
    await loadDoctors();
    $('#docModal')?.classList.add('hidden');
  }catch(e){
    setStatus('md_status','err', e.message);
  }
}
