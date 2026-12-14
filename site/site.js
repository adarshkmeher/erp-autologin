const $ = id => document.getElementById(id);
const menu = $('menu');
const navigation = $('navigation');
function toggleMenu(open) {
  navigation.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  menu.querySelector('use').setAttribute('href', '/assets/icons.svg#' + (open ? 'close' : 'menu'));
}
menu.onclick = () => toggleMenu(!navigation.classList.contains('open'));
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) toggleMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && navigation.classList.contains('open')) {
    toggleMenu(false);
    menu.focus();
  }
});

const captions = {
  setup: 'The first-time popup asks you to sign in on ERP once by hand.',
  otp: 'Verification required: the extension reads the OTP from Gmail.',
  saved: 'Saved details for IIT Kharagpur with the Gmail account that gets ERP mail and the Open ERP button.',
};
const steps = document.querySelectorAll('#steps button');
for (const step of steps) {
  step.addEventListener('click', () => {
    for (const option of steps) option.setAttribute('aria-pressed', String(step === option));
    const key = step.dataset.shot;
    $('step-shot').src = '/assets/screens/' + key + '.png';
    $('step-shot').alt = captions[key];
    if (matchMedia('(max-width: 780px)').matches) {
      $('step-shot').parentElement.scrollIntoView({ block: 'nearest' });
    }
  });
}

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('copy').querySelector('code').textContent);
    $('copied').textContent = 'Copied';
  } catch {
    const selection = getSelection();
    selection.selectAllChildren($('copy').querySelector('code'));
    $('copied').textContent = 'Use Ctrl+C or ⌘C to copy';
  }
});

const slides = [
  ['setup', 'Sign in once by hand', 'Choose Open ERP. Enter your roll number, password and security answer, then Get OTP. Your details are saved, encrypted, and the OTP is read from Gmail.'],
  ['otp', 'OTP read from Gmail', 'Keep the Gmail account that gets ERP mail signed in. The extension reads the new OTP from it and fills it in.'],
  ['saved', 'Return in one click', 'Next time, choose Open ERP. The popup shows your roll number and the Gmail account it reads.'],
  ['dashboard', 'Back on your dashboard', 'The extension submits the form and ERP opens your dashboard. This demo uses sample data.'],
];
let index;
const tour = $('tour');
function showSlide(n) {
  index = n;
  const [image, title, text] = slides[n];
  $('demo-shot').src = '/assets/screens/' + image + '.png';
  $('demo-shot').alt = captions[image] || (image === 'otp'
    ? 'Verification required: the extension reads the OTP from Gmail.'
    : 'Demo student Asha’s dashboard showing today’s classes.');
  $('demo-title').textContent = title;
  $('demo-detail').textContent = text;
  $('number').textContent = (n + 1) + ' of ' + slides.length;
  $('previous').disabled = n === 0;
  $('next').textContent = n === slides.length - 1 ? 'Done' : 'Next';
}
function openTour() {
  showSlide(0);
  tour.showModal();
  $('next').focus({ preventScroll: true });
}
for (const link of document.querySelectorAll('[data-demo]')) {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openTour();
  });
}
function closeTour() {
  // The dialog's close event is queued. Clear this visit's hash now, before
  // another navigation can open a new demo in the same tab.
  if (location.hash === '#demo') history.replaceState(history.state, '', location.pathname + location.search);
  tour.close();
}
$('close').onclick = closeTour;
tour.addEventListener('cancel', event => {
  event.preventDefault();
  closeTour();
});
$('previous').onclick = () => {
  showSlide(index - 1);
  if (!index) $('next').focus({ preventScroll: true });
};
$('next').onclick = () => index < slides.length - 1 ? showSlide(index + 1) : closeTour();
tour.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft' && index > 0) $('previous').click();
  if (event.key === 'ArrowRight' && index < slides.length - 1) $('next').click();
});
tour.addEventListener('click', event => {
  const rect = tour.getBoundingClientRect();
  if (event.target === tour && (event.clientX < rect.left || event.clientX > rect.right
      || event.clientY < rect.top || event.clientY > rect.bottom)) closeTour();
});
if (location.hash === '#demo') openTour();
window.addEventListener('hashchange', () => {
  if (location.hash === '#demo') {
    if (!tour.open) openTour();
  } else if (tour.open) tour.close();
});
