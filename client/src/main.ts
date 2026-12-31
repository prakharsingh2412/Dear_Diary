import './style.css';
import { api, type User, type Entry } from './api';
import { createBook } from './book';
import { drawSpread, FAMILIES, PIXELS, spreadCount, type Draft } from './pages';

/* ---------- element refs ---------- */

const landing = document.getElementById('landing-page') as HTMLElement;
const authPage = document.getElementById('auth-page') as HTMLElement;
const passwordResetPage = document.getElementById('password-reset-page') as HTMLElement;
const appPage = document.getElementById('app-page') as HTMLElement;
const siteHeader = document.querySelector('.site-header') as HTMLElement;

const loginPanel = document.getElementById('login-panel') as HTMLElement;
const signupPanel = document.getElementById('signup-panel') as HTMLElement;
const forgotPanel = document.getElementById('forgot-panel') as HTMLElement;
const authTabs = document.getElementById('auth-tabs') as HTMLElement;
const loginTab = document.getElementById('login-tab') as HTMLButtonElement;
const signupTab = document.getElementById('signup-tab') as HTMLButtonElement;
const authMessage = document.getElementById('auth-message') as HTMLParagraphElement;
const resetMessage = document.getElementById('reset-message') as HTMLParagraphElement;
const resetForm = document.getElementById('reset-password-form') as HTMLFormElement;

let currentUser: User | null = null;
let activeResetToken: string | null = null;

/* ---------- view switching ---------- */

function setViewHash(hash: string) {
  history.replaceState(null, '', `${location.pathname}${hash}`);
}

