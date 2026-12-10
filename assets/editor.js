const form = document.getElementById('editor');
const message = document.getElementById('message');
const publish = document.getElementById('publish');
const restore = document.getElementById('restore');
const items = document.getElementById('items');
const fields = document.getElementById('fields');
let site;
let dirty = false;
let busy = false;

const labels = {
  headline: 'Título principal', accent: 'Trecho dourado do título', intro: 'Texto de abertura',
  banner: 'URL da imagem principal', catalogTitle: 'Título do catálogo',
  featuredTitle: 'Título dos destaques', featuredText: 'Texto dos destaques',
  featuredImage: 'URL da imagem de destaque', about: 'Sobre nós',
  footer: 'Texto do rodapé', email: 'E-mail de contato',
};

function changed() {
  dirty = true;
  message.textContent = 'Alterações aguardando publicação.';
  publish.disabled = busy;
}

function field(parent, model, key, label, type = 'text', limit = 1000) {
  const wrapper = document.createElement('label');
  wrapper.textContent = label;
  const input = document.createElement(type === 'textarea' ? 'textarea' : 'input');
  if (type !== 'textarea') input.type = type;
  input.required = true;
  input.maxLength = limit;
  input.value = model[key];
  input.addEventListener('input', () => {
    model[key] = input.value.trim();
    changed();
  });
  wrapper.append(input);
  parent.append(wrapper);
  return input;
}

function action(label, run) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-outline-secondary';
  button.textContent = label;
  button.addEventListener('click', run);
  return button;
}

function drawProducts(openId) {
  items.replaceChildren();
  site.products.forEach((item, index) => {
    const details = document.createElement('details');
    details.open = item.id === openId;
    const summary = document.createElement('summary');
    function updateTitle() {
      summary.textContent = (item.name || 'Novo produto') + (item.visible ? '' : ' · Oculto');
    }
    updateTitle();
    const grid = document.createElement('div');
    grid.className = 'fields';
    field(grid, item, 'name', 'Nome', 'text', 140).addEventListener('input', updateTitle);
    field(grid, item, 'category', 'Categoria', 'text', 50);
    field(grid, item, 'description', 'Descrição', 'textarea', 500);
    field(grid, item, 'link', 'Link de afiliado do Mercado Livre', 'url');
    const image = field(grid, item, 'image', 'URL da foto do Mercado Livre ou Unsplash', 'url');
    const preview = document.createElement('img');
    preview.alt = 'Prévia do produto';
    preview.loading = 'lazy';
    preview.referrerPolicy = 'no-referrer';
    if (item.image) preview.src = item.image;
    image.addEventListener('change', () => { preview.src = item.image; });
    grid.append(preview);
    const actions = document.createElement('div');
    actions.className = 'actions';
    function move(offset) {
      site.products.splice(index, 1);
      site.products.splice(index + offset, 0, item);
      changed();
      drawProducts(item.id);
    }
    const up = action('Subir', () => move(-1));
    const down = action('Descer', () => move(1));
    up.disabled = index === 0;
    down.disabled = index === site.products.length - 1;
    actions.append(up, down, action(item.visible ? 'Ocultar' : 'Exibir', () => {
      item.visible = !item.visible;
      changed();
      drawProducts(item.id);
    }), action('Remover', () => {
      if (!confirm('Remover este produto na próxima publicação?')) return;
      site.products.splice(index, 1);
      changed();
      drawProducts();
    }));
    details.append(summary, grid, actions);
    details.dataset.productId = item.id;
    items.append(details);
  });
  filterProducts();
}

function filterProducts() {
 const q = document.getElementById('product-search').value.toLocaleLowerCase('pt-BR').trim(); const filter = document.getElementById('product-filter').value; let count=0;
 for(const node of items.children){const p=site.products.find(p=>p.id===node.dataset.productId); node.hidden=!(p && (p.name+' '+p.category).toLocaleLowerCase('pt-BR').includes(q) && (filter==='all'||p.visible===(filter==='visible'))); if(!node.hidden)count++;}
 document.getElementById('catalog-count').textContent=count+' de '+site.products.length+' produtos';
}
 document.getElementById('product-search').addEventListener('input',()=>{if(site)filterProducts()});
 document.getElementById('product-filter').addEventListener('change',()=>{if(site)filterProducts()});
function drawEditor() {
  fields.replaceChildren();
  for (const [key, label] of Object.entries(labels)) {
    let type = 'text';
    if (['intro', 'featuredText', 'about', 'footer'].includes(key)) type = 'textarea';
    if (['banner', 'featuredImage'].includes(key)) type = 'url';
    if (key === 'email') type = 'email';
    field(fields, site.fields, key, label, type);
  }
  drawProducts();
  restore.hidden = site.revision === 0;
  document.getElementById('workspace').hidden = false;
}

async function api(path, options = {}) {
  const response = await fetch(path, { ...options, cache: 'no-store' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Falha ao acessar a vitrine. Recarregue para conferir a versão publicada.');
  return data;
}

function lock(value) {
  busy = value;
  document.getElementById('workspace').inert = value;
  restore.disabled = value;
  publish.disabled = value || !dirty;
}

document.getElementById('add').addEventListener('click', () => {
  const id = 'p-' + crypto.randomUUID().replaceAll('-', '').slice(0, 20);
  document.getElementById('product-search').value=''; document.getElementById('product-filter').value='all';
  site.products.unshift({ id, name: '', category: '', description: '', image: '', link: '', visible: true });
  drawProducts(id);
  changed();
  items.querySelector('input').focus();
});

restore.addEventListener('click', async () => {
  if (dirty && !confirm('Substituir as alterações locais pela versão anterior?')) return;
  lock(true);
  try {
    const previous = await api('/admin/site?revision=' + (site.revision - 1));
    site = { ...previous, revision: site.revision };
    drawEditor();
    changed();
    message.textContent = 'Versão anterior carregada. Revise antes de publicar.';
  } catch (error) {
    message.textContent = error.message;
  } finally {
    lock(false);
  }
});

form.addEventListener('invalid', event => {
  const details = event.target.closest('details');
  if (details) details.open = true;
}, true);

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!dirty || busy) return;
  lock(true);
  message.textContent = 'Publicando…';
  try {
    const saved = await api('/admin/site', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(site),
    });
    site.revision = saved.revision;
    dirty = false;
    restore.hidden = false;
    message.textContent = 'Versão ' + saved.revision + ' publicada na vitrine.';
  } catch (error) {
    message.textContent = error.message;
  } finally {
    lock(false);
  }
});

window.addEventListener('beforeunload', event => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = '';
  }
});

api('/admin/site').then(data => {
  site = data;
  drawEditor();
  message.textContent = 'Versão publicada · ' + site.revision;
}).catch(error => { message.textContent = error.message; });
