// /* ============================================================
//    PYQ PORTAL — Vanilla JS + Neon Auth + Neon Data API
//    Created by Rajendra Sarathe
//    ============================================================ */

// const { AUTH_URL, DATA_URL } = window.NEON_CONFIG;

// /* ---------- CONSTANTS ---------- */
// const SUBJECTS = [
//   'Mathematics', 'Physics', 'Chemistry', 'Computer Science',
//   'Electronics', 'Mechanical', 'Civil', 'Electrical',
//   'English', 'Other',
// ];
// const SEMESTERS = ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4', 'Sem 5', 'Sem 6', 'Sem 7', 'Sem 8'];
// const EXAM_TYPES = ['Mid Term', 'End Sem', 'Unit Test', 'Other'];
// const YEARS = [2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018];

// /* ---------- STATE ---------- */
// let session = null; // { token, user: { id, email, name } } | null
// let papers = [];
// let filters = { search: '', subject: '', semester: '', year: '' };
// let loading = false;

// /* ---------- HELPERS ---------- */
// const $ = (id) => document.getElementById(id);
// const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
//   '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
// }[c]));

// function showToast(msg, type = 'success') {
//   const t = $('toast');
//   t.textContent = msg;
//   t.className = 'toast ' + type;
//   t.hidden = false;
//   clearTimeout(showToast._timer);
//   showToast._timer = setTimeout(() => { t.hidden = true; }, 3200);
// }

// /* ============================================================
//    API — AUTH (Better Auth under the hood)
//    ============================================================ */
// async function authFetch(path, opts = {}) {
//   return fetch(`${AUTH_URL}${path}`, {
//     credentials: 'include',
//     ...opts,
//     headers: {
//       'Content-Type': 'application/json',
//       ...(opts.headers || {}),
//     },
//   });
// }

// /**
//  * Session fetch karo aur JWT token nikaalo.
//  * Better Auth JWT ko alag-alag jagah se expose karta hai —
//  * session.token, response header, ya /token endpoint.
//  * Sab try karte hain taaki Data API ke liye token mil jaye.
//  */
// async function getSession() {
//   try {
//     const res = await authFetch('/get-session');
//     if (!res.ok) return null;

//     const data = await res.json();
//     if (!data?.session || !data?.user) return null;

//     let token = null;

//     // 1. SABSE PEHLE header se JWT try karo (asli JWT yahin hota hai)
//     const headerToken = res.headers.get('set-auth-jwt');
//     if (headerToken) {
//       token = headerToken.replace(/^Bearer\s+/i, '').trim();
//     }

//     // 2. Agar header nahi mila, to session.token use karo
//     //    LEKIN sirf tab jab woh JWT format me ho (3 parts, eyJ se start)
//     if (!token && typeof data.session.token === 'string') {
//       const candidate = data.session.token.trim();
//       if (candidate.split('.').length === 3 && candidate.startsWith('eyJ')) {
//         token = candidate;
//       }
//     }

//     // 3. Agar ab bhi nahi mila, to /token endpoint se try karo
//     if (!token) {
//       try {
//         const tRes = await authFetch('/token', { method: 'GET' });
//         if (tRes.ok) {
//           const text = await tRes.text();
//           // JSON ya plain text dono handle karo
//           let parsed = null;
//           try { parsed = JSON.parse(text); } catch (_) {}
//           const candidate = parsed
//             ? (parsed.token || parsed.jwt || parsed.access_token || '')
//             : text;

//           if (typeof candidate === 'string' && candidate.trim().startsWith('eyJ')) {
//             token = candidate.trim();
//           }
//         }
//       } catch (_) { /* ignore */ }
//     }

//     // Debug: token ka format check karo
//     if (token) {
//       const parts = token.split('.');
//       console.log('[Auth] Token prefix:', token.slice(0, 20));
//       console.log('[Auth] Token parts:', parts.length, '(JWT hone ke liye 3 hone chahiye)');
//       console.log('[Auth] Looks like JWT:', parts.length === 3 && token.startsWith('eyJ'));
//     } else {
//       console.warn('[Auth] Session hai lekin koi valid JWT nahi mila.');
//     }

//     return { token, user: data.user };
//   } catch (err) {
//     console.warn('getSession failed:', err);
//     return null;
//   }
// }
// async function signIn(email, password) {
//   const res = await authFetch('/sign-in/email', {
//     method: 'POST',
//     body: JSON.stringify({ email, password }),
//   });
//   const data = await res.json().catch(() => ({}));
//   if (!res.ok) throw new Error(data.message || data.error || 'Sign in failed');
//   return data;
// }

// async function signUp(name, email, password) {
//   const res = await authFetch('/sign-up/email', {
//     method: 'POST',
//     body: JSON.stringify({ name, email, password }),
//   });
//   const data = await res.json().catch(() => ({}));
//   if (!res.ok) throw new Error(data.message || data.error || 'Sign up failed');
//   return data;
// }