function showHome() {
  authPage.hidden = true;
  passwordResetPage.hidden = true;
  appPage.hidden = true;
  landing.hidden = false;
  siteHeader.hidden = false;
  authMessage.textContent = '';
  setViewHash('#home');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showAuth(mode: 'login' | 'signup' | 'forgot') {
  landing.hidden = true;
  passwordResetPage.hidden = true;
  appPage.hidden = true;
  authPage.hidden = false;
  siteHeader.hidden = true;
  setAuthMode(mode);
  setViewHash(mode === 'forgot' ? '#forgot-password' : `#${mode}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showPasswordReset(token: string | null) {
  landing.hidden = true;
  authPage.hidden = true;
  appPage.hidden = true;
  passwordResetPage.hidden = false;
  siteHeader.hidden = true;
  activeResetToken = token;
  resetMessage.textContent = token ? '' : 'This reset link is missing or invalid.';
  resetForm.hidden = !token;
  if (token) {
    history.replaceState(null, '', `${location.pathname}?resetToken=${encodeURIComponent(token)}#reset-password`);
  } else {
    setViewHash('#reset-password');
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showApp() {
  landing.hidden = true;
  authPage.hidden = true;
  passwordResetPage.hidden = true;
  siteHeader.hidden = true;
  appPage.hidden = false;
  writePanel.hidden = true;
  moreMenu.hidden = true;
  moreButton.setAttribute('aria-expanded', 'false');
  exitReadingButton.hidden = true;
  appPage.classList.remove('reading-mode');
  isReading = false;
  initializeBook();
  void book?.animateView('default');
  renderAppHeader();
  dateInput.min = registrationDate();
  dateInput.value = todayDate() < dateInput.min ? dateInput.min : todayDate();
  currentEntryDate = '';
  void loadEntryDates()
    .then(() => openEntry(dateInput.value))
    .catch(error => {
      saveStatus.textContent = `Could not load diary entries: ${(error as Error).message}`;
    });
  setViewHash('#app');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setAuthMode(mode: 'login' | 'signup' | 'forgot') {
  const isLogin = mode === 'login';
  const isSignup = mode === 'signup';
  const isForgot = mode === 'forgot';
  loginPanel.hidden = !isLogin;
  signupPanel.hidden = !isSignup;
  forgotPanel.hidden = !isForgot;
  authTabs.hidden = isForgot;
  loginTab.setAttribute('aria-selected', String(isLogin));
  signupTab.setAttribute('aria-selected', String(isSignup));
  authMessage.textContent = '';
}

/* ---------- auth triggers ---------- */

document.querySelectorAll<HTMLButtonElement>('.password-toggle').forEach(button => {
  const input = document.getElementById(button.getAttribute('aria-controls')!) as HTMLInputElement;
  button.addEventListener('click', () => {
    const showPassword = input.type === 'password';
    input.type = showPassword ? 'text' : 'password';
    button.setAttribute('aria-label', showPassword ? 'Hide password' : 'Show password');
    button.setAttribute('aria-pressed', String(showPassword));
    button.closest('.password-field')?.classList.toggle('is-visible', showPassword);
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-open-auth]').forEach((button) => {
  button.addEventListener('click', () => {
    const mode = button.dataset.openAuth === 'login' ? 'login' : 'signup';
    showAuth(mode);
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-auth-mode]').forEach((button) => {
  button.addEventListener('click', () => {
    const mode = button.dataset.authMode;
    showAuth(mode === 'forgot' ? 'forgot' : mode === 'signup' ? 'signup' : 'login');
  });
});

document.querySelectorAll<HTMLElement>('[data-return-home]').forEach((control) => {
  control.addEventListener('click', (event) => {
    event.preventDefault();
    showHome();
  });
});

document.getElementById('forgot-password-link')?.addEventListener('click', () => {
  showAuth('forgot');
});

document.getElementById('reset-back-home')?.addEventListener('click', showHome);
document.getElementById('reset-back-login')?.addEventListener('click', () => showAuth('login'));

document.getElementById('forgot-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const email = String(new FormData(form).get('email'));
  authMessage.textContent = 'Sending reset link…';
  button.disabled = true;
  try {
    await api.requestPasswordReset(email);
    authMessage.textContent = 'If an account exists for that address, a reset link has been sent.';
  } catch (error) {
    authMessage.textContent = (error as Error).message;
  } finally {
    button.disabled = false;
  }
});

resetForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!activeResetToken) {
    resetMessage.textContent = 'This reset link is missing or invalid.';
    return;
  }
  const formData = new FormData(resetForm);
  const password = String(formData.get('password'));
  const confirmation = String(formData.get('confirm-password'));
  if (password !== confirmation) {
    resetMessage.textContent = 'Those passwords do not match yet.';
    return;
  }

  const button = resetForm.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  button.disabled = true;
  resetMessage.textContent = 'Updating your password…';
  try {
    await api.resetPassword({ token: activeResetToken, password });
    resetMessage.textContent = 'Your password has been changed. You can now log in.';
    activeResetToken = null;
    resetForm.hidden = true;
    setViewHash('#reset-password');
    document.getElementById('reset-back-login')!.hidden = false;
  } catch (error) {
    resetMessage.textContent = (error as Error).message;
  } finally {
    button.disabled = false;
  }
});

document.getElementById('contact-form')?.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const data = new FormData(form);
  const status = document.getElementById('contact-status') as HTMLParagraphElement;
  const submitButton = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  status.textContent = 'Sending your message…';
  submitButton.disabled = true;
  void api.sendContact({
    name: String(data.get('name')),
    email: String(data.get('email')),
    message: String(data.get('message')),
  }).then(() => {
    status.textContent = 'Your message was sent. Thank you.';
    form.reset();
  }).catch(error => {
    status.textContent = (error as Error).message;
  }).finally(() => {
    submitButton.disabled = false;
  });
});

/* ---------- login ---------- */

document.getElementById('login-form')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const data = Object.fromEntries(new FormData(form)) as Record<string, string>;

  authMessage.textContent = 'Logging in…';

  try {
    const { user } = await api.login({
      email: data.email,
      password: data.password,
    });
    currentUser = user;
    authMessage.textContent = '';
    form.reset();
    showApp();
  } catch (err) {
    authMessage.textContent = (err as Error).message;
  }
});

/* ---------- signup ---------- */

