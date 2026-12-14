/* ============================================================
   PYQ PORTAL — Vanilla JS + Neon Auth + Neon Data API
   Created by Rajendra Sarathe
   ============================================================ */

const { AUTH_URL, DATA_URL } = window.NEON_CONFIG;

/* ---------- CONSTANTS ---------- */
const SUBJECTS = [
  'Mathematics', 'Physics', 'Chemistry', 'Computer Science',
  'Electronics', 'Mechanical', 'Civil', 'Electrical',
  'English', 'Other',
];
const SEMESTERS = ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4', 'Sem 5', 'Sem 6', 'Sem 7', 'Sem 8'];
const EXAM_TYPES = ['Mid Term', 'End Sem', 'Unit Test', 'Other'];
const YEARS = [2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018];

/* ---------- STATE ---------- */
let session = null; // { token, user: { id, email, name } } | null
let papers = [];
let filters = { search: '', subject: '', semester: '', year: '' };
let loading = false;

/* ---------- HELPERS ---------- */
const $ = (id) => document.getElementById(id);
const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

function showToast(msg, type = 'success') {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'toast ' + type;
  t.hidden = false;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => { t.hidden = true; }, 3200);
}

/* ============================================================
   API — AUTH (Better Auth under the hood)
   ============================================================ */
