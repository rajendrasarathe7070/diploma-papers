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

/**
 * Session fetch karo aur JWT token nikaalo.
 * Better Auth JWT ko alag-alag jagah se expose karta hai —
 * session.token, response header, ya /token endpoint.
 * Sab try karte hain taaki Data API ke liye token mil jaye.
 */
async function getSession() {
  try {
    const res = await authFetch('/get-session');
    if (!res.ok) return null;

    const data = await res.json();
    if (!data?.session || !data?.user) return null;

    let token = null;

    // 1. SABSE PEHLE header se JWT try karo (asli JWT yahin hota hai)
    const headerToken = res.headers.get('set-auth-jwt');
    if (headerToken) {
      token = headerToken.replace(/^Bearer\s+/i, '').trim();
    }

    // 2. Agar header nahi mila, to session.token use karo
    //    LEKIN sirf tab jab woh JWT format me ho (3 parts, eyJ se start)
    if (!token && typeof data.session.token === 'string') {
      const candidate = data.session.token.trim();
      if (candidate.split('.').length === 3 && candidate.startsWith('eyJ')) {
        token = candidate;
      }
    }

    // 3. Agar ab bhi nahi mila, to /token endpoint se try karo
    if (!token) {
      try {
        const tRes = await authFetch('/token', { method: 'GET' });
        if (tRes.ok) {
          const text = await tRes.text();
          // JSON ya plain text dono handle karo
          let parsed = null;
          try { parsed = JSON.parse(text); } catch (_) {}
          const candidate = parsed
            ? (parsed.token || parsed.jwt || parsed.access_token || '')
            : text;

          if (typeof candidate === 'string' && candidate.trim().startsWith('eyJ')) {
            token = candidate.trim();
          }
        }
      } catch (_) { /* ignore */ }
    }

    // Debug: token ka format check karo
    if (token) {
      const parts = token.split('.');
      console.log('[Auth] Token prefix:', token.slice(0, 20));
      console.log('[Auth] Token parts:', parts.length, '(JWT hone ke liye 3 hone chahiye)');
      console.log('[Auth] Looks like JWT:', parts.length === 3 && token.startsWith('eyJ'));
    } else {
      console.warn('[Auth] Session hai lekin koi valid JWT nahi mila.');
    }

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
   API — DATA (Neon Data API)

   IMPORTANT FIXES:
   - credentials: 'include' HATAYA — Data API Bearer token use
     karta hai, cookies nahi. Credentials include karne se
     CORS preflight fail ho sakta tha.
   - Content-Type sirf tab add karte hain jab body ho (POST/PATCH).
     GET par isse unnecessary preflight trigger hota tha.
   ============================================================ */
async function dataFetch(path, opts = {}) {
  const headers = {
    'Accept': 'application/json',
    ...(opts.headers || {}),
  };

  // Content-Type sirf tab jab body ho
  if (opts.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  // JWT token agar available hai to lagao
  if (session?.token) {
    headers['Authorization'] = `Bearer ${session.token}`;
  }

  return fetch(`${DATA_URL}${path}`, {
    ...opts,
    headers,
    // NOTE: credentials: 'include' yahan NAHI hai — CORS break karta tha
  });
}

async function fetchPapers() {
  loading = true;
  renderPapers();

  try {
    // Query string manually build karte hain taaki encoding clean rahe
    const parts = ['select=*', 'order=created_at.desc'];

    if (filters.subject) {
      parts.push(`subject=eq.${encodeURIComponent(filters.subject)}`);
    }
    if (filters.semester) {
      parts.push(`semester=eq.${encodeURIComponent(filters.semester)}`);
    }
    if (filters.year) {
      parts.push(`year=eq.${Number(filters.year)}`);
    }

    const searchTerm = filters.search.trim();
    if (searchTerm) {
      // PostgREST `or=` syntax — multiple ilike columns
      const s = searchTerm.replace(/[%_*]/g, '\\$&');
      const orExpr = `(title.ilike.*${s}*,subject.ilike.*${s}*,semester.ilike.*${s}*)`;
      parts.push(`or=${encodeURIComponent(orExpr)}`);
    }

    const url = `/papers?${parts.join('&')}`;

    console.log('[Data] URL:', DATA_URL + url);
    console.log('[Data] Token present:', session?.token ? 'YES' : 'NO');
    console.log('[Data] Session user:', session?.user?.email || '(none)');

    const res = await dataFetch(url);

    if (!res.ok) {
      // Exact error detail capture karo
      const errorBody = await res.text().catch(() => '<no body>');
      console.error('[Data] HTTP Status:', res.status);
      console.error('[Data] Response Body:', errorBody);

      if (res.status === 401 || res.status === 403) {
        papers = [];
        renderPapers('auth');
        loading = false;
        return;
      }

      // Baaki status (400/404/500) ke liye detailed error throw karo
      throw new Error(`HTTP ${res.status}: ${errorBody.slice(0, 300)}`);
    }

    const data = await res.json();
    papers = Array.isArray(data) ? data : [];
    $('stat-total').textContent = papers.length;
    console.log('[Data] Loaded papers:', papers.length);
    renderPapers();
  } catch (err) {
    console.error('[Data] fetchPapers error:', err.message);
    papers = [];
    renderPapers('error', err.message);
  } finally {
    loading = false;
  }
}

async function insertPaper(paper) {
  const res = await dataFetch('/papers', {
    method: 'POST',
    headers: {
      'Prefer': 'return=representation',
    },
    body: JSON.stringify(paper),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('[Data] Insert failed. Status:', res.status, 'Body:', body);
    let msg = `Upload failed (${res.status})`;
    try {
      const parsed = JSON.parse(body);
      msg = parsed.message || parsed.error || msg;
    } catch (_) {
      msg = body.slice(0, 200) || msg;
    }
    throw new Error(msg);
  }
  return res.json();
}

/* ============================================================
   UI — RENDER
   ============================================================ */
function renderPapers(state = 'normal', errorDetail = '') {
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
        <p class="empty-subtitle">${escapeHtml(errorDetail || 'Unknown error')}</p>
        <p class="empty-subtitle" style="margin-top:12px; font-size:12px; opacity:0.7">
          F12 → Console mein detailed logs dekhein
        </p>
        <button class="btn btn-primary" style="margin-top:16px"
          onclick="fetchPapers()">
          Retry
        </button>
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
  const closeBtn = e.target.closest('[data-close]');
  if (closeBtn) closeModal(closeBtn.dataset.close);
  if (e.target.classList?.contains('modal')) e.target.hidden = true;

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
  $('btn-signin').addEventListener('click', () => openModal('auth-modal'));

  $('btn-upload').addEventListener('click', () => {
    if (!session) { openModal('auth-modal'); return; }
    openModal('upload-modal');
  });

  $('btn-signout').addEventListener('click', async () => {
    await signOut();
    $('user-dropdown').hidden = true;
    showToast('Signed out successfully');
    fetchPapers();
  });

  // Sign In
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

  // Sign Up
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

  // Upload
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

  session = await getSession();
  updateAuthUI();

  fetchPapers();
}

document.addEventListener('DOMContentLoaded', init);

// Retry button ke liye global expose
window.fetchPapers = fetchPapers;