document.getElementById('signup-form')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const data = Object.fromEntries(new FormData(form)) as Record<string, string>;

  if (data.password !== data['confirm-password']) {
    authMessage.textContent = 'Those passwords do not match yet.';
    return;
  }

  authMessage.textContent = 'Creating your account…';

  try {
    const { user } = await api.signup({
      name: data.name,
      email: data.email,
      password: data.password,
    });
    currentUser = user;
    authMessage.textContent = '';
    form.reset();
    showApp();
  } catch (err) {
    authMessage.textContent = (err as Error).message;
  }
});

/* ---------- app (diary home) ---------- */

const dateList = document.getElementById('entry-dates') as HTMLUListElement;
const editor = document.getElementById('entry-editor') as HTMLTextAreaElement;
const dateInput = document.getElementById('entry-date') as HTMLInputElement;
const fontSelect = document.getElementById('entry-font') as HTMLSelectElement;
const sizeSelect = document.getElementById('entry-size') as HTMLSelectElement;
const saveStatus = document.getElementById('save-status') as HTMLSpanElement;
const saveButton = document.getElementById('save-entry') as HTMLButtonElement;
const greeting = document.getElementById('app-greeting') as HTMLParagraphElement;
const bookCanvas = document.getElementById('book-canvas') as HTMLCanvasElement;
const moreButton = document.getElementById('more-button') as HTMLButtonElement;
const moreMenu = document.getElementById('more-menu') as HTMLDivElement;
const writePanel = document.getElementById('write-panel') as HTMLElement;
const exitReadingButton = document.getElementById('exit-reading') as HTMLButtonElement;
const nextPageButton = document.getElementById('page-next') as HTMLButtonElement;
const previousPageButton = document.getElementById('page-previous') as HTMLButtonElement;
const pageIndicator = document.getElementById('page-indicator') as HTMLDivElement;

let book: ReturnType<typeof createBook> | null = null;
let currentDraft: Draft = { content: '', fontFamily: 'serif', fontSize: 'medium' };
let currentSpread = 0;
let totalSpreads = 1;
let addedSpreads = 0;
let isFlipping = false;
let isReading = false;
let returnToReading = false;
let currentEntryDate = '';
let entryLoadVersion = 0;

function todayDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function registrationDate() {
  if (!currentUser) throw new Error('You must be signed in to access your diary.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(currentUser.registrationDate)) {
    throw new Error('Could not read your registration date.');
  }
  return currentUser.registrationDate;
}

function updatePageControls() {
  nextPageButton.disabled = isFlipping;
  previousPageButton.disabled = isFlipping || currentSpread <= 0;
  dateInput.disabled = isFlipping;
  dateList.querySelectorAll<HTMLButtonElement>('.date-button').forEach(button => {
    button.disabled = isFlipping;
  });
  pageIndicator.textContent = `Spread ${currentSpread + 1} of ${totalSpreads}`;
}

function renderSpread() {
  if (!book) return;
  totalSpreads = Math.max(spreadCount(currentDraft), addedSpreads + 1);
  currentSpread = Math.min(currentSpread, totalSpreads - 1);
  book.set(drawSpread(dateInput.value || todayDate(), currentDraft, currentSpread));
  updatePageControls();
}

function renderAppHeader() {
  greeting.textContent = currentUser ? `Dear ${currentUser.name},` : 'Dear diary,';
}

function initializeBook() {
  if (book) return;
  try {
    book = createBook(bookCanvas);
    renderSpread();
  } catch (error) {
    saveStatus.textContent = `Could not open the 3D diary: ${(error as Error).message}`;
  }
}

document.getElementById('logout-button')?.addEventListener('click', async () => {
  try {
    await api.logout();
  } catch {
    /* ignore */
  }
  currentUser = null;
  editor.value = '';
  dateList.innerHTML = '';
  showHome();
});

