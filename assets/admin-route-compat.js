import { PANEL_PREVIEW } from './panel-navigation-model.js';
import { canonicalAdminHref } from './admin-route-model.js';

// URI fragments never reach Pages. Keep the decision ID, browser history and section.
if(location.origin===PANEL_PREVIEW){
 const apply=()=>{
  const current=location.pathname+location.search+location.hash;
  const target=canonicalAdminHref(current);
  if(target!==current)location.replace(target);
 };
 apply();
 window.addEventListener('hashchange',apply);
}