async function authFetch(path, opts = {}) {
  return fetch(`${AUTH_URL}${path}`, {
    credentials: 'include',
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
}

async function getSession() {
  try {
    const res = await authFetch('/get-session');
    if (!res.ok) return null;

    const data = await res.json();
    if (!data?.session || !data?.user) return null;

    // Pehle session.token try karo
    let token = data.session.token;

    // Agar undefined hai, to response header se nikaalo
    if (!token) {
      token = res.headers.get('set-auth-jwt');
    }

    console.log('JWT token:', token); // Debug ke liye

    return { token, user: data.user };
  } catch (err) {
    console.warn('getSession failed:', err);
    return null;
  }
}

async function signIn(email, password) {
  const res = await authFetch('/sign-in/email', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || data.error || 'Sign in failed');
  return data;
}

async function signUp(name, email, password) {
  const res = await authFetch('/sign-up/email', {
    method: 'POST',
    body: JSON.stringify({ name, email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || data.error || 'Sign up failed');
  return data;
}

async function signOut() {
  await authFetch('/sign-out', { method: 'POST' });
  session = null;
  updateAuthUI();
}

/* ============================================================
   API — DATA (Neon Data API = PostgREST-compatible)
   ============================================================ */
async function dataFetch(path, opts = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    ...(opts.headers || {}),
  };
  if (session?.token) {
    headers['Authorization'] = `Bearer ${session.token}`;
  }
  return fetch(`${DATA_URL}${path}`, {
    ...opts,
    headers,
    credentials: 'include',
  });
}

async function fetchPapers() {
  loading = true;
  renderPapers();

  try {
    const params = new URLSearchParams();
    params.set('select', '*');
    params.set('order', 'created_at.desc');

    if (filters.subject)  params.set('subject',  `eq.${filters.subject}`);
    if (filters.semester) params.set('semester', `eq.${filters.semester}`);
    if (filters.year)     params.set('year',     `eq.${Number(filters.year)}`);

    const s = filters.search.trim();
    if (s) {
      const safe = s.replace(/[%_*]/g, '\\$&');
      params.set('or', `(title.ilike.*${safe}*,subject.ilike.*${safe}*,semester.ilike.*${safe}*)`);
    }

    const res = await dataFetch(`/papers?${params.toString()}`);

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        papers = [];
        renderPapers('auth');
        return;
      }
      throw new Error('Failed to load papers');
    }

    const data = await res.json();
    papers = Array.isArray(data) ? data : [];
    $('stat-total').textContent = papers.length;
    renderPapers();
  } catch (err) {
    console.error('fetchPapers error:', err);
    papers = [];
    renderPapers('error');
  } finally {
    loading = false;
  }
}

async function insertPaper(paper) {
  const res = await dataFetch('/papers', {
    method: 'POST',
    headers: { 'Prefer': 'return=representation' },
    body: JSON.stringify(paper),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `Upload failed (${res.status})`);
  }
  return res.json();
}

/* ============================================================
   UI — RENDER
   ============================================================ */
function renderPapers(state = 'normal') {
  const grid = $('papers-grid');

  if (loading) {
    grid.innerHTML = Array.from({ length: 6 })
      .map(() => '<div class="skeleton"></div>')
      .join('');
    return;
  }

  if (state === 'auth') {
    grid.innerHTML = `
      <div class="empty-state">
        <div class="empty-emoji">🔒</div>
        <div class="empty-title">Sign in to view papers</div>
        <p class="empty-subtitle">Please sign in to browse the PYQ library.</p>
        <button class="btn btn-primary" style="margin-top:16px"
          onclick="document.getElementById('auth-modal').hidden=false">
          Sign In
        </button>
      </div>`;
    return;
  }

  if (state === 'error') {
    grid.innerHTML = `
      <div class="empty-state">
        <div class="empty-emoji">⚠️</div>
        <div class="empty-title">Could not load papers</div>
        <p class="empty-subtitle">Check your config.js URLs or CORS settings.</p>
      </div>`;
    return;
  }

  if (!papers.length) {
    grid.innerHTML = `
      <div class="empty-state">
        <div class="empty-emoji">📭</div>
        <div class="empty-title">No papers found</div>
        <p class="empty-subtitle">Try adjusting your filters or upload the first one!</p>
      </div>`;
    return;
  }

  grid.innerHTML = papers.map(renderPaperCard).join('');
}

function renderPaperCard(p) {
  const tags = [
    p.subject    && `<span class="tag">${escapeHtml(p.subject)}</span>`,
    p.semester   && `<span class="tag">${escapeHtml(p.semester)}</span>`,
    p.exam_type  && `<span class="tag">${escapeHtml(p.exam_type)}</span>`,
  ].filter(Boolean).join('');

  const links = [
    p.pdf_url && `<a href="${escapeHtml(p.pdf_url)}" target="_blank" rel="noopener" class="paper-link pdf">📄 PDF</a>`,
    p.drive_link && `<a href="${escapeHtml(p.drive_link)}" target="_blank" rel="noopener" class="paper-link drive">📁 Drive</a>`,
  ].filter(Boolean).join('');

  return `
    <article class="paper-card">
      <div class="paper-header">
        <h3 class="paper-title">${escapeHtml(p.title)}</h3>
        ${p.year ? `<span class="paper-year">${escapeHtml(p.year)}</span>` : ''}
      </div>
      ${tags ? `<div class="paper-tags">${tags}</div>` : ''}
      ${links ? `<div class="paper-links">${links}</div>` : ''}
    </article>`;
}

/* ============================================================
   UI — AUTH STATE
   ============================================================ */
function updateAuthUI() {
  const btnSignIn = $('btn-signin');
  const btnUpload = $('btn-upload');
  const userMenu  = $('user-menu');

  if (session) {
    btnSignIn.hidden = true;
    btnUpload.hidden = false;
    userMenu.hidden  = false;

    const email = session.user.email || '';
    const name  = session.user.name || email;
    $('user-email').textContent   = email;
    $('dropdown-email').textContent = email;
    $('user-avatar').textContent  = (name[0] || '?').toUpperCase();
  } else {
    btnSignIn.hidden = false;
    btnUpload.hidden = true;
    userMenu.hidden  = true;
    $('user-dropdown').hidden = true;
  }
}

/* ============================================================
   UI — POPULATE DROPDOWNS
   ============================================================ */
function populateSelect(id, items, placeholder = true) {
  const sel = $(id);
  const existing = sel.querySelector('option');
  // Keep first placeholder option, replace rest
  while (sel.options.length > (placeholder ? 1 : 0)) sel.remove(1);
  items.forEach((item) => {
    const o = document.createElement('option');
    o.value = item;
    o.textContent = item;
    sel.appendChild(o);
  });
}

function populateAllSelects() {
  populateSelect('filter-subject', SUBJECTS);
  populateSelect('filter-semester', SEMESTERS);
  populateSelect('filter-year', YEARS);
  populateSelect('u-subject', SUBJECTS);
  populateSelect('u-semester', SEMESTERS);
  populateSelect('u-year', YEARS);
  populateSelect('u-exam-type', EXAM_TYPES);
}

/* ============================================================
   UI — MODALS
   ============================================================ */
function openModal(id)  { $(id).hidden = false; }
function closeModal(id) { $(id).hidden = true; }

document.addEventListener('click', (e) => {
  // Close modal by button
  const closeBtn = e.target.closest('[data-close]');
  if (closeBtn) closeModal(closeBtn.dataset.close);

  // Close modal by clicking outside
  if (e.target.classList?.contains('modal')) e.target.hidden = true;

  // Toggle user dropdown
  if (e.target.closest('#user-btn')) {
    $('user-dropdown').hidden = !$('user-dropdown').hidden;
  } else if (!e.target.closest('#user-menu')) {
    $('user-dropdown').hidden = true;
  }
});

/* ============================================================
   UI — AUTH TABS
   ============================================================ */
document.querySelectorAll('.auth-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.auth-tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    const which = tab.dataset.tab;
    $('signin-form').hidden = which !== 'signin';
    $('signup-form').hidden = which !== 'signup';
  });
});

