import { apiGET, apiSEND } from '../../api.js';
import { $, setStatus } from '../../utils.js';

export async function init(){
  $('#btnLoadMedcard')?.addEventListener('click', loadMedcardMe);
  $('#btnSaveMedcard')?.addEventListener('click', saveMedcardMe);
}
export async function load(){ await loadMedcardMe(); }

async function loadMedcardMe(){
  setStatus('medcardStatus','muted','Загружаю…');
  try{
    const data = await apiGET('/medcards/me');
    $('#medcardJson').value = JSON.stringify(data.data || {}, null, 2);
    $('#medcardMeta').textContent = `User ID: ${data.user_id} · patient: ${data.patient_id ?? ''} · обновлено: ${data.updated_at || '—'}`;
    setStatus('medcardStatus','ok','Готово');
  }catch(e){ setStatus('medcardStatus','err', e.message); }
}

async function saveMedcardMe(){
  setStatus('medcardStatus','muted','Сохраняю…');
  try{
    let obj = {}; const raw = $('#medcardJson').value; if(raw.trim()) obj = JSON.parse(raw);
    const data = await apiSEND('PUT','/medcards/me',{ data: obj });
    $('#medcardMeta').textContent = `User ID: ${data.user_id} · patient: ${data.patient_id ?? ''} · обновлено: ${data.updated_at || '—'}`;
    setStatus('medcardStatus','ok','Сохранено');
  }catch(e){
    setStatus('medcardStatus','err', e.message.includes('Unexpected token') ? 'Некорректный JSON' : e.message);
  }
}