// async function signOut() {
//   await authFetch('/sign-out', { method: 'POST' });
//   session = null;
//   updateAuthUI();
// }

// /* ============================================================
//    API — DATA (Neon Data API)

//    IMPORTANT FIXES:
//    - credentials: 'include' HATAYA — Data API Bearer token use
//      karta hai, cookies nahi. Credentials include karne se
//      CORS preflight fail ho sakta tha.
//    - Content-Type sirf tab add karte hain jab body ho (POST/PATCH).
//      GET par isse unnecessary preflight trigger hota tha.
//    ============================================================ */
// async function dataFetch(path, opts = {}) {
//   const headers = {
//     'Accept': 'application/json',
//     ...(opts.headers || {}),
//   };

//   // Content-Type sirf tab jab body ho
//   if (opts.body && !headers['Content-Type']) {
//     headers['Content-Type'] = 'application/json';
//   }

//   // JWT token agar available hai to lagao
//   if (session?.token) {
//     headers['Authorization'] = `Bearer ${session.token}`;
//   }

//   return fetch(`${DATA_URL}${path}`, {
//     ...opts,
//     headers,
//     // NOTE: credentials: 'include' yahan NAHI hai — CORS break karta tha
//   });
// }

// async function fetchPapers() {
//   loading = true;
//   renderPapers();

//   try {
//     const parts = ['select=*', 'order=created_at.desc', 'limit=200'];

//     if (filters.subject) {
//       parts.push(`subject=eq.${encodeURIComponent(filters.subject)}`);
//     }
//     if (filters.semester) {
//       parts.push(`semester=eq.${encodeURIComponent(filters.semester)}`);
//     }
//     if (filters.year) {
//       parts.push(`year=eq.${Number(filters.year)}`);
//     }

//     const searchTerm = filters.search.trim();
//     if (searchTerm) {
//       const s = searchTerm.replace(/[%_*]/g, '\\$&');
//       const orExpr = `(title.ilike.*${s}*,subject.ilike.*${s}*,semester.ilike.*${s}*)`;
//       parts.push(`or=${encodeURIComponent(orExpr)}`);
//     }

//     const url = `/papers?${parts.join('&')}`;
//     console.log('[Data] URL:', DATA_URL + url);

//     const res = await dataFetch(url);

//     if (!res.ok) {
//       const errorBody = await res.text().catch(() => '<no body>');
//       console.error('[Data] HTTP Status:', res.status, 'Body:', errorBody);

//       loading = false;  // ✅ pehle set karo

//       if (res.status === 401 || res.status === 403) {
//         papers = [];
//         renderPapers('auth');
//         return;
//       }
//       throw new Error(`HTTP ${res.status}: ${errorBody.slice(0, 300)}`);
//     }

//     const data = await res.json();
//     papers = Array.isArray(data) ? data : [];
//     $('stat-total').textContent = papers.length;

//     loading = false;   // ✅ render se PEHLE false karo
//     console.log('[Data] Loaded papers:', papers.length);
//     renderPapers();
//   } catch (err) {
//     loading = false;   // ✅ error path me bhi false karo
//     console.error('[Data] fetchPapers error:', err.message);
//     papers = [];
//     renderPapers('error', err.message);
//   }
// }

// async function insertPaper(paper) {
//   const res = await dataFetch('/papers', {
//     method: 'POST',
//     headers: {
//       'Prefer': 'return=representation',
//     },
//     body: JSON.stringify(paper),
//   });

//   if (!res.ok) {
//     const body = await res.text().catch(() => '');
//     console.error('[Data] Insert failed. Status:', res.status, 'Body:', body);
//     let msg = `Upload failed (${res.status})`;
//     try {
//       const parsed = JSON.parse(body);
//       msg = parsed.message || parsed.error || msg;
//     } catch (_) {
//       msg = body.slice(0, 200) || msg;
//     }
//     throw new Error(msg);
//   }
//   return res.json();
// }

// /* ============================================================
//    UI — RENDER
//    ============================================================ */
// function renderPapers(state = 'normal', errorDetail = '') {
//   const grid = $('papers-grid');

//   if (loading) {
//     grid.innerHTML = Array.from({ length: 6 })
//       .map(() => '<div class="skeleton"></div>')
//       .join('');
//     return;
//   }

//   if (state === 'auth') {
//     grid.innerHTML = `
//       <div class="empty-state">
//         <div class="empty-emoji">🔒</div>
//         <div class="empty-title">Sign in to view papers</div>
//         <p class="empty-subtitle">Please sign in to browse the PYQ library.</p>
//         <button class="btn btn-primary" style="margin-top:16px"
//           onclick="document.getElementById('auth-modal').hidden=false">
//           Sign In
//         </button>
//       </div>`;
//     return;
//   }

