const ORIGIN = location.origin;

export const token = () => localStorage.getItem('token') || '';
export const authHeaders = () => ({ 'Authorization': 'Bearer ' + token() });

export async function apiGET(path){
  const r = await fetch(ORIGIN + path, { headers: authHeaders(), cache:'no-store' });
  const text = await r.text(); let data=null; try{ data = text? JSON.parse(text):null }catch{}
  if(r.status===401){ localStorage.removeItem('token'); location.replace('/'); }
  if(!r.ok) throw new Error((data && (data.detail||data.message)) || text || r.statusText);
  return data;
}

export async function apiSEND(method, path, body){
  const r = await fetch(ORIGIN + path, {
    method, headers:{'Content-Type':'application/json', ...authHeaders()},
    body: JSON.stringify(body || {})
  });
  const text = await r.text(); let data=null; try{ data = text? JSON.parse(text):null }catch{}
  if(r.status===401){ localStorage.removeItem('token'); location.replace('/'); }
  if(!r.ok) throw new Error((data && (data.detail||data.message)) || text || r.statusText);
  return data;
}

export async function me(){
  const r = await fetch(ORIGIN + '/auth/me', { headers: authHeaders(), cache:'no-store' });
  if(r.status===401){ localStorage.removeItem('token'); throw new Error('unauthorized'); }
  return r.json();
}
