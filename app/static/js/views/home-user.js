import { $, $$ } from '../../utils.js';
import { openView } from '../../router.js';

export async function init(){
  $$('#app [data-go]').forEach(btn => btn.addEventListener('click', ()=> openView(btn.dataset.go)));
}
