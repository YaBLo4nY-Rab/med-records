import { apiGET } from '../../api.js';
import { $ } from '../../utils.js';

export async function load(){
  try{
    const data = await apiGET('/patients/');
    const tb = $('#patientsTable'); if(!tb) return; tb.innerHTML='';
    (data||[]).forEach(p=>{
      const tr=document.createElement('tr');
      tr.innerHTML=`<td>${p.id??''}</td><td>${p.full_name??''}</td><td>${p.birth_date??''}</td><td>${p.phone??''}</td><td>${p.policy_number??''}</td><td>${p.user_id??''}</td>`;
      tb.appendChild(tr);
    });
  }catch(e){ console.error(e); }
}
