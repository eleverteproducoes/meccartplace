import { adminPanelPage,renderAdminWorkspace } from '../../lib/admin-views.js';
import { onRequestGet as automacoes } from './automacoes.js';
import { onRequestGet as seguranca } from './seguranca.js';
import { onRequestGet as infraestrutura } from './infraestrutura.js';

function aparencia(){
 return adminPanelPage({active:'/admin/sistema',title:'Aparência do painel',description:'O editor visual atual mantém o mesmo rascunho e a confirmação de gravação.',
  content:'<section class="card panel"><p>Abra a ferramenta atual para personalizar o painel e a tela de login.</p><a class="btn btn-outline-secondary" href="/admin/editor#painel">Abrir aparência do painel</a></section>'});
}
export function onRequestGet(context={}){
 return renderAdminWorkspace(context,'/admin/sistema',{automacoes,seguranca,infraestrutura,aparencia});
}
