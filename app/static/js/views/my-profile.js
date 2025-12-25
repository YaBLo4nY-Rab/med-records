import { apiGET, apiSEND } from '../../api.js';
import { $, setStatus, computeAge } from '../../utils.js';

let MY_PATIENT = null;

export async function init(){
  $('#btnSaveProfile')?.addEventListener('click', savePatientProfile);
}

export async function load(){ await ensurePatientProfileUI(); }

async function findMyPatient(patients){
  if(!patients) patients = await apiGET('/patients/').catch(()=>[]);
  const me = await apiGET('/patients/').catch(()=>[]);
  let mine = null;
  for(const p of patients||[]){
    if(!mine){ mine = p; }
  }
  return mine;
}

function fillForm(p){
  $('#pf_fullname').value = p?.full_name || '';
  $('#pf_birth').value = p?.birth_date || '';
  $('#pf_phone').value = p?.phone || '';
  $('#pf_policy').value = p?.policy_number || '';
  const age = computeAge(p?.birth_date);
  $('#ageOut').textContent = 'Возраст: ' + (isNaN(age)? '—' : age);
}

async function ensurePatientProfileUI(){
  const pats = await apiGET('/patients/').catch(()=>[]);
  MY_PATIENT = await findMyPatient(pats);
  const hint = $('#patientProfileHint');
  if(MY_PATIENT){
    hint.textContent = `Профиль найден (ID ${MY_PATIENT.id}). Можно записываться на приём.`;
    fillForm(MY_PATIENT);
    $('#btnSaveProfile').textContent='Обновить профиль';
  }else{
    hint.textContent = 'Профиль пациента не найден. Заполните данные и сохраните.';
    fillForm(null);
    $('#btnSaveProfile').textContent='Сохранить профиль';
  }
}

async function savePatientProfile(){
  const full_name = $('#pf_fullname').value.trim();
  const birth_date = $('#pf_birth').value;
  if(!full_name || !birth_date){ setStatus('bookStatus','err','Заполните ФИО и дату рождения'); return; }
  const payload = {
    full_name, birth_date,
    phone: $('#pf_phone').value || null,
    policy_number: $('#pf_policy').value || null
  };
  try{
    let res;
    if(MY_PATIENT) res = await apiSEND('PUT','/patients/me', payload);
    else           res = await apiSEND('POST','/patients/self', payload);
    setStatus('bookStatus','ok','Профиль сохранён');
    MY_PATIENT = res;
    fillForm(MY_PATIENT);
  }catch(e){ setStatus('bookStatus','err', e.message); }
}
