const menuToggle = document.getElementById('menuToggle');
const mainNav = document.getElementById('mainNav');

function setMenuOpen(open) {
  mainNav.classList.toggle('open', open);
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
}

menuToggle.addEventListener('click', () => setMenuOpen(!mainNav.classList.contains('open')));
mainNav.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', () => setMenuOpen(false));
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && mainNav.classList.contains('open')) {
    setMenuOpen(false);
    menuToggle.focus();
  }
});