//   if (state === 'error') {
//     grid.innerHTML = `
//       <div class="empty-state">
//         <div class="empty-emoji">⚠️</div>
//         <div class="empty-title">Could not load papers</div>
//         <p class="empty-subtitle">${escapeHtml(errorDetail || 'Unknown error')}</p>
//         <p class="empty-subtitle" style="margin-top:12px; font-size:12px; opacity:0.7">
//           F12 → Console mein detailed logs dekhein
//         </p>
//         <button class="btn btn-primary" style="margin-top:16px"
//           onclick="fetchPapers()">
//           Retry
//         </button>
//       </div>`;
//     return;
//   }

//   if (!papers.length) {
//     grid.innerHTML = `
//       <div class="empty-state">
//         <div class="empty-emoji">📭</div>
//         <div class="empty-title">No papers found</div>
//         <p class="empty-subtitle">Try adjusting your filters or upload the first one!</p>
//       </div>`;
//     return;
//   }

//   grid.innerHTML = papers.map(renderPaperCard).join('');
// }

// function renderPaperCard(p) {
//   const tags = [
//     p.subject    && `<span class="tag">${escapeHtml(p.subject)}</span>`,
//     p.semester   && `<span class="tag">${escapeHtml(p.semester)}</span>`,
//     p.exam_type  && `<span class="tag">${escapeHtml(p.exam_type)}</span>`,
//   ].filter(Boolean).join('');

//   const links = [
//     p.pdf_url && `<a href="${escapeHtml(p.pdf_url)}" target="_blank" rel="noopener" class="paper-link pdf">📄 PDF</a>`,
//     p.drive_link && `<a href="${escapeHtml(p.drive_link)}" target="_blank" rel="noopener" class="paper-link drive">📁 Drive</a>`,
//   ].filter(Boolean).join('');

//   return `
//     <article class="paper-card">
//       <div class="paper-header">
//         <h3 class="paper-title">${escapeHtml(p.title)}</h3>
//         ${p.year ? `<span class="paper-year">${escapeHtml(p.year)}</span>` : ''}
//       </div>
//       ${tags ? `<div class="paper-tags">${tags}</div>` : ''}
//       ${links ? `<div class="paper-links">${links}</div>` : ''}
//     </article>`;
// }

// /* ============================================================
//    UI — AUTH STATE
//    ============================================================ */
// function updateAuthUI() {
//   const btnSignIn = $('btn-signin');
//   const btnUpload = $('btn-upload');
//   const userMenu  = $('user-menu');

//   if (session) {
//     btnSignIn.hidden = true;
//     btnUpload.hidden = false;
//     userMenu.hidden  = false;

//     const email = session.user.email || '';
//     const name  = session.user.name || email;
//     $('user-email').textContent   = email;
//     $('dropdown-email').textContent = email;
//     $('user-avatar').textContent  = (name[0] || '?').toUpperCase();
//   } else {
//     btnSignIn.hidden = false;
//     btnUpload.hidden = true;
//     userMenu.hidden  = true;
//     $('user-dropdown').hidden = true;
//   }
// }

// /* ============================================================
//    UI — POPULATE DROPDOWNS
//    ============================================================ */
// function populateSelect(id, items, placeholder = true) {
//   const sel = $(id);
//   while (sel.options.length > (placeholder ? 1 : 0)) sel.remove(1);
//   items.forEach((item) => {
//     const o = document.createElement('option');
//     o.value = item;
//     o.textContent = item;
//     sel.appendChild(o);
//   });
// }

// function populateAllSelects() {
//   populateSelect('filter-subject', SUBJECTS);
//   populateSelect('filter-semester', SEMESTERS);
//   populateSelect('filter-year', YEARS);
//   populateSelect('u-subject', SUBJECTS);
//   populateSelect('u-semester', SEMESTERS);
//   populateSelect('u-year', YEARS);
//   populateSelect('u-exam-type', EXAM_TYPES);
// }

// /* ============================================================
//    UI — MODALS
//    ============================================================ */
// function openModal(id)  { $(id).hidden = false; }
// function closeModal(id) { $(id).hidden = true; }

// document.addEventListener('click', (e) => {
//   const closeBtn = e.target.closest('[data-close]');
//   if (closeBtn) closeModal(closeBtn.dataset.close);
//   if (e.target.classList?.contains('modal')) e.target.hidden = true;

//   if (e.target.closest('#user-btn')) {
//     $('user-dropdown').hidden = !$('user-dropdown').hidden;
//   } else if (!e.target.closest('#user-menu')) {
//     $('user-dropdown').hidden = true;
//   }
// });