async function loadEntryDates() {
  const firstDate = registrationDate();
  const dates = (await api.listDates()).filter(date => date >= firstDate);
  dateList.innerHTML = '';

  if (dates.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty-note';
    li.textContent = 'No entries yet. Start with today.';
    dateList.appendChild(li);
  }

  for (const d of dates) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = d;
    btn.className = 'date-button';
    btn.addEventListener('click', () => {
      moreMenu.hidden = true;
      moreButton.setAttribute('aria-expanded', 'false');
      void openEntry(d, true);
    });
    li.appendChild(btn);
    dateList.appendChild(li);
  }

  if (!dateInput.value) {
    dateInput.value = todayDate();
  }
}

async function openEntry(date: string, animate = false) {
  if (isFlipping) return;
  const firstDate = registrationDate();
  if (date < firstDate) {
    saveStatus.textContent = 'Your diary starts on your registration date.';
    dateInput.value = currentEntryDate || firstDate;
    return;
  }
  const loadVersion = ++entryLoadVersion;
  const previousDate = currentEntryDate;
  let nextDraft: Draft;
  try {
    const entry: Entry = await api.getEntry(date);
    nextDraft = { content: entry.content, fontFamily: entry.fontFamily, fontSize: entry.fontSize };
  } catch (error) {
    if (loadVersion !== entryLoadVersion) return;
    if (!(error instanceof Error) || error.message !== 'No entry') {
      saveStatus.textContent = (error as Error).message;
      dateInput.value = previousDate || todayDate();
      return;
    }
    nextDraft = { content: '', fontFamily: 'serif', fontSize: 'medium' };
  }
  if (loadVersion !== entryLoadVersion) return;

  const nextSpread = drawSpread(date, nextDraft, 0);
  if (animate && previousDate && book) {
    isFlipping = true;
    updatePageControls();
    try {
      await book.flip(nextSpread, date < previousDate ? -1 : 1);
    } catch (error) {
      saveStatus.textContent = `Could not turn to that date: ${(error as Error).message}`;
      dateInput.value = previousDate;
      return;
    } finally {
      isFlipping = false;
      updatePageControls();
    }
  } else {
    book?.set(nextSpread);
  }

  currentEntryDate = date;
  dateInput.value = date;
  currentDraft = nextDraft;
  currentSpread = 0;
  addedSpreads = 0;
  fontSelect.value = nextDraft.fontFamily;
  sizeSelect.value = nextDraft.fontSize;
  editor.value = currentDraft.content;
  applyStyles();
  totalSpreads = spreadCount(currentDraft);
  saveStatus.textContent = currentDraft.content ? 'Loaded' : 'New entry';
  updatePageControls();
}

function applyStyles() {
  const fontFamily = fontSelect.value as Draft['fontFamily'];
  const fontSize = sizeSelect.value as Draft['fontSize'];
  const pixels = Math.round(PIXELS[fontSize] * 0.55);
  const lineHeight = Math.round(pixels * 1.45);
  editor.style.fontFamily = FAMILIES[fontFamily];
  editor.style.fontSize = `${pixels}px`;
  editor.style.setProperty('--editor-line-height', `${lineHeight}px`);
}

function updateDraftFromControls() {
  currentDraft.fontFamily = fontSelect.value as Draft['fontFamily'];
  currentDraft.fontSize = sizeSelect.value as Draft['fontSize'];
  currentDraft.content = editor.value;
  applyStyles();
  if (!writePanel.hidden) currentSpread = Math.max(0, spreadCount(currentDraft) - 1);
  renderSpread();
}

fontSelect.addEventListener('change', updateDraftFromControls);
sizeSelect.addEventListener('change', updateDraftFromControls);
editor.addEventListener('input', updateDraftFromControls);
dateInput.addEventListener('change', () => void openEntry(dateInput.value, true));

async function flipTo(index: number, direction: 1 | -1) {
  if (!book || isFlipping || index < 0 || index >= totalSpreads) return;
  isFlipping = true;
  updatePageControls();
  try {
    await book.flip(drawSpread(dateInput.value || todayDate(), currentDraft, index), direction);
    currentSpread = index;
  } catch (error) {
    saveStatus.textContent = `Could not turn the page: ${(error as Error).message}`;
  } finally {
    isFlipping = false;
    updatePageControls();
  }
}

