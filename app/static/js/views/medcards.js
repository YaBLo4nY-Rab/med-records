import { apiGET, apiSEND } from '../../api.js';
import { $, setStatus } from '../../utils.js';

let SELECTED_PID = null;

export async function init(){
  $('#btnAdminSaveMedcard')?.addEventListener('click', adminSaveMedcard);
}

export async function load(){ await loadMedcardsList(); }

async function loadMedcardsList(){
  const tb = $('#medcardsTable'); if(tb) tb.innerHTML='';
  try{
    const list = await apiGET('/medcards/');
    (list||[]).forEach(item=>{
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${item.patient_id??''}</td><td>${item.full_name||''}</td><td>${item.updated_at||''}</td>`;
      tr.addEventListener('click', ()=> adminOpenMedcard(item.user_id ?? item.patient_id));
      tb.appendChild(tr);
    });
    $('#medcardsEditorMeta').textContent = 'Выберите пациента слева';
    $('#medcardsEditor').value = '';
    SELECTED_PID = null;
  }catch(e){ console.error(e); }
}

async function adminOpenMedcard(pid){
  SELECTED_PID = pid;
  setStatus('medcardsEditorStatus','muted','Загружаю…');
  try{
    const data = await apiGET(`/medcards/${pid}`);
    $('#medcardsEditor').value = JSON.stringify(data.data || {}, null, 2);
    $('#medcardsEditorMeta').textContent = `Patient ID: ${data.patient_id ?? ''} · обновлено: ${data.updated_at || '—'}`;
    setStatus('medcardsEditorStatus','ok','Готово');
  }catch(e){
    setStatus('medcardsEditorStatus','err', e.message);
  }
}

async function adminSaveMedcard(){
  if(!SELECTED_PID){ setStatus('medcardsEditorStatus','err','Не выбран пациент'); return; }
  setStatus('medcardsEditorStatus','muted','Сохраняю…');
  try{
    let obj = {}; const raw = $('#medcardsEditor').value; if(raw.trim()) obj = JSON.parse(raw);
    const data = await apiSEND('PUT', `/medcards/${SELECTED_PID}`, { data: obj });
    $('#medcardsEditorMeta').textContent = `Patient ID: ${data.patient_id ?? ''} · обновлено: ${data.updated_at || '—'}`;
    setStatus('medcardsEditorStatus','ok','Сохранено');
    await loadMedcardsList();
  }catch(e){
    setStatus('medcardsEditorStatus','err', e.message.includes('Unexpected token') ? 'Некорректный JSON' : e.message);
  }
}