// /* ============================================================
//    UI — AUTH TABS
//    ============================================================ */
// document.querySelectorAll('.auth-tab').forEach((tab) => {
//   tab.addEventListener('click', () => {
//     document.querySelectorAll('.auth-tab').forEach((t) => t.classList.remove('active'));
//     tab.classList.add('active');
//     const which = tab.dataset.tab;
//     $('signin-form').hidden = which !== 'signin';
//     $('signup-form').hidden = which !== 'signup';
//   });
// });

// /* ============================================================
//    EVENT BINDINGS
//    ============================================================ */
// function bindEvents() {
//   $('btn-signin').addEventListener('click', () => openModal('auth-modal'));

//   $('btn-upload').addEventListener('click', () => {
//     if (!session) { openModal('auth-modal'); return; }
//     openModal('upload-modal');
//   });

//   $('btn-signout').addEventListener('click', async () => {
//     await signOut();
//     $('user-dropdown').hidden = true;
//     showToast('Signed out successfully');
//     fetchPapers();
//   });

//   // Sign In
//   $('signin-form').addEventListener('submit', async (e) => {
//     e.preventDefault();
//     const errEl = $('signin-error');
//     errEl.classList.remove('show');
//     const btn = e.submitter || e.target.querySelector('button[type=submit]');
//     btn.disabled = true; btn.textContent = 'Signing in…';
//     try {
//       await signIn($('signin-email').value.trim(), $('signin-password').value);
//       session = await getSession();
//       updateAuthUI();
//       closeModal('auth-modal');
//       showToast('Welcome back! 👋');
//       fetchPapers();
//       $('signin-form').reset();
//     } catch (err) {
//       errEl.textContent = err.message;
//       errEl.classList.add('show');
//     } finally {
//       btn.disabled = false; btn.textContent = 'Sign In';
//     }
//   });

//   // Sign Up
//   $('signup-form').addEventListener('submit', async (e) => {
//     e.preventDefault();
//     const errEl = $('signup-error');
//     errEl.classList.remove('show');
//     const btn = e.submitter || e.target.querySelector('button[type=submit]');
//     btn.disabled = true; btn.textContent = 'Creating account…';
//     try {
//       await signUp(
//         $('signup-name').value.trim(),
//         $('signup-email').value.trim(),
//         $('signup-password').value,
//       );
//       session = await getSession();
//       updateAuthUI();
//       closeModal('auth-modal');
//       showToast('Account created! 🎉');
//       fetchPapers();
//       $('signup-form').reset();
//     } catch (err) {
//       errEl.textContent = err.message;
//       errEl.classList.add('show');
//     } finally {
//       btn.disabled = false; btn.textContent = 'Create Account';
//     }
//   });

//   // Upload
//   $('upload-form').addEventListener('submit', async (e) => {
//     e.preventDefault();
//     const errEl = $('upload-error');
//     errEl.classList.remove('show');

//     const title = $('u-title').value.trim();
//     const subject = $('u-subject').value;
//     const pdf = $('u-pdf-url').value.trim();
//     const drive = $('u-drive-link').value.trim();

//     if (!title || !subject) {
//       errEl.textContent = 'Title and Subject are required.';
//       errEl.classList.add('show');
//       return;
//     }
//     if (!pdf && !drive) {
//       errEl.textContent = 'Provide at least one link (PDF URL or Drive link).';
//       errEl.classList.add('show');
//       return;
//     }
//     if (!session) {
//       errEl.textContent = 'Please sign in first.';
//       errEl.classList.add('show');
//       return;
//     }

//     const btn = e.submitter || e.target.querySelector('button[type=submit]');
//     btn.disabled = true; btn.textContent = 'Uploading…';

//     try {
//       await insertPaper({
//         title,
//         subject,
//         semester:  $('u-semester').value  || null,
//         year:      $('u-year').value ? Number($('u-year').value) : null,
//         exam_type: $('u-exam-type').value || null,
//         pdf_url:   pdf || null,
//         drive_link: drive || null,
//         uploaded_by: session.user.id,
//       });
//       closeModal('upload-modal');
//       $('upload-form').reset();
//       showToast('Paper uploaded! ✅');
//       fetchPapers();
//     } catch (err) {
//       errEl.textContent = err.message;
//       errEl.classList.add('show');
//     } finally {
//       btn.disabled = false; btn.textContent = 'Upload Paper';
//     }
//   });

//   // Filters
//   const applyFilters = () => {
//     filters.search   = $('search').value;
//     filters.subject  = $('filter-subject').value;
//     filters.semester = $('filter-semester').value;
//     filters.year     = $('filter-year').value;
//     updateClearFiltersVisibility();
//     fetchPapers();
//   };

