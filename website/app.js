const buttons = [...document.querySelectorAll('.mode-item')];
const panels = [...document.querySelectorAll('.preview-panel')];

function setMode(mode) {
  buttons.forEach((button) => {
    const active = button.dataset.mode === mode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });

  panels.forEach((panel) => {
    const active = panel.dataset.preview === mode;
    panel.classList.toggle('is-visible', active);
    panel.hidden = !active;
  });
}

buttons.forEach((button) => {
  button.addEventListener('mouseenter', () => setMode(button.dataset.mode));
  button.addEventListener('focus', () => setMode(button.dataset.mode));
  button.addEventListener('click', () => setMode(button.dataset.mode));
});
