// Self-contained sales preview. No billing, downloads or device battery access.
const find = selector => document.querySelector(selector);
const machine = find('#machine');
const warning = find('#warning');
const level = find('#threshold');
const sound = find('.listen');
const plug = find('.simulate');
const expand = find('.expand');
const expanded = find('#expanded');
const display = machine.querySelector('.display');
const offer = find('#offer');
const modes = document.querySelectorAll('.switch button');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const result = find('#result');
const labels = [
  'The charger’s in my hand.',
  'It’s right here somewhere.',
  'I can reach it with my foot.',
  'I have to move the cat.',
  'It’s under the couch. Probably.',
  'I have to get up.',
  'It’s all the way downstairs.',
  'I left it in the car.',
  'I need to find my shoes.',
  'I need to find a store.'
];
let visible = false;
let frame = 0;
let audio;
let volume;
let startedAt = 0;
let nextSignal = 0;
let previousFrame = 0;
const vitals = () => machine.dataset.mode === 'vitals';
const isWarning = () => machine.dataset.state === 'warning';

function setLevel() {
  const n = level.valueAsNumber;
  const pct = n + '%';
  level.style.setProperty('--fill', (n - 1) / 9 * 100 + '%');
  level.setAttribute('aria-valuetext', pct);
  find('#level').textContent = pct;
  find('.percent').textContent = pct;
  find('.charge').textContent = pct;
  find('#distance').textContent = '“' + labels[n - 1] + '”';
}

// Vitals uses the same nine-second acceleration as BeatClock in the Mac app.
const initial = .94, limit = 2.3, ramp = 9, slope = (limit - initial) / ramp;
function cycles(seconds) {
  const t = Math.max(0, Math.min(seconds, ramp));
  return initial * t + slope * t * t / 2 + (seconds - t) * (seconds > 0 ? limit : initial);
}
function renderTrace(t) {
  const curve = [];
  for (let x = 0; x <= 600; x++) {
    const beat = cycles(t - 3.85 * (1 - x / 600));
    const phase = beat - Math.round(beat);
    const bump = (center, spread) => Math.exp(-.5 * ((phase - center) / spread) ** 2);
    const y = .115 * bump(-.185,.035) - .115 * bump(-.038,.011)
            + bump(0,.012) - .32 * bump(.043,.016) + .223 * bump(.245,.061);
    curve.push((x === 0 ? 'M' : 'L') + x + ' ' + (73 - 60 * y).toFixed(1));
  }
  find('#trace').setAttribute('d', curve.join(''));
}
function sampleTime(seconds) {
  const remaining = Math.max(0, 137 - Math.floor(seconds));
  const sample = Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
  const text = 'Sample · ' + sample + ' left';
  if (find('.estimate').textContent !== text) find('.estimate').textContent = text;
}

// Airy, low-volume samples of the two non-musical warning sounds.
// Disconnecting the gain node also silences a second beep scheduled in advance.
function signal() {
  const monitor = vitals();
  const now = audio.currentTime;
  for (const delay of monitor ? [0] : [0, .3]) {
    const oscillator = audio.createOscillator();
    const envelope = audio.createGain();
    const start = now + delay, end = start + (monitor ? .09 : .2);
    oscillator.frequency.value = monitor ? 1000 : 990;
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(.065, start + .008);
    envelope.gain.setValueAtTime(.065, end - .015);
    envelope.gain.linearRampToValueAtTime(0, end);
    oscillator.connect(envelope).connect(volume);
    oscillator.start(start);
    oscillator.stop(end);
  }
}
function silence() {
  if (volume) volume.disconnect();
  volume = null;
  sound.setAttribute('aria-pressed', 'false');
  sound.querySelector('span').textContent = 'Sound off';
}
function draw(now) {
  const t = Math.max(0, (now - startedAt) / 1000);
  if (now - previousFrame >= 1000 / 30) {
    previousFrame = now;
    if (!motion.matches) {
      if (vitals()) renderTrace(t);
      sampleTime(t);
    }
    if (volume) {
      const beat = Math.floor(vitals() ? cycles(t) : t / 2);
      if (beat >= nextSignal) {
        signal();
        nextSignal = beat + 1;
      }
    }
  }
  // The website plays a short sample. The actual app warns until dismissed or plugged in.
  if (t >= 10) silence();
  const duration = vitals() ? 10 : 4.65;
  if (volume || (!motion.matches && t < duration)) frame = requestAnimationFrame(draw);
}
function stop() {
  cancelAnimationFrame(frame);
  machine.classList.remove('playing');
  expanded.classList.remove('playing');
  silence();
}
function animate() {
  cancelAnimationFrame(frame);
  const host = expanded.open ? expanded : machine;
  host.classList.remove('playing');
  if ((!visible && !expanded.open) || !isWarning() || document.hidden || offer.open) return stop();
  if (volume) {
    volume.disconnect();
    volume = audio.createGain();
    volume.connect(audio.destination);
  }
  sampleTime(0);
  if (vitals()) renderTrace(3);
  if (!motion.matches && !vitals()) {
    // Restart the short pulse even when Replay is clicked mid-animation.
    void warning.offsetWidth;
    host.classList.add('playing');
  }
  nextSignal = 0;
  startedAt = performance.now();
  previousFrame = 0;
  if (!motion.matches || volume) frame = requestAnimationFrame(draw);
}
function showWarning() {
  machine.dataset.state = 'warning';
  warning.hidden = false;
  sound.hidden = false;
  expand.hidden = false;
  plug.querySelector('use').setAttribute('href', '#plug');
  plug.querySelector('span').textContent = 'Plug it in';
  find('.plea').textContent = vitals() ? 'I need a charger, stat.' : 'Plug me in or I’m gonna die.';
  setLevel();
  result.textContent = (vitals() ? 'Vitals' : 'Classic') + ' warning at ' + level.value + ' percent.';
  animate();
}
function clearWarning(charging) {
  stop();
  const returnFocus = warning.contains(document.activeElement);
  machine.dataset.state = charging ? 'charging' : 'dismissed';
  warning.hidden = true;
  sound.hidden = true;
  expand.hidden = true;
  const message = charging ? 'Sent. You can breathe now.' : '99% uploaded. Still on battery.';
  find('#file-status').textContent = charging ? 'Upload complete' : 'Uploading…';
  find('#upload').textContent = message;
  find('.charge').textContent = charging ? 'Charging' : level.value + '%';
  result.textContent = message;
  plug.querySelector('use').setAttribute('href', '#replay');
  plug.querySelector('span').textContent = 'Replay alert';
  if (returnFocus) plug.focus({ preventScroll: true });
}

