import { apiGET, apiSEND } from '../../api.js';
import { $, $$, setStatus } from '../../utils.js';

let DOCTORS = [];
let SELECTED_SLOT = null;

export async function init(){
  $('#bk_date')?.addEventListener('change', refreshSlots);
  $('#bk_time')?.addEventListener('change', ()=>{});
  $('#btnBook')?.addEventListener('click', book);

  const dt = new Date(); const m=String(dt.getMonth()+1).padStart(2,'0'); const d=String(dt.getDate()).padStart(2,'0');
  $('#bk_date').value ||= `${dt.getFullYear()}-${m}-${d}`;
  const next15 = dt.getMinutes() === 0 ? 15 : (dt.getMinutes() + (15 - (dt.getMinutes()%15)));
  $('#bk_time').value ||= `${String(dt.getHours()).padStart(2,'0')}:${String(next15%60).padStart(2,'0')}`;

  $('#bk_doctor')?.addEventListener('change', refreshSlots);
}

export async function load(){
  await loadDoctors();
  await refreshSlots();
}

async function loadDoctors(){
  try{
    DOCTORS = await apiGET('/doctors/').catch(()=>[]);
    const sel = $('#bk_doctor'); if(sel){ sel.innerHTML='';
      (DOCTORS||[]).forEach(d=>{
        const o=document.createElement('option');
        o.value=d.id; o.textContent=`${d.full_name} — ${d.specialty??d.specialization??''}`;
        sel.appendChild(o);
      });
    }
  }catch(e){ console.error(e); }
}

function toISO(dateStr, timeStr){
  const [y,m,d]=dateStr.split('-').map(Number);
  const [hh,mm]=timeStr.split(':').map(Number);
  const dt=new Date(y,m-1,d,hh,mm,0); return dt.toISOString();
}

function timeToStr(h,m){ return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`; }

export async function refreshSlots(){
  SELECTED_SLOT=null; $('#slotGrid').innerHTML=''; $('#slotInfo').textContent='Готовлю слоты…';
  const date = $('#bk_date').value; const docId = parseInt($('#bk_doctor').value,10);
  if(!date || !docId){ $('#slotInfo').textContent='Выберите врача и дату'; return; }

  const slots=[]; for(let h=9;h<=21;h++){ for(let m=0;m<60;m+=30){ slots.push([h,m]); } }
  let busy = [];
  try{ busy = await apiGET(`/appointments/?doctor_id=${docId}&date=${date}`).catch(()=>[]); }catch{}

  const grid = $('#slotGrid'); let freeCount=0;
  slots.forEach(([h,m])=>{
    const start = timeToStr(h,m);
    const starts_at = toISO(date,start);
    let isBusy=false;
    for(const a of busy||[]){
      const bStart = a.starts_at ? new Date(a.starts_at).getTime() : null;
      const bEnd   = a.ends_at   ? new Date(a.ends_at).getTime()   : null;
      const me     = new Date(starts_at).getTime();
      if(bStart!=null && bEnd!=null && me>=bStart && me<bEnd){ isBusy=true; break; }
    }
    const div = document.createElement('div');
    div.className='slot '+(isBusy?'busy':'free');
    div.innerHTML = `<strong>${start}</strong> <span class="state">${isBusy?'занято':'свободно'}</span>`;
    if(!isBusy){
      freeCount++;
      div.addEventListener('click', ()=>{
        $$('.slot.free.selected').forEach(s=>s.classList.remove('selected'));
        div.classList.add('selected');
        SELECTED_SLOT = { date, start };
        $('#bk_time').value = start;
      });
    }
    grid.appendChild(div);
  });
  $('#slotInfo').textContent = `Свободных слотов: ${freeCount}`;
}

async function book(){
  const doctor_id = parseInt($('#bk_doctor').value,10);
  const date = $('#bk_date').value, time = $('#bk_time').value;
  if(!doctor_id || !date || !time){ setStatus('bookStatus','err','Выберите врача, дату и время'); return; }
  try{
    const starts_at = toISO(date,time);
    const ends_at = new Date(new Date(starts_at).getTime() + 30*60*1000).toISOString();
    await apiSEND('POST','/appointments/', { patient_id: 0, doctor_id, starts_at, ends_at });
    setStatus('bookStatus','ok','Приём создан');
  }catch(e){ setStatus('bookStatus','err', e.message); }
}