//   let searchTimer;
//   $('search').addEventListener('input', () => {
//     clearTimeout(searchTimer);
//     searchTimer = setTimeout(applyFilters, 300);
//   });
//   $('filter-subject').addEventListener('change', applyFilters);
//   $('filter-semester').addEventListener('change', applyFilters);
//   $('filter-year').addEventListener('change', applyFilters);

//   $('clear-filters').addEventListener('click', () => {
//     $('search').value = '';
//     $('filter-subject').value = '';
//     $('filter-semester').value = '';
//     $('filter-year').value = '';
//     applyFilters();
//   });
// }

// function updateClearFiltersVisibility() {
//   const any = filters.search || filters.subject || filters.semester || filters.year;
//   $('clear-filters').hidden = !any;
// }

// /* ============================================================
//    INIT
//    ============================================================ */
// async function init() {
//   $('year').textContent = new Date().getFullYear();
//   populateAllSelects();
//   bindEvents();

//   session = await getSession();
//   updateAuthUI();

//   fetchPapers();
// }

// document.addEventListener('DOMContentLoaded', init);

// // Retry button ke liye global expose
// window.fetchPapers = fetchPapers;
/* ============================================================
   DIPLOMA PAPERS — Vanilla JS + Neon Auth + Neon Data API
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
const PAGE_SIZE = 60;

/* ---------- STATE ---------- */
let session = null;
let allPapers = [];
let filters = { search: '', subject: '', semester: '', year: '' };
let activeSubject = null;
let visibleCount = PAGE_SIZE;
let loading = true;

/* ---------- HELPERS ---------- */
const $ = (id) => document.getElementById(id);
const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

function showToast(msg, type = 'success') {
  const el = $('toast');
  const body = $('toast-body');
  body.textContent = msg;
  el.className = 'toast';
  if (type === 'success') body.classList.remove('text-danger');
  else body.classList.add('text-danger');
  bootstrap.Toast.getOrCreateInstance(el, { delay: 3000 }).show();
}

/* ============================================================
   AUTH API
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

    let token = null;

    // Header se JWT try karo (asli JWT yahin hota hai)
    const headerToken = res.headers.get('set-auth-jwt');
    if (headerToken) token = headerToken.replace(/^Bearer\s+/i, '').trim();

    // Fallback: session.token agar JWT format me ho
    if (!token && typeof data.session.token === 'string') {
      const c = data.session.token.trim();
      if (c.split('.').length === 3 && c.startsWith('eyJ')) token = c;
    }

    return { token, user: data.user };
  } catch (err) {
    console.warn('getSession failed:', err);
    return null;
  }
}

/* ---------- ANONYMOUS TOKEN (public read ke liye) ---------- */
let anonToken = null;        // { token, expiresAt }
let anonTokenPromise = null;

async function getAnonymousToken() {
  // Valid cached token? (30 sec buffer)
  if (anonToken && anonToken.expiresAt > Date.now() + 30_000) {
    return anonToken.token;
  }

  // Duplicate concurrent calls avoid karo
  if (anonTokenPromise) return anonTokenPromise;

  anonTokenPromise = (async () => {
    try {
      const res = await fetch(`${AUTH_URL}/token/anonymous`, {
        method: 'GET',
        credentials: 'include',
        headers: { 'Accept': 'application/json' },
      });

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        console.warn('[Auth] Anonymous token failed:', res.status, body);
        return null;
      }

      const data = await res.json();
      if (!data?.token) return null;

      const raw = Number(data.expires_at);
      const expiresAt = raw > 1e12 ? raw : (raw || 0) * 1000;

      anonToken = {
        token: data.token,
        expiresAt: expiresAt || Date.now() + 10 * 60 * 1000,
      };

      console.log('[Auth] Anonymous JWT cached. Expires:',
        new Date(anonToken.expiresAt).toLocaleTimeString());

      return anonToken.token;
    } catch (err) {
      console.warn('[Auth] Anonymous token error:', err);
      return null;
    } finally {
      anonTokenPromise = null;
    }
  })();

  return anonTokenPromise;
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
   DATA API
   ============================================================ */
async function dataFetch(path, opts = {}) {
  const headers = { 'Accept': 'application/json', ...(opts.headers || {}) };
  if (opts.body) headers['Content-Type'] = 'application/json';

  // 1. Logged-in user ka JWT (agar login hai to yahi use hoga)
  let token = session?.token || null;

  // 2. Login nahi hai to anonymous JWT lo
  if (!token) {
    token = await getAnonymousToken();
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  } else {
    console.warn('[Data] No JWT available — PGRST302 aayega');
  }

  return fetch(`${DATA_URL}${path}`, { ...opts, headers });
}

