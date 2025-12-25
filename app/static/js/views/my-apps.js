import { apiGET } from '../../api.js';
import { $ } from '../../utils.js';

export async function load(){
  try{
    const items = await apiGET('/appointments/?patient_id=me').catch(()=>[]);
    const tb = $('#myAppsTable'); if(tb){ tb.innerHTML='';
      (items||[]).forEach(a=>{
        const tr=document.createElement('tr');
        const paid = a.payment_status === 'PAID' ? 'оплачено' : 'не оплачено';
        tr.innerHTML=`<td>${a.id}</td><td>${a.doctor_id}</td><td>${a.starts_at}</td><td>${a.ends_at}</td><td>${a.status}</td><td>${paid}</td>`;
        tb.appendChild(tr);
      });
    }
  }catch(e){ console.error(e); }
}