nextPageButton.addEventListener('click', () => {
  const nextSpread = currentSpread + 1;
  if (nextSpread >= totalSpreads) {
    addedSpreads = nextSpread;
    totalSpreads = addedSpreads + 1;
    updatePageControls();
  }
  void flipTo(nextSpread, 1);
});
previousPageButton.addEventListener('click', () => void flipTo(currentSpread - 1, -1));

moreButton.addEventListener('click', () => {
  const isOpen = moreButton.getAttribute('aria-expanded') === 'true';
  moreButton.setAttribute('aria-expanded', String(!isOpen));
  moreMenu.hidden = isOpen;
});

document.addEventListener('pointerdown', event => {
  if (event.target instanceof Node && !moreMenu.contains(event.target) && !moreButton.contains(event.target)) {
    moreMenu.hidden = true;
    moreButton.setAttribute('aria-expanded', 'false');
  }
});

document.getElementById('write-button')?.addEventListener('click', async () => {
  returnToReading = isReading;
  isReading = false;
  appPage.classList.remove('reading-mode');
  exitReadingButton.hidden = true;
  moreMenu.hidden = true;
  moreButton.setAttribute('aria-expanded', 'false');
  currentSpread = Math.max(0, spreadCount(currentDraft) - 1);
  renderSpread();
  writePanel.hidden = false;
  editor.value = currentDraft.content;
  applyStyles();
  await book?.animateView('writing');
  editor.focus();
});

document.getElementById('close-write')?.addEventListener('click', async () => {
  writePanel.hidden = true;
  if (returnToReading) {
    isReading = true;
    appPage.classList.add('reading-mode');
    exitReadingButton.hidden = false;
    await book?.animateView('reading');
  } else {
    await book?.animateView('default');
  }
});

document.getElementById('read-button')?.addEventListener('click', async () => {
  writePanel.hidden = true;
  returnToReading = false;
  isReading = true;
  moreMenu.hidden = true;
  moreButton.setAttribute('aria-expanded', 'false');
  appPage.classList.add('reading-mode');
  exitReadingButton.hidden = false;
  await book?.animateView('reading');
});

exitReadingButton.addEventListener('click', async () => {
  isReading = false;
  appPage.classList.remove('reading-mode');
  exitReadingButton.hidden = true;
  await book?.animateView('default');
});

saveButton.addEventListener('click', async () => {
  const date = dateInput.value;
  if (!date) {
    saveStatus.textContent = 'Pick a date first';
    return;
  }
  if (date < registrationDate()) {
    saveStatus.textContent = 'Your diary starts on your registration date.';
    dateInput.value = currentEntryDate || registrationDate();
    return;
  }

  saveStatus.textContent = 'Saving…';
  saveButton.disabled = true;
  try {
    await api.saveEntry({
      date,
      content: currentDraft.content,
      fontFamily: fontSelect.value as Entry['fontFamily'],
      fontSize: sizeSelect.value as Entry['fontSize'],
    });
    saveStatus.textContent = 'Saved ✓';
  } catch (err) {
    saveStatus.textContent = (err as Error).message;
    return;
  } finally {
    saveButton.disabled = false;
  }

  try {
    await loadEntryDates();
    dateInput.value = date;
    currentEntryDate = date;
    renderSpread();
  } catch (error) {
    saveStatus.textContent = `Saved, but the entry list could not refresh: ${(error as Error).message}`;
  }
});

/* ---------- boot ---------- */

async function boot() {
  document.getElementById('copyright-year')!.textContent = String(new Date().getFullYear());

  if (location.hash === '#reset-password') {
    showPasswordReset(new URLSearchParams(location.search).get('resetToken'));
    return;
  }

  try {
    const { user } = await api.me();
    currentUser = user;
    showApp();
    return;
  } catch {
    /* not logged in — fall through */
  }

  if (location.hash === '#login' || location.hash === '#signup' || location.hash === '#forgot-password') {
    showAuth(location.hash === '#login' ? 'login' : location.hash === '#signup' ? 'signup' : 'forgot');
  } else {
    showHome();
  }
}

void boot();