/* ============================================================
   EVENT BINDINGS
   ============================================================ */
function bindEvents() {
  // Sign In open
  $('btn-signin').addEventListener('click', () => openModal('auth-modal'));

  // Upload open
  $('btn-upload').addEventListener('click', () => {
    if (!session) { openModal('auth-modal'); return; }
    openModal('upload-modal');
  });

  // Sign Out
  $('btn-signout').addEventListener('click', async () => {
    await signOut();
    $('user-dropdown').hidden = true;
    showToast('Signed out successfully');
    fetchPapers();
  });

  // Sign In submit
  $('signin-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('signin-error');
    errEl.classList.remove('show');
    const btn = e.submitter || e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Signing in…';
    try {
      await signIn($('signin-email').value.trim(), $('signin-password').value);
      session = await getSession();
      updateAuthUI();
      closeModal('auth-modal');
      showToast('Welcome back! 👋');
      fetchPapers();
      $('signin-form').reset();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.add('show');
    } finally {
      btn.disabled = false; btn.textContent = 'Sign In';
    }
  });

  // Sign Up submit
  $('signup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('signup-error');
    errEl.classList.remove('show');
    const btn = e.submitter || e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Creating account…';
    try {
      await signUp(
        $('signup-name').value.trim(),
        $('signup-email').value.trim(),
        $('signup-password').value,
      );
      session = await getSession();
      updateAuthUI();
      closeModal('auth-modal');
      showToast('Account created! 🎉');
      fetchPapers();
      $('signup-form').reset();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.add('show');
    } finally {
      btn.disabled = false; btn.textContent = 'Create Account';
    }
  });

  // Upload submit
  $('upload-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('upload-error');
    errEl.classList.remove('show');

    const title = $('u-title').value.trim();
    const subject = $('u-subject').value;
    const pdf = $('u-pdf-url').value.trim();
    const drive = $('u-drive-link').value.trim();

    if (!title || !subject) {
      errEl.textContent = 'Title and Subject are required.';
      errEl.classList.add('show');
      return;
    }
    if (!pdf && !drive) {
      errEl.textContent = 'Provide at least one link (PDF URL or Drive link).';
      errEl.classList.add('show');
      return;
    }
    if (!session) {
      errEl.textContent = 'Please sign in first.';
      errEl.classList.add('show');
      return;
    }

    const btn = e.submitter || e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Uploading…';

    try {
      await insertPaper({
        title,
        subject,
        semester:  $('u-semester').value  || null,
        year:      $('u-year').value ? Number($('u-year').value) : null,
        exam_type: $('u-exam-type').value || null,
        pdf_url:   pdf || null,
        drive_link: drive || null,
        uploaded_by: session.user.id,
      });
      closeModal('upload-modal');
      $('upload-form').reset();
      showToast('Paper uploaded! ✅');
      fetchPapers();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.add('show');
    } finally {
      btn.disabled = false; btn.textContent = 'Upload Paper';
    }
  });

  // Filters
  const applyFilters = () => {
    filters.search   = $('search').value;
    filters.subject  = $('filter-subject').value;
    filters.semester = $('filter-semester').value;
    filters.year     = $('filter-year').value;
    updateClearFiltersVisibility();
    fetchPapers();
  };

  let searchTimer;
  $('search').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applyFilters, 300);
  });
  $('filter-subject').addEventListener('change', applyFilters);
  $('filter-semester').addEventListener('change', applyFilters);
  $('filter-year').addEventListener('change', applyFilters);

  $('clear-filters').addEventListener('click', () => {
    $('search').value = '';
    $('filter-subject').value = '';
    $('filter-semester').value = '';
    $('filter-year').value = '';
    applyFilters();
  });
}

function updateClearFiltersVisibility() {
  const any = filters.search || filters.subject || filters.semester || filters.year;
  $('clear-filters').hidden = !any;
}

/* ============================================================
   INIT
   ============================================================ */
async function init() {
  $('year').textContent = new Date().getFullYear();
  populateAllSelects();
  bindEvents();

  // Check if already logged in
  session = await getSession();
  updateAuthUI();

  // Load papers
  fetchPapers();
}

document.addEventListener('DOMContentLoaded', init);