sound.addEventListener('click', () => {
  if (volume) return silence();
  if (!visible) {
    machine.scrollIntoView({ block: 'center', behavior: 'instant' });
    visible = true;
  }
  try {
    audio ??= new AudioContext();
    audio.resume().catch(() => {
      silence();
      result.textContent = 'Audio unavailable. The visual demo is still active.';
    });
    volume = audio.createGain();
    sound.setAttribute('aria-pressed', 'true');
    sound.querySelector('span').textContent = 'Sound on';
    animate();
  } catch {
    silence();
    sound.querySelector('span').textContent = 'Audio unavailable';
    sound.disabled = true;
  }
});
plug.addEventListener('click', () => isWarning() ? clearWarning(true) : showWarning());
expand.addEventListener('click', () => {
  expanded.dataset.mode = machine.dataset.mode;
  expanded.querySelector('.preview-window').append(warning);
  expanded.showModal();
  animate();
});
expanded.addEventListener('close', () => {
  stop();
  display.append(warning);
  sampleTime(0);
  expand.focus({ preventScroll: true });
});
for (const button of modes) {
  button.addEventListener('click', () => {
    machine.dataset.mode = button.dataset.mode;
    for (const option of modes) option.setAttribute('aria-pressed', String(option === button));
    showWarning();
  });
}
level.addEventListener('input', () => {
  if (isWarning()) setLevel();
  else showWarning();
});
level.addEventListener('change', showWarning);
for (const button of warning.querySelectorAll('button')) {
  button.addEventListener('click', () => expanded.open ? expanded.close() : clearWarning(false));
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !offer.open && !expanded.open && visible && isWarning()) clearWarning(false);
});
for (const buy of document.querySelectorAll('[data-buy]')) {
  buy.setAttribute('aria-haspopup', 'dialog');
  buy.addEventListener('click', () => {
    stop();
    offer.showModal();
  });
}
offer.addEventListener('click', event => {
  if (event.target !== offer) return;
  const box = offer.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom) offer.close();
});
for (const link of document.querySelectorAll('a[href="#demo"]')) {
  link.addEventListener('click', () => {
    if (offer.open) offer.close();
    stop();
    showWarning();
  });
}
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting && entry.intersectionRatio >= .35;
  if (expanded.open) return;
  if (visible) animate();
  else stop();
}, { threshold: [.35] }).observe(display);
motion.addEventListener('change', animate);
document.addEventListener('visibilitychange', () => document.hidden ? stop() : animate());
window.addEventListener('pagehide', stop);
setLevel();

// Keep the launch offer on Eastern time, including tabs left open overnight.
const offerEnds = Date.parse('2027-02-01T00:00:00-05:00');
function refreshOffer() {
  const remaining = offerEnds - Date.now();
  const active = remaining > 0;
  find('.nav-get').firstChild.textContent = active ? 'Download ' : 'Get for Mac ';
  find('#download-mac').hidden = !active;
  find('#release-info').hidden = !active;
  if (!active) find('#offer-info').textContent = 'The free launch offer has ended. Purchases are not open yet. If you downloaded during the offer, your copy is yours to keep.';
  for (const label of document.querySelectorAll('[data-price]')) {
    label.replaceChildren(remaining > 0
      ? document.querySelector('#january-price').content.cloneNode(true)
      : 'Get for Mac');
  }
  for (const details of document.querySelectorAll('[data-details]')) {
    details.hidden = remaining <= 0;
    details.textContent = remaining > 0
      ? 'Free to keep if you download by January 31, 2027 (Eastern time). Then $2.99 for new buyers.'
      : '';
  }
  if (remaining > 0) setTimeout(refreshOffer, Math.min(remaining, 2147483647));
}
refreshOffer();
