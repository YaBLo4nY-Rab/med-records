import { apiGET, apiSEND } from '../../api.js';
import { $, setStatus } from '../../utils.js';

let MY_APPS = [];

export async function init(){
  $('#btnPay')?.addEventListener('click', pay);
}
export async function load(){ await refreshUnpaid(); }

async function refreshUnpaid(){
  MY_APPS = await apiGET('/appointments/').catch(()=>[]);
  const sel = $('#pay_app'); if(sel){ sel.innerHTML='';
    (MY_APPS||[]).forEach(a=>{
      if(a.payment_status !== 'PAID'){
        const o=document.createElement('option');
        o.value=a.id; o.textContent=`#${a.id} • ${a.starts_at}`;
        sel.appendChild(o);
      }
    });
  }
}

async function pay(){
  const appId = parseInt($('#pay_app').value,10);
  const amountRub = parseInt($('#pay_amount').value,10);
  if(!appId || !amountRub){ setStatus('payStatus','err','Выберите приём и сумму'); return; }
  setStatus('payStatus','muted','Провожу оплату.');
  try{
    await apiSEND('POST', `/payments/${appId}/pay`, { amount_cents: amountRub*100 });
    setStatus('payStatus','ok','Оплата проведена');
    await refreshUnpaid();
    const amt = $('#pay_amount'); if(amt) amt.value = '';
  }catch(e){
    setStatus('payStatus','err', e.message);
  }
}