async function loadAllPapers() {
  loading = true;
  render();
  try {
    const fields = 'id,title,subject,semester,year,exam_type,pdf_url,drive_link';
    const res = await dataFetch(`/papers?select=${fields}&limit=5000`);
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
    }
    const data = await res.json();
    allPapers = Array.isArray(data) ? data : [];
    updateStats();
  } catch (err) {
    console.error('[Data] load error:', err.message);
    allPapers = [];
    loading = false;
    $('content').innerHTML = `
      <div class="empty-state">
        <div class="icon"><i class="bi bi-exclamation-triangle"></i></div>
        <div class="fw-semibold mb-1">Could not load papers</div>
        <div class="small text-muted">${escapeHtml(err.message)}</div>
        <button class="btn btn-sm btn-primary mt-3" onclick="loadAllPapers()">Retry</button>
      </div>`;
    return;
  }
  loading = false;
  render();
}

async function insertPaper(paper) {
  const res = await dataFetch('/papers', {
    method: 'POST',
    headers: { 'Prefer': 'return=representation' },
    body: JSON.stringify(paper),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    let msg = `Upload failed (${res.status})`;
    try {
      const j = JSON.parse(body);
      msg = j.message || j.error || msg;
    } catch (_) {
      msg = body.slice(0, 200) || msg;
    }
    throw new Error(msg);
  }
  return res.json();
}

/* ============================================================
   FILTERING (client-side)
   ============================================================ */
function getFilteredPapers() {
  let list = allPapers;

  const q = filters.search.toLowerCase().trim();
  if (q) {
    list = list.filter((p) =>
      (p.title || '').toLowerCase().includes(q) ||
      (p.subject || '').toLowerCase().includes(q) ||
      (p.semester || '').toLowerCase().includes(q)
    );
  }
  if (activeSubject) list = list.filter((p) => p.subject === activeSubject);
  if (filters.semester) list = list.filter((p) => p.semester === filters.semester);
  if (filters.year) list = list.filter((p) => Number(p.year) === Number(filters.year));

  return list;
}

function getGroups() {
  const map = new Map();
  allPapers.forEach((p) => {
    const key = p.subject || 'Other';
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(p);
  });

  return Array.from(map.entries()).map(([subject, list]) => {
    const years = [...new Set(list.map((p) => p.year).filter(Boolean))];
    const minY = years.length ? Math.min(...years) : null;
    const maxY = years.length ? Math.max(...years) : null;
    const yearRange =
      !years.length ? '' :
      minY === maxY ? String(minY) :
      `${minY}–${maxY}`;

    const sems = [...new Set(list.map((p) => p.semester).filter(Boolean))].sort();
    const semRange = sems.length ? `${sems[0]}${sems.length > 1 ? '…' + sems[sems.length - 1] : ''}` : '';

    return { subject, count: list.length, yearRange, semRange };
  }).sort((a, b) => b.count - a.count);
}

/* ============================================================
   RENDER
   ============================================================ */
function updateStats() {
  $('stat-total').textContent = allPapers.length.toLocaleString();
  $('stat-subjects').textContent = getGroups().length;
  const years = [...new Set(allPapers.map((p) => p.year).filter(Boolean))];
  $('stat-years').textContent = years.length;
}

function render() {
  if (loading) {
    $('content').innerHTML = `
      <div class="loading-state">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading papers…</div>
      </div>`;
    $('result-count').textContent = 'Loading…';
    $('toolbar').classList.add('d-none');
    return;
  }

  const hasQuery = filters.search.trim() !== '';
  const hasFilters = filters.semester || filters.year;
  const showPapers = hasQuery || hasFilters || activeSubject;

  if (showPapers) {
    renderPapersView();
  } else {
    renderGroupsView();
  }
}

function renderGroupsView() {
  const groups = getGroups();
  $('toolbar').classList.add('d-none');
  $('result-count').textContent = `${allPapers.length.toLocaleString()} papers · ${groups.length} subjects`;

  if (!groups.length) {
    $('content').innerHTML = `
      <div class="empty-state">
        <div class="icon"><i class="bi bi-inbox"></i></div>
        <div class="fw-semibold mb-1">No papers yet</div>
        <div class="small text-muted">Be the first to upload one!</div>
      </div>`;
    return;
  }

  const html = groups.map((g) => `
    <div class="col-6 col-md-4 col-lg-3 mb-3">
      <button class="group-card" data-subject="${escapeHtml(g.subject)}">
        <div class="group-card-top">
          <div class="group-icon">${escapeHtml((g.subject || '?')[0])}</div>
          <div class="group-count">
            ${g.count}
            <small>Papers</small>
          </div>
        </div>
        <div class="group-name">${escapeHtml(g.subject)}</div>
        <div class="group-meta">
          ${g.yearRange ? `<span class="meta-item"><i class="bi bi-calendar3"></i>${escapeHtml(g.yearRange)}</span>` : ''}
          ${g.semRange ? `<span class="meta-item"><i class="bi bi-journal-bookmark"></i>${escapeHtml(g.semRange)}</span>` : ''}
        </div>
      </button>
    </div>
  `).join('');

  $('content').innerHTML = `<div class="row">${html}</div>`;

  document.querySelectorAll('.group-card').forEach((card) => {
    card.addEventListener('click', () => {
      activeSubject = card.dataset.subject;
      visibleCount = PAGE_SIZE;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
}

function renderPapersView() {
  const papers = getFilteredPapers();
  visibleCount = Math.min(visibleCount, papers.length || PAGE_SIZE);

  // Toolbar
  $('toolbar').classList.remove('d-none');
  const contextParts = [];
  if (activeSubject) contextParts.push(`Subject: ${activeSubject}`);
  if (filters.search.trim()) contextParts.push(`Search: "${filters.search.trim()}"`);
  if (filters.semester) contextParts.push(filters.semester);
  if (filters.year) contextParts.push(filters.year);
  $('toolbar-context').textContent = contextParts.join(' · ');

  $('result-count').textContent = `${papers.length.toLocaleString()} papers`;

  if (!papers.length) {
    $('content').innerHTML = `
      <div class="empty-state">
        <div class="icon"><i class="bi bi-search"></i></div>
        <div class="fw-semibold mb-1">No papers found</div>
        <div class="small text-muted">Try a different search or clear the filters.</div>
      </div>`;
    return;
  }

  const toShow = papers.slice(0, visibleCount);
  const cards = toShow.map(renderPaperCard).join('');
  const hasMore = papers.length > visibleCount;

  $('content').innerHTML = `
    <div class="row">${cards}</div>
    ${hasMore ? `
      <div class="load-more-wrap">
        <button class="btn btn-outline-primary" id="load-more">
          Load More (${(papers.length - visibleCount).toLocaleString()} left)
        </button>
      </div>` : ''}
  `;

  if (hasMore) {
    $('load-more').addEventListener('click', () => {
      visibleCount += PAGE_SIZE;
      renderPapersView();
    });
  }
}

function renderPaperCard(p) {
  const tags = [
    p.semester && `<span class="paper-tag"><i class="bi bi-journal-bookmark me-1"></i>${escapeHtml(p.semester)}</span>`,
    p.exam_type && `<span class="paper-tag"><i class="bi bi-pencil-square me-1"></i>${escapeHtml(p.exam_type)}</span>`,
  ].filter(Boolean).join('');

  const actions = [
    p.pdf_url && `<a href="${escapeHtml(p.pdf_url)}" target="_blank" rel="noopener" class="btn btn-sm btn-outline-danger"><i class="bi bi-file-earmark-pdf"></i> PDF</a>`,
    p.drive_link && `<a href="${escapeHtml(p.drive_link)}" target="_blank" rel="noopener" class="btn btn-sm btn-outline-primary"><i class="bi bi-folder"></i> Drive</a>`,
  ].filter(Boolean).join('');

  return `
    <div class="col-md-6 col-lg-4 mb-3">
      <div class="paper-card">
        <div class="d-flex justify-content-between align-items-start mb-2 gap-2">
          <span class="paper-subject">${escapeHtml(p.subject || 'Other')}</span>
          ${p.year ? `<span class="paper-year"><i class="bi bi-calendar3"></i>${escapeHtml(p.year)}</span>` : ''}
        </div>
        <div class="paper-title">${escapeHtml(p.title)}</div>
        ${tags ? `<div class="paper-tags">${tags}</div>` : ''}
        ${actions ? `<div class="paper-actions">${actions}</div>` : ''}
      </div>
    </div>`;
}

/* ============================================================
   AUTH UI
   ============================================================ */
function updateAuthUI() {
  const btnSignIn = $('btn-signin');
  const userMenu = $('user-menu');

  if (session) {
    btnSignIn.classList.add('d-none');
    userMenu.classList.remove('d-none');
    const email = session.user.email || '';
    const name = session.user.name || email;
    $('user-name').textContent = name.split(' ')[0] || 'Account';
    $('user-email').textContent = email;
  } else {
    btnSignIn.classList.remove('d-none');
    userMenu.classList.add('d-none');
  }
}

/* ============================================================
   POPULATE DROPDOWNS
   ============================================================ */
function populateSelect(id, items) {
  const sel = $(id);
  items.forEach((item) => {
    const o = document.createElement('option');
    o.value = item;
    o.textContent = item;
    sel.appendChild(o);
  });
}

function populateAllSelects() {
  populateSelect('filter-semester', SEMESTERS);
  populateSelect('filter-year', YEARS.map(String));
  populateSelect('u-subject', SUBJECTS);
  populateSelect('u-semester', SEMESTERS);
  populateSelect('u-year', YEARS.map(String));
  populateSelect('u-exam-type', EXAM_TYPES);
}

/* ============================================================
   EVENTS
   ============================================================ */
function bindEvents() {
  // Upload button — login required
  $('btn-upload').addEventListener('click', () => {
    if (!session) {
      bootstrap.Modal.getOrCreateInstance($('auth-modal')).show();
      showToast('Please sign in to upload papers.', 'error');
      return;
    }
    bootstrap.Modal.getOrCreateInstance($('upload-modal')).show();
  });

  // Sign In open
  $('btn-signin').addEventListener('click', () => {
    bootstrap.Modal.getOrCreateInstance($('auth-modal')).show();
  });

  // Sign Out
  $('btn-signout').addEventListener('click', async () => {
    await signOut();
    showToast('Signed out.');
  });

  // Auth tabs
  document.querySelectorAll('.nav-link[data-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.nav-link[data-tab]').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const which = tab.dataset.tab;
      $('signin-form').classList.toggle('d-none', which !== 'signin');
      $('signup-form').classList.toggle('d-none', which !== 'signup');
    });
  });

  // Sign In submit
  $('signin-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('signin-error');
    errEl.classList.add('d-none');
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Signing in…';
    try {
      await signIn($('signin-email').value.trim(), $('signin-password').value);
      session = await getSession();
      updateAuthUI();
      bootstrap.Modal.getInstance($('auth-modal'))?.hide();
      showToast('Welcome back!');
      $('signin-form').reset();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('d-none');
    } finally {
      btn.disabled = false; btn.textContent = 'Sign In';
    }
  });

  // Sign Up submit
  $('signup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('signup-error');
    errEl.classList.add('d-none');
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Creating account…';
    try {
      await signUp(
        $('signup-name').value.trim(),
        $('signup-email').value.trim(),
        $('signup-password').value
      );
      session = await getSession();
      updateAuthUI();
      bootstrap.Modal.getInstance($('auth-modal'))?.hide();
      showToast('Account created!');
      $('signup-form').reset();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('d-none');
    } finally {
      btn.disabled = false; btn.textContent = 'Create Account';
    }
  });

  // Upload submit
  $('upload-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('upload-error');
    errEl.classList.add('d-none');

    const title = $('u-title').value.trim();
    const subject = $('u-subject').value;
    const pdf = $('u-pdf-url').value.trim();
    const drive = $('u-drive-link').value.trim();

    if (!title || !subject) {
      errEl.textContent = 'Paper name and subject are required.';
      errEl.classList.remove('d-none');
      return;
    }
    if (!pdf && !drive) {
      errEl.textContent = 'Add at least one link (PDF or Drive).';
      errEl.classList.remove('d-none');
      return;
    }
    if (!session) {
      errEl.textContent = 'Please sign in first.';
      errEl.classList.remove('d-none');
      return;
    }

    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Uploading…';

    try {
      await insertPaper({
        title,
        subject,
        semester: $('u-semester').value || null,
        year: $('u-year').value ? Number($('u-year').value) : null,
        exam_type: $('u-exam-type').value || null,
        pdf_url: pdf || null,
        drive_link: drive || null,
        uploaded_by: session.user.id,
      });
      bootstrap.Modal.getInstance($('upload-modal'))?.hide();
      $('upload-form').reset();
      showToast('Paper uploaded!');
      await loadAllPapers();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('d-none');
    } finally {
      btn.disabled = false; btn.textContent = 'Upload Paper';
    }
  });

  // Back to groups
  $('back-to-groups').addEventListener('click', () => {
    activeSubject = null;
    filters.search = '';
    filters.semester = '';
    filters.year = '';
    $('search').value = '';
    $('filter-semester').value = '';
    $('filter-year').value = '';
    visibleCount = PAGE_SIZE;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Search
  let searchTimer;
  $('search').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      filters.search = $('search').value;
      visibleCount = PAGE_SIZE;
      render();
    }, 250);
  });

  // Filters
  $('filter-semester').addEventListener('change', () => {
    filters.semester = $('filter-semester').value;
    visibleCount = PAGE_SIZE;
    render();
  });
  $('filter-year').addEventListener('change', () => {
    filters.year = $('filter-year').value;
    visibleCount = PAGE_SIZE;
    render();
  });






    // Social widget toggle
  const socialWidget = document.getElementById('social-widget');
  const socialToggle = document.getElementById('social-toggle');
  if (socialWidget && socialToggle) {
    // Default: collapsed (sirf toggle button dikhe)
    socialWidget.classList.add('collapsed');

    socialToggle.addEventListener('click', () => {
      socialWidget.classList.toggle('collapsed');
    });
  }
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

  await loadAllPapers();
}

document.addEventListener('DOMContentLoaded', init);
window.loadAllPapers = loadAllPapers;