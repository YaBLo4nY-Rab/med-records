import { apiGET } from '../../api.js';
import { $ } from '../../utils.js';

export async function load(){
  try{
    const items = await apiGET('/appointments/');
    const tb = $('#appsTable'); if(!tb) return; tb.innerHTML='';
    (items||[]).forEach(a=>{
      const paid = a.payment_status === 'PAID' ? 'оплачено' : 'не оплачено';
      const tr=document.createElement('tr');
      tr.innerHTML=`<td>${a.id}</td><td>${a.patient_id}</td><td>${a.doctor_id}</td><td>${a.starts_at}</td><td>${a.ends_at}</td><td>${a.status}</td><td>${paid}</td>`;
      tb.appendChild(tr);
    });
  }catch(e){ console.error(e); }
}
