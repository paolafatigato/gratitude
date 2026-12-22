/* ================================================
   GRATITUDE — MY JOURNAL  |  script.js
   ================================================
   1.  FIREBASE SETUP
   2.  CONFIG
   3.  SETTINGS SYSTEM
   4.  STORAGE (entries)
   5.  DATE UTILS
   6.  STREAK & POINTS  ← new formula
   7.  AUTO-SAVE
   8.  RENDER UI
   9.  PHOTO UPLOAD
   10. CALENDAR
   11. STATISTICS MODAL
   12. SHOP SYSTEM
   13. MISSIONS SYSTEM  ← new
   14. PROFILE MODAL
   15. EVENT LISTENERS
   16. INIT
   ================================================ */


/* ╔══════════════════════════════╗
   ║  1. FIREBASE SETUP           ║
   ╚══════════════════════════════╝ */

import { initializeApp }
  from "https://www.gstatic.com/firebasejs/9.6.1/firebase-app.js";
import { getAuth, onAuthStateChanged,
         signInWithEmailAndPassword, createUserWithEmailAndPassword,
         signOut, GoogleAuthProvider, signInWithPopup, updateProfile }
  from "https://www.gstatic.com/firebasejs/9.6.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, collection, getDocs }
  from "https://www.gstatic.com/firebasejs/9.6.1/firebase-firestore.js";
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL }
  from "https://www.gstatic.com/firebasejs/9.6.1/firebase-storage.js";

const firebaseConfig = {
  apiKey:            "AIzaSyCQ1rWGNGfx1IrdRMbjUs_5I-ywDLBVBRg",
  authDomain:        "gratitude-5be80.firebaseapp.com",
  projectId:         "gratitude-5be80",
  storageBucket:     "gratitude-5be80.firebasestorage.app",
  messagingSenderId: "1062077178731",
  appId:             "1:1062077178731:web:630650fb5021694bfc622e"
};

const firebaseApp    = initializeApp(firebaseConfig);
const auth           = getAuth(firebaseApp);
const db             = getFirestore(firebaseApp);
const storage        = getStorage(firebaseApp);
const googleProvider = new GoogleAuthProvider();


/* ╔══════════════════════════════╗
   ║  2. CONFIG                   ║
   ╚══════════════════════════════╝ */

const CONFIG = {
  MIN_ENTRIES:              3,
  POINTS_PER_ENTRY:         1,   // ⭐ per filled entry text
  STREAK_BONUS_THRESHOLD:   10,  // days before bonus kicks in
  STREAK_BONUS_PER_DAY:     10,  // extra ⭐ per day above threshold
  AUTOSAVE_DELAY_MS:        1400,

  // Funzione per ottenere la chiave localStorage specifica per utente
  getUserStorageKey: (baseKey) => {
    const user = auth?.currentUser;
    return user ? `${baseKey}_${user.uid}` : baseKey;
  },

  DEFAULT_CATEGORIES: [
    { label: 'School',     emoji: '📚', order: 1, active: true },
    { label: 'Love',       emoji: '❤️',  order: 2, active: true },
    { label: 'Sport',      emoji: '⚽', order: 3, active: true },
    { label: 'Friendship', emoji: '🤝', order: 4, active: true },
    { label: 'Work',       emoji: '💼', order: 5, active: true },
    { label: 'Family',     emoji: '🏡', order: 6, active: true },
    { label: 'Health',     emoji: '🌱', order: 7, active: true },
    { label: 'Other',      emoji: '✨', order: 8, active: true },
  ],

  HAPPINESS_EMOJIS: ['😞','😔','😕','😐','🙂','😊','😄','😁','🤩','🥰'],

  STORAGE_KEY:          'gratitude_data',
  SETTINGS_STORAGE_KEY: 'gratitudeSettings',
  SHOP_STORAGE_KEY:     'gratitude_shop',
  PROFILE_STORAGE_KEY:  'gratitude_profile',

  PHOTO_MAX_SIZE: 900,
  PHOTO_QUALITY:  0.75,
};

const state = { currentDate: new Date(), renderedKey: null };


/* ╔══════════════════════════════╗
   ║  3. SETTINGS SYSTEM          ║
   ╚══════════════════════════════╝ */

const defaultSettings = () => ({ categories: CONFIG.DEFAULT_CATEGORIES.map(c => ({ ...c })) });
let settings = defaultSettings();

/** Anything the user typed goes through this before entering innerHTML. */
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}

/** <option> list. A saved category that was renamed, hidden or deleted stays
    selectable, so re-saving an old day never silently drops it. */
function categoryOptionsHTML(selected = '') {
  const cats = getActiveCategories();
  const opts = ['<option value="">No category</option>',
    ...cats.map(c => `<option value="${esc(c.label)}" ${selected===c.label?'selected':''}>${esc(c.emoji)} ${esc(c.label)}</option>`)];
  if (selected && !cats.some(c => c.label === selected)) {
    const old = settings.categories.find(c => c.label === selected);
    opts.push(`<option value="${esc(selected)}" selected>${esc(old?.emoji || '✦')} ${esc(selected)}</option>`);
  }
  return opts.join('');
}

function saveSettings() {
  localStorage.setItem(CONFIG.getUserStorageKey(CONFIG.SETTINGS_STORAGE_KEY), JSON.stringify(settings));
  if (auth.currentUser) {
    setDoc(doc(db,'users',auth.currentUser.uid,'settings','data'), settings, { merge: true })
      .catch(e => console.warn('Settings sync failed:', e.message));
  }
}
function loadSettings() {
  const s = localStorage.getItem(CONFIG.getUserStorageKey(CONFIG.SETTINGS_STORAGE_KEY));
  if (s) { try { settings = JSON.parse(s); } catch(e) {} }
}
function getActiveCategories() {
  return settings.categories.filter(c => c.active).sort((a,b) => a.order - b.order);
}
function updateCategoryDropdowns() {
  document.querySelectorAll('.entry-category').forEach(sel => { sel.innerHTML = categoryOptionsHTML(sel.value); });
}
function renderSettingsUI() {
  const container = document.getElementById('settingsUI');
  container.innerHTML = '';
  const section = document.createElement('section');
  section.className = 'settings-section';
  section.innerHTML = '<h3>Categories</h3>';
  const list = document.createElement('div');
  list.className = 'settings-cat-list';
  settings.categories.sort((a,b) => a.order - b.order).forEach((cat, idx) => {
    const row = document.createElement('div');
    row.className = 'settings-cat-row' + (cat.active ? '' : ' cat-inactive');
    row._catRef = cat; // riferimento vivo, serve per il riordino drag&drop
    const handle = document.createElement('span');
    handle.className='cat-drag-handle'; handle.textContent='⠿'; handle.title='Drag to reorder';
    const emojiIn = document.createElement('input');
    emojiIn.type='text'; emojiIn.value=cat.emoji; emojiIn.className='cat-emoji-input'; emojiIn.maxLength=8; emojiIn.setAttribute('aria-label','Category emoji');
    emojiIn.oninput = () => { cat.emoji=emojiIn.value; saveSettings(); updateCategoryDropdowns(); renderStatsModal('all'); };
    const labelIn = document.createElement('input');
    labelIn.type='text'; labelIn.value=cat.label; labelIn.className='cat-label-input'; labelIn.placeholder='Category name'; labelIn.setAttribute('aria-label','Category name');
    labelIn.oninput = () => { cat.label=labelIn.value; saveSettings(); updateCategoryDropdowns(); renderStatsModal('all'); };
    const toggle = document.createElement('input');
    toggle.type='checkbox'; toggle.checked=cat.active; toggle.className='cat-active-toggle'; toggle.setAttribute('aria-label','Show this category');
    toggle.onchange = () => { cat.active=toggle.checked; saveSettings(); updateCategoryDropdowns(); renderSettingsUI(); renderStatsModal('all'); };
    const delBtn = document.createElement('button');
    delBtn.className='cat-del-btn'; delBtn.textContent='✕'; delBtn.setAttribute('aria-label','Delete category');
    delBtn.onclick = () => { settings.categories.splice(idx,1); saveSettings(); updateCategoryDropdowns(); renderSettingsUI(); renderStatsModal('all'); };
    row.append(handle, emojiIn, labelIn, toggle, delBtn);
    list.appendChild(row);
  });
  enableCategoryDragReorder(list);
  const addBtn = document.createElement('button');
  addBtn.className='cat-add-btn'; addBtn.textContent='+ Add category';
  addBtn.onclick = () => {
    settings.categories.push({ label:'', emoji:'✦', order: settings.categories.length+1, active:true });
    saveSettings(); renderSettingsUI(); updateCategoryDropdowns(); renderStatsModal('all');
  };
  section.append(list, addBtn);
  container.appendChild(section);
}

/** Drag-to-reorder for the category list in Settings.
    Uses Pointer Events (not native HTML5 drag&drop) so it works
    identically with mouse and touch — important since students
    will mostly use this from a phone. */
function enableCategoryDragReorder(list) {
  list.querySelectorAll('.cat-drag-handle').forEach(handle => {
    handle.addEventListener('pointerdown', e => {
      e.preventDefault();
      const dragRow = handle.closest('.settings-cat-row');
      const pointerId = e.pointerId;
      dragRow.classList.add('dragging');

      const onMove = ev => {
        if (ev.pointerId !== pointerId) return;
        const rows = [...list.querySelectorAll('.settings-cat-row:not(.dragging)')];
        const afterRow = rows.find(row => {
          const box = row.getBoundingClientRect();
          return ev.clientY < box.top + box.height / 2;
        });
        if (afterRow) list.insertBefore(dragRow, afterRow);
        else list.appendChild(dragRow);
      };

      const onUp = ev => {
        if (ev.pointerId !== pointerId) return;
        dragRow.classList.remove('dragging');
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
        document.removeEventListener('pointercancel', onUp);
        const newCategories = [...list.querySelectorAll('.settings-cat-row')].map(r => r._catRef);
        newCategories.forEach((c, i) => { c.order = i + 1; });
        settings.categories = newCategories;
        saveSettings(); updateCategoryDropdowns(); renderStatsModal('all');
      };

      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
      document.addEventListener('pointercancel', onUp);
    });
  });
}


/* ╔══════════════════════════════╗
   ║  4. STORAGE (entries)        ║
   ╚══════════════════════════════╝ */

function loadAllData() {
  try {
    const r = localStorage.getItem(CONFIG.getUserStorageKey(CONFIG.STORAGE_KEY));
    return r ? JSON.parse(r) : {};
  } catch(e) { return {}; }
}
function saveAllData(data) {
  try {
    localStorage.setItem(CONFIG.getUserStorageKey(CONFIG.STORAGE_KEY), JSON.stringify(data));
    return true;
  } catch(e) { return false; }
}
const isNewer = (a, b) => (a?.savedAt || '') > (b?.savedAt || '');
const withTimeout = (promise, ms) => Promise.race([
  promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))
]);
const entryRef = key => doc(db,'users',auth.currentUser.uid,'entries',key);

/** Sends one day to the cloud without blocking the UI. Offline, Firestore
    keeps the promise pending; the local copy is re-sent at the next sync. */
function pushDay(dateKey, dayData) {
  if (!auth.currentUser) return;
  setDoc(entryRef(dateKey), dayData).catch(e => {
    console.error('Firestore write failed:', e.message);
    setAutosaveStatus('error', 'Saved on this device only. Cloud sync failed.');
  });
}

async function loadDay(dateKey) {
  const local = loadAllData()[dateKey] || null;
  if (auth.currentUser && navigator.onLine) {
    try {
      const snap = await withTimeout(getDoc(entryRef(dateKey)), 4000);
      if (snap.exists()) {
        const cloud = snap.data();
        if (isNewer(local, cloud)) { pushDay(dateKey, local); return local; }
        const all = loadAllData(); all[dateKey] = cloud; saveAllData(all); return cloud;
      }
    } catch(e) { console.warn('Firestore read failed:', e.message); }
  }
  return local;
}
function saveDay(dateKey, dayData) {
  const all=loadAllData(); all[dateKey]=dayData;
  const stored = saveAllData(all);
  pushDay(dateKey, dayData);
  return stored;
}
async function syncAllFromFirestore() {
  if (!auth.currentUser) return;
  try {
    const snapshot = await withTimeout(getDocs(collection(db,'users',auth.currentUser.uid,'entries')), 8000);
    const cloud = {};
    snapshot.forEach(d => { cloud[d.id]=d.data(); });
    const merged = loadAllData();
    const toPush = Object.keys(merged).filter(k => !cloud[k] || isNewer(merged[k], cloud[k]));
    Object.entries(cloud).forEach(([k, v]) => { if (!toPush.includes(k)) merged[k] = v; });
    saveAllData(merged);
    toPush.forEach(k => pushDay(k, merged[k]));
  } catch(e) { console.warn('Sync failed:', e.message); }
}


/* ╔══════════════════════════════╗
   ║  5. DATE UTILS               ║
   ╚══════════════════════════════╝ */

function dateToKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
function keyToDate(key) { const [y,m,d]=key.split('-').map(Number); return new Date(y,m-1,d); }
function formatDate(date) {
  const days   = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  return {
    dayName:    days[date.getDay()],
    dateStr:    `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`,
    monthYear:  `${months[date.getMonth()]} ${date.getFullYear()}`,
    monthKey:   `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`,
    monthShort: `${months[date.getMonth()].slice(0,3)} ${date.getFullYear()}`,
  };
}
function addDays(date, n) { const d=new Date(date); d.setDate(d.getDate()+n); return d; }
function todayKey() { return dateToKey(new Date()); }


/* ╔══════════════════════════════╗
   ║  6. STREAK & POINTS                              ║
   ╚══════════════════════════════╗

   NEW FORMULA
   ───────────────────────────────────────────────────
   • +1 ⭐ per filled entry text (any day, any number)
   • +10 ⭐ per completed day whose running streak > 10
     (e.g. day 11 gives +10, day 12 gives +10, etc.)

   This makes long streaks very rewarding while still
   rewarding every single word you write.
*/

function calcStats() {
  const all          = loadAllData();
  const completedDays = Object.keys(all).filter(k => all[k]?.completed).sort();

  /* ── Entry stars: 1 per filled text across ALL days ──
     Counted first, independently of streak — so even day 1
     with a single entry already gives 1 ⭐. */
  let entryStars = 0;
  Object.values(all).forEach(day => {
    entryStars += (day.gratitudes||[]).filter(g => g.text?.trim()).length;
  });

  /* No completed days yet — return entry stars already earned */
  if (!completedDays.length) return { current:0, best:0, earned:entryStars, entryStars, streakBonus:0, totalDays:0 };

  /* ── Running streak per day ── */
  const runningStreak = [1];
  for (let i=1; i<completedDays.length; i++) {
    const diff = Math.round((keyToDate(completedDays[i]) - keyToDate(completedDays[i-1])) / 86_400_000);
    runningStreak.push(diff===1 ? runningStreak[i-1]+1 : 1);
  }

  const best = Math.max(...runningStreak);
  const last = completedDays[completedDays.length-1];
  const isActive = last===todayKey() || last===dateToKey(addDays(new Date(),-1));
  const current  = isActive ? runningStreak[runningStreak.length-1] : 0;

  /* ── Streak bonus: +10 per day where running streak > 10 ── */
  const streakBonus = runningStreak
    .filter(s => s > CONFIG.STREAK_BONUS_THRESHOLD).length * CONFIG.STREAK_BONUS_PER_DAY;

  return { current, best, earned: entryStars + streakBonus, entryStars, streakBonus, totalDays: completedDays.length };
}

/** Points available to spend = earned − spent so far in shop */
function getAvailablePoints() {
  const { earned } = calcStats();
  return Math.max(0, earned - getShopState().spent);
}

/** Calculate how many ⭐ this save is worth (for autosave status bar) */
function calcDayPoints(gratitudes) {
  const filled = gratitudes.filter(g => g.text.trim()).length;
  const { current } = calcStats(); // current streak (before this save)
  // Check if today is already contributing to the streak
  const streakBonus = current > CONFIG.STREAK_BONUS_THRESHOLD ? CONFIG.STREAK_BONUS_PER_DAY : 0;
  return { filled, streakBonus };
}

function updateStatsUI() {
  const { current } = calcStats();
  document.getElementById('streak-current').textContent = current;
  // For points: count DOM entries live (no save needed)
  _updatePointsDisplay();
}

/**
 * Compute available points without waiting for autosave.
 *
 * Strategy:
 *   entryStars = (filled textareas visible NOW) + (saved entries on OTHER days)
 *
 * This means the number updates the instant you type the first character,
 * and drops the instant you clear a field — no localStorage roundtrip needed.
 */
function _updatePointsDisplay() {
  // 1. Count filled entries currently visible in the DOM (= today)
  const allTextareas = [...document.querySelectorAll('.entry-text')];
  const domFilled = allTextareas.filter(el => el.value.trim().length > 0).length;


  // 2. Count saved entries on every OTHER day from localStorage
  const shownKey = state.renderedKey || dateToKey(state.currentDate);

  const all = loadAllData();

  let savedOtherDays = 0;
  Object.entries(all).forEach(([key, day]) => {
    if (key === shownKey) return;
    const count = (day.gratitudes || []).filter(g => g.text?.trim()).length;
    savedOtherDays += count;
  });

  // 3. Streak bonus
  const completedDays = Object.keys(all).filter(k => all[k]?.completed).sort();
  let streakBonus = 0;
  if (completedDays.length > 1) {
    const runningStreak = [1];
    for (let i = 1; i < completedDays.length; i++) {
      const diff = Math.round(
        (keyToDate(completedDays[i]) - keyToDate(completedDays[i - 1])) / 86_400_000
      );
      runningStreak.push(diff === 1 ? runningStreak[i - 1] + 1 : 1);
    }
    streakBonus = runningStreak
      .filter(s => s > CONFIG.STREAK_BONUS_THRESHOLD).length * CONFIG.STREAK_BONUS_PER_DAY;
  }

  const spent     = getShopState().spent || 0;
  const earned    = domFilled + savedOtherDays + streakBonus;
  const available = Math.max(0, earned - spent);


  const el = document.getElementById('points-total');
  if (el) el.textContent = available;
  updateDayProgress(domFilled);
}

/** The three seeds under the date: one fills for each thing written. */
let _progressKey = null, _progressDone = false;
function updateDayProgress(filled) {
  const box = document.getElementById('day-progress');
  if (!box || !state.renderedKey) return;
  const n = Math.min(filled, CONFIG.MIN_ENTRIES);
  const done = n >= CONFIG.MIN_ENTRIES;
  box.querySelectorAll('.seed').forEach((seed, i) => seed.classList.toggle('on', i < n));
  box.classList.toggle('done', done);
  const label = done ? 'All three written' : `${n} of ${CONFIG.MIN_ENTRIES} written`;
  const text = box.querySelector('.day-progress-label');
  if (text.textContent !== label) text.textContent = label;
  // Celebrate only the moment the third one is written, not when reopening a full day.
  const celebrate = done && !_progressDone && _progressKey === state.renderedKey;
  box.classList.toggle('celebrate', celebrate || (done && box.classList.contains('celebrate')));
  _progressKey = state.renderedKey; _progressDone = done;
}


/* ╔══════════════════════════════╗
   ║  7. AUTO-SAVE                ║
   ╚══════════════════════════════╝ */

let _autoSaveTimer = null;

let _statusTimer = null;
function setAutosaveStatus(type, msg) {
  const bar = document.getElementById('autosave-bar');
  if (!bar) return;
  bar.textContent = msg;
  bar.className   = `autosave-bar ${type}`;
  clearTimeout(_statusTimer);
  if (type === 'saved') _statusTimer = setTimeout(() => { bar.textContent = ''; }, 3000);
}

async function performSave() {
  clearTimeout(_autoSaveTimer); _autoSaveTimer = null;
  const dateKey = state.renderedKey;
  if (!dateKey) return;               // form is being rebuilt
  const { gratitudes, happiness } = readFormData();
  const validCount = gratitudes.filter(g => g.text.length > 0).length;
  const completed  = validCount >= CONFIG.MIN_ENTRIES;
  const stored = saveDay(dateKey, { gratitudes, happiness, completed, savedAt: new Date().toISOString() });
  if (!stored) {
    setAutosaveStatus('error', 'This device is out of space. Remove a photo and try again.');
  } else {
    const { streakBonus } = calcDayPoints(gratitudes);
    let msg = completed ? '✓ Saved · streak active' : `✓ Saved · ${validCount}/${CONFIG.MIN_ENTRIES} for streak`;
    if (completed && streakBonus > 0) msg += ` · +${streakBonus} bonus points`;
    if (!navigator.onLine) msg = '✓ Saved on this device. It will sync when you are online.';
    setAutosaveStatus('saved', msg);
  }
  updateStatsUI();
  renderCalendar();
  await checkAndUnlockMissions();
}

function triggerAutoSave(immediate=false) {
  clearTimeout(_autoSaveTimer);
  if (immediate) performSave();
  else _autoSaveTimer = setTimeout(performSave, CONFIG.AUTOSAVE_DELAY_MS);
}
/** Writes a pending (debounced) edit right away. */
function flushAutoSave() { if (_autoSaveTimer) performSave(); }


/* ╔══════════════════════════════╗
   ║  8. RENDER UI                ║
   ╚══════════════════════════════╝ */

function readFormData() {
  const gratitudes = Array.from(document.querySelectorAll('.gratitude-entry')).map(el => ({
    text:     el.querySelector('.entry-text').value.trim(),
    category: el.querySelector('.entry-category').value,
    photoUrl: el.dataset.photoUrl || '',
  }));
  const sliderEl = document.getElementById('happiness-slider');
  const happiness = sliderEl.dataset.unset === 'true' ? null : parseInt(sliderEl.value, 10);
  return { gratitudes, happiness };
}

function createEntryElement(index, removable=false, data=null) {
  const div = document.createElement('div');
  div.className='gratitude-entry'; div.dataset.index=index;
  if (data?.photoUrl) div.dataset.photoUrl=data.photoUrl;
  const catOpts = categoryOptionsHTML(data?.category || '');
  const removeBtn = removable ? `<button class="btn-remove" type="button" title="Remove" aria-label="Remove this entry">✕</button>` : '';
  div.innerHTML = `
    <div class="entry-row">
      <span class="entry-number">${index+1}.</span>
      <textarea class="entry-text" placeholder="I'm grateful for…" rows="2" data-index="${index}" aria-label="Gratitude ${index+1}">${esc(data?.text)}</textarea>
      ${removeBtn}
    </div>
    <div class="entry-actions">
      <select class="entry-category" data-index="${index}" aria-label="Category">${catOpts}</select>
      <button class="btn-photo" type="button" aria-label="Add a photo" title="Add a photo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5A2.5 2.5 0 0 1 6.500 6H8l1.500-2h5L16 6h1.500A2.500 2.500 0 0 1 20 8.500v8a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 16.500z"/><circle cx="12" cy="12.500" r="3.500"/></svg></button>
      <input type="file" class="photo-file-input" accept="image/*" style="display:none;" />
    </div>`;
  if (data?.photoUrl) attachPhotoPreview(div, data.photoUrl);
  if (data?.text?.trim()) div.classList.add('filled');
  const textarea = div.querySelector('.entry-text');
  textarea.addEventListener('input', () => {
    div.classList.toggle('filled', textarea.value.trim().length > 0);
    autoGrow(textarea);
    _updatePointsDisplay();
    triggerAutoSave(false);
  });
  textarea.addEventListener('blur', () => triggerAutoSave(true));
  div.querySelector('.btn-remove')?.addEventListener('click', () => {
    div.remove(); renumberEntries();
    _updatePointsDisplay();        // drop star immediately when entry deleted
    triggerAutoSave(true);
  });
  div.querySelector('.entry-category').addEventListener('change', () => triggerAutoSave(true));
  div.querySelector('.btn-photo').addEventListener('click', () => div.querySelector('.photo-file-input').click());
  div.querySelector('.photo-file-input').addEventListener('change', e => {
    if (e.target.files[0]) handlePhotoSelected(div, e.target.files[0]);
    e.target.value = '';              // lets the same photo be picked again
  });
  return div;
}

/** Textareas grow with the text (CSS field-sizing does it where supported). */
function autoGrow(el) {
  if (CSS.supports('field-sizing', 'content')) return;
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 2 + 'px';
}

function renumberEntries() {
  document.querySelectorAll('.gratitude-entry').forEach((el,i) => {
    el.dataset.index=i;
    el.querySelector('.entry-number').textContent=(i+1)+'.';
    el.querySelectorAll('[data-index]').forEach(c => { c.dataset.index=i; });
  });
}

let _renderToken = 0;
async function renderDay(dateKey) {
  flushAutoSave();
  const token = ++_renderToken;
  const main = document.querySelector('.main-content');
  const { dayName, dateStr } = formatDate(keyToDate(dateKey));
  document.getElementById('display-day').textContent  = dateKey === todayKey() ? `Today, ${dayName}` : dayName;
  document.getElementById('display-date').textContent = dateStr;
  document.getElementById('btn-next').disabled = dateKey >= todayKey();
  main.classList.add('is-loading'); main.inert = true;
  const data = await loadDay(dateKey);
  if (token !== _renderToken) return;
  flushAutoSave();
  state.renderedKey = null;
  const list = document.getElementById('gratitude-list');
  list.innerHTML = '';
  const gratitudes = data?.gratitudes || [];
  const count = Math.max(gratitudes.length, CONFIG.MIN_ENTRIES);
  for (let i=0; i<count; i++) list.appendChild(createEntryElement(i, i>=CONFIG.MIN_ENTRIES, gratitudes[i]||null));
  const hasHappiness = data?.happiness != null;
  const val = hasHappiness ? data.happiness : 10;
  document.getElementById('happiness-slider').value = val;
  updateHappinessUI(val, !hasHappiness);
  state.renderedKey = dateKey;
  main.classList.remove('is-loading'); main.inert = false;
  list.querySelectorAll('.entry-text').forEach(autoGrow);
  updateStatsUI();

  // Archivist mission: detect viewing an entry written ≥ 30 days ago
  const _visitKey = CONFIG.getUserStorageKey('gratitude_visited_old');
  if (!localStorage.getItem(_visitKey)) {
    const _viewedDate = keyToDate(dateKey);
    const _today = new Date(); _today.setHours(0,0,0,0);
    const _diffDays = Math.round((_today - _viewedDate) / 86400000);
    if (_diffDays >= 30 && data && (data.gratitudes||[]).some(g => g.text?.trim())) {
      localStorage.setItem(_visitKey, '1');
      checkAndUnlockMissions();
    }
  }
}

function updateHappinessUI(value, unset = false) {
  const sliderEl = document.getElementById('happiness-slider');
  const valueEl  = document.getElementById('happiness-value');
  const emojiEl  = document.getElementById('happiness-emoji');

  valueEl.textContent = unset ? '–' : value;
  emojiEl.src = 'emojis/' + value + '.png';
  emojiEl.alt = CONFIG.HAPPINESS_EMOJIS[value-1];
  sliderEl.style.setProperty('--fill', unset ? '0%' : `${(value - 1) / 9 * 100}%`);
  sliderEl.setAttribute('aria-valuetext', unset ? 'Not set' : `${value} out of 10`);

  sliderEl.classList.toggle('is-unset', unset);
  sliderEl.dataset.unset = unset ? 'true' : 'false';
  valueEl.classList.toggle('is-unset', unset);
  emojiEl.classList.toggle('is-unset', unset);
}


/* ╔══════════════════════════════╗
   ║  9. PHOTO UPLOAD             ║
   ╚══════════════════════════════╝ */

function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onerror=reject;
    reader.onload = e => {
      const img = new Image(); img.onerror=reject;
      img.onload = () => {
        let {width:w, height:h} = img; const max=CONFIG.PHOTO_MAX_SIZE;
        if (w>h) { if(w>max){h=Math.round(h*max/w);w=max;} } else { if(h>max){w=Math.round(w*max/h);h=max;} }
        const canvas=document.createElement('canvas'); canvas.width=w; canvas.height=h;
        canvas.getContext('2d').drawImage(img,0,0,w,h);
        canvas.toBlob(resolve,'image/jpeg',CONFIG.PHOTO_QUALITY);
      };
      img.src=e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function attachPhotoPreview(entryEl, url) {
  entryEl.querySelector('.photo-preview-wrap')?.remove();
  const wrap=document.createElement('div'); wrap.className='photo-preview-wrap';
  const img=document.createElement('img'); img.src=url; img.className='photo-preview'; img.alt='Gratitude photo';
  const rmBtn=document.createElement('button'); rmBtn.className='btn-remove-photo'; rmBtn.textContent='✕';
  rmBtn.onclick=()=>{ wrap.remove(); delete entryEl.dataset.photoUrl; triggerAutoSave(true); };
  wrap.append(img,rmBtn);
  entryEl.querySelector('.entry-actions').insertAdjacentElement('afterend',wrap);
  entryEl.dataset.photoUrl=url;
}

async function handlePhotoSelected(entryEl, file) {
  const ind=document.createElement('p'); ind.className='photo-uploading'; ind.textContent='Processing…';
  entryEl.querySelector('.entry-actions').insertAdjacentElement('afterend',ind);
  try {
    const resized=await resizeImage(file);
    let usedFirebase=false;
    if (auth.currentUser) {
      ind.textContent='Uploading…';
      try {
        const path=`users/${auth.currentUser.uid}/entries/${dateToKey(state.currentDate)}/${entryEl.dataset.index}_${Date.now()}.jpg`;
        const ref=storageRef(storage,path);
        const timeout=new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),12000));
        await Promise.race([uploadBytes(ref,resized),timeout]);
        const url=await getDownloadURL(ref);
        ind.remove();
        if (!entryEl.isConnected) { setAutosaveStatus('error', 'Photo not added: you changed day while it was uploading.'); return; }
        attachPhotoPreview(entryEl,url); triggerAutoSave(true);
        usedFirebase=true;
      } catch(_) { /* Storage unavailable — fall through to base64 */ }
    }
    if (!usedFirebase) {
      const reader=new FileReader();
      reader.onload=e=>{ ind.remove(); attachPhotoPreview(entryEl,e.target.result); triggerAutoSave(true); };
      reader.onerror=()=>ind.remove();
      reader.readAsDataURL(resized);
    }
  } catch(err) {
    ind.textContent='⚠ Photo failed.'; setTimeout(()=>ind.remove(),4000);
  }
}


/* ╔══════════════════════════════╗
   ║  10. CALENDAR                ║
   ╚══════════════════════════════╝ */

const calState = { year:new Date().getFullYear(), month:new Date().getMonth() };

function renderCalendar() {
  const allData=loadAllData();
  const grid=document.getElementById('cal-grid');
  const label=document.getElementById('cal-month-label');
  grid.innerHTML='';
  label.textContent=formatDate(new Date(calState.year,calState.month,1)).monthYear;
  ['M','T','W','T','F','S','S'].forEach(h => {
    const el=document.createElement('div'); el.className='cal-day-header'; el.textContent=h; grid.appendChild(el);
  });
  let offset=new Date(calState.year,calState.month,1).getDay()-1;
  if (offset<0) offset=6;
  for (let i=0;i<offset;i++) { const el=document.createElement('div'); el.className='cal-day empty'; grid.appendChild(el); }
  const days=new Date(calState.year,calState.month+1,0).getDate();
  for (let d=1;d<=days;d++) {
    const date=new Date(calState.year,calState.month,d); const key=dateToKey(date);
    const el=document.createElement('button'); el.type='button'; el.className='cal-day'; el.textContent=d;
    el.setAttribute('aria-label', formatDate(date).dateStr + (allData[key]?.completed ? ', completed' : ''));
    if (key===dateToKey(state.currentDate)) el.setAttribute('aria-current','date');
    if (key===todayKey()) el.classList.add('today');
    if (key===dateToKey(state.currentDate)) el.classList.add('selected');
    if (allData[key]?.completed) el.classList.add('completed');
    el.disabled = key>todayKey();
    el.addEventListener('click', async () => {
      if (key>todayKey()) return;
      state.currentDate=date; await renderDay(key); renderCalendar(); toggleCalendar(false);
    });
    grid.appendChild(el);
  }
}

function toggleCalendar(forceOpen) {
  const panel=document.getElementById('calendar-panel');
  const toggle=document.getElementById('calendar-toggle');
  const isOpen=forceOpen!==undefined ? !forceOpen : !panel.hidden;
  panel.hidden=isOpen;
  toggle.querySelector('span').textContent=isOpen?'Open calendar':'Close calendar';
  toggle.setAttribute('aria-expanded',String(!isOpen));
  if (!isOpen) renderCalendar();
}


/* ╔══════════════════════════════╗
   ║  11. STATISTICS MODAL        ║
   ╚══════════════════════════════╝ */

function openStatsModal() { renderStatsModal('all'); document.getElementById('statsModal').style.display='flex'; }

function renderStatsModal(catRange='all') {
  const all=loadAllData(); const { current, best, earned, entryStars, totalDays }=calcStats();
  const available=getAvailablePoints();
  const shopState=getShopState();

  const summaryRow=document.getElementById('stats-summary-row');
  summaryRow.innerHTML='';

  // ── 5 numeric cards ──
  [
    { img:'symbols/star.png', value:available,   label:'Points Available' },
    { img:'symbols/fire.png', value:current,     label:'Current Streak'  },
    { img:'symbols/trophy.png', value:best,        label:'Best Streak'     },
    { img:'symbols/graph.png', value:totalDays,   label:'Total Days' },
    { img:'symbols/write.png', value:entryStars,  label:'Total Entries'   },
  ].forEach(({ img, value, label }) => {
    const iconHTML = `<img src="${img}" alt="" class="stats-card-icon-img" onerror="this.remove()">`;
    summaryRow.innerHTML+=`<div class="stats-card">${iconHTML}<div class="stats-card-value">${value}</div><div class="stats-card-label">${label}</div></div>`;
  });

  // ── Last mission accomplished — wide card below the 5 ──
  const unlocked = shopState.unlockedMissions || [];
  const lastId   = unlocked[unlocked.length - 1];
  const lastMission = lastId ? MISSIONS.find(m => m.id === lastId) : null;
  if (lastMission) {
    summaryRow.innerHTML += `
      <div class="stats-card stats-card--mission">
        <span class="stats-card-mission-emoji">${avatarImgHTML(lastMission.id, lastMission.emoji, 40)}</span>
        <div class="stats-card-mission-body">
          <div class="stats-card-mission-label">Last mission accomplished</div>
          <div class="stats-card-mission-name">${lastMission.name}</div>
          <div class="stats-card-mission-desc">${lastMission.desc}</div>
        </div>
        <div class="stats-card-mission-badge">🎯 ${unlocked.length} / ${MISSIONS.length}</div>
      </div>`;
  } else {
    summaryRow.innerHTML += `
      <div class="stats-card stats-card--mission stats-card--mission-empty">
        <span class="stats-card-mission-emoji">🎯</span>
        <div class="stats-card-mission-body">
          <div class="stats-card-mission-label">Last mission accomplished</div>
          <div class="stats-card-mission-name" style="color:var(--color-text-muted);font-size:0.9rem">None yet — complete your first mission!</div>
        </div>
        <div class="stats-card-mission-badge">0 / ${MISSIONS.length}</div>
      </div>`;
  }
  const last6=getLast6Months();
  const allMonths=getAllMonthsSinceStart();
  const last3Months=allMonths.slice(-3);
  const olderMonths=allMonths.slice(0,-3).filter(m=>m.completed>0);
  const hasDropdown=olderMonths.length>0;
  const monthChart=document.getElementById('stats-monthly-chart'); monthChart.innerHTML='';
  const maxC=Math.max(1,...allMonths.map(m=>m.completed));
  if (allMonths.every(m=>m.completed===0)) { monthChart.innerHTML='<p class="stats-empty">No completed days yet 🌱</p>'; }
  else {
    const makeMonthRow=({label,completed,total})=>{ const pct=Math.round((completed/maxC)*100); return `<div class="chart-row"><div class="chart-label">${label}</div><div class="chart-bar-wrap"><div class="chart-bar" style="width:${pct}%"></div></div><div class="chart-count">${completed}<span style="color:var(--color-border);font-size:.7rem">/${total}</span></div></div>`; };
    let chartHTML='';
    if (hasDropdown) {
      chartHTML+=`<button class="monthly-toggle-btn" id="monthly-toggle-btn" aria-expanded="false"><svg class="monthly-toggle-icon" width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="monthly-toggle-label">Show previous months</span></button>`;
      chartHTML+=`<div class="monthly-older-rows" id="monthly-older-rows" style="display:none;">${olderMonths.map(makeMonthRow).join('')}</div>`;
    }
    chartHTML+=last3Months.map(makeMonthRow).join('');
    monthChart.innerHTML=chartHTML;
    if (hasDropdown) {
      const btn=document.getElementById('monthly-toggle-btn');
      const olderEl=document.getElementById('monthly-older-rows');
      btn.addEventListener('click',()=>{
        const expanded=btn.getAttribute('aria-expanded')==='true';
        btn.setAttribute('aria-expanded',String(!expanded));
        olderEl.style.display=expanded?'none':'block';
        btn.querySelector('.monthly-toggle-icon').style.transform=expanded?'':'rotate(180deg)';
        btn.querySelector('.monthly-toggle-label').textContent=expanded?'Show previous months':'Hide previous months';
      });
    }
  }
  renderCategoryChart(all,catRange);
  const happyChart=document.getElementById('stats-happiness-chart'); happyChart.innerHTML='';
  getHappinessByMonth(all,last6.map(m=>m.key)).forEach(({ label,avg }) => {
    if (!avg) return;
    const pct=Math.round((avg/10)*100);
    happyChart.innerHTML+=`<div class="chart-row"><div class="chart-label">${label}</div><div class="chart-bar-wrap"><div class="chart-bar happiness-bar" style="width:${pct}%"></div></div><div class="chart-count">${avg.toFixed(1)}</div></div>`;
  });
  document.querySelectorAll('.stats-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.range===catRange);
    btn.onclick=()=>{ document.querySelectorAll('.stats-tab').forEach(b=>b.classList.remove('active')); btn.classList.add('active'); renderCategoryChart(loadAllData(),btn.dataset.range); };
    btn.type='button';
  });
}

function renderCategoryChart(all,range) {
  const chart=document.getElementById('stats-cat-chart'); chart.innerHTML='';
  const now=new Date();
  const cutoffKey=range==='all'?'0000-00-00':dateToKey(new Date(now.getFullYear(),now.getMonth()-parseInt(range)+1,1));
  const counts={};
  Object.entries(all).forEach(([key,dayData]) => {
    if (key<cutoffKey) return;
    (dayData.gratitudes||[]).forEach(g => { if(g.category) counts[g.category]=(counts[g.category]||0)+1; });
  });
  const sorted=Object.entries(counts).sort((a,b)=>b[1]-a[1]);
  if (!sorted.length) { chart.innerHTML='<p class="stats-empty">No category data for this period.</p>'; return; }
  const maxCount=sorted[0][1];
  const emojiFor=l => { const c=settings.categories.find(c=>c.label===l); return c?c.emoji:'✦'; };
  sorted.forEach(([label,count]) => {
    const pct=Math.round((count/maxCount)*100);
    chart.innerHTML+=`<div class="chart-row"><button type="button" class="chart-label chart-label--clickable" data-cat-label="${esc(label)}" title="Go to the last entry in this category">${esc(emojiFor(label))} ${esc(label)}</button><div class="chart-bar-wrap"><div class="chart-bar" style="width:${pct}%"></div></div><div class="chart-count">${count}</div></div>`;
  });
  chart.querySelectorAll('.chart-label--clickable').forEach(el => {
    el.addEventListener('click', () => goToLastEntryForCategory(el.dataset.catLabel));
  });
}

/** Trova il giorno + indice dell'entrata più recente che usa questa categoria */
function findLastEntryForCategory(all, label) {
  const keys = Object.keys(all).sort();
  for (let i = keys.length - 1; i >= 0; i--) {
    const key = keys[i];
    const gratitudes = all[key]?.gratitudes || [];
    for (let j = gratitudes.length - 1; j >= 0; j--) {
      if (gratitudes[j].category === label) return { dateKey: key, index: j };
    }
  }
  return null;
}

/** Dal modal Stats, salta al giorno/entrata dove questa categoria è stata usata l'ultima volta */
async function goToLastEntryForCategory(label) {
  const found = findLastEntryForCategory(loadAllData(), label);
  if (!found) return;
  document.getElementById('statsModal').style.display = 'none';
  state.currentDate = keyToDate(found.dateKey);
  await renderDay(found.dateKey);
  renderCalendar();
  const entryEl = document.querySelector(`.gratitude-entry[data-index="${found.index}"]`);
  if (!entryEl) return;
  entryEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const textarea = entryEl.querySelector('.entry-text');
  textarea.classList.add('jump-highlight');
  setTimeout(() => textarea.classList.remove('jump-highlight'), 2000);
}

function getLast6Months() {
  const all=loadAllData(); const result=[]; const now=new Date();
  for (let i=5;i>=0;i--) {
    const d=new Date(now.getFullYear(),now.getMonth()-i,1);
    const key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
    const daysInMonth=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
    const isCurrent=(key===dateToKey(now).slice(0,7));
    const total=isCurrent?now.getDate():daysInMonth;
    let completed=0;
    Object.entries(all).forEach(([k,v]) => { if(k.startsWith(key)&&v.completed) completed++; });
    result.push({ key, label:formatDate(d).monthShort, completed, total });
  }
  return result;
}

function getAllMonthsSinceStart() {
  const all=loadAllData(); const keys=Object.keys(all).sort();
  if (!keys.length) return [];
  const firstKey=keys[0].slice(0,7);
  const now=new Date();
  const nowKey=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const result=[]; let d=new Date(firstKey+'-01');
  while (true) {
    const key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
    if (key>nowKey) break;
    const daysInMonth=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
    const isCurrent=(key===nowKey);
    const total=isCurrent?now.getDate():daysInMonth;
    let completed=0;
    Object.entries(all).forEach(([k,v]) => { if(k.startsWith(key)&&v.completed) completed++; });
    result.push({ key, label:formatDate(d).monthShort, completed, total });
    d=new Date(d.getFullYear(),d.getMonth()+1,1);
  }
  return result;
}

function getHappinessByMonth(all,monthKeys) {
  return monthKeys.map(key => {
    const entries=Object.entries(all).filter(([k])=>k.startsWith(key));
    const values=entries.map(([,d])=>d.happiness).filter(v=>v!=null&&v>0);
    return { label:formatDate(keyToDate(key+'-01')).monthShort, avg:values.length?values.reduce((a,b)=>a+b,0)/values.length:0 };
  });
}


/* ╔══════════════════════════════╗
   ║  12. SHOP SYSTEM                                 ║
   ╚══════════════════════════════╝ */

const SHOP_CATALOG = {

  themes: [
    {
      id: 'theme_journal', name: 'Warm Cream', desc: 'The cozy default', cost: 0,
      swatches: ['#faf6f0','#c2714f','#8fad88'],
      vars: {}
    },
    {
      id: 'theme_forest', name: 'Forest', desc: 'Earthy greens & warm wood', cost: 30,
      swatches: ['#f5f4f0','#8fad88','#c2714f'],
      vars: {
        '--color-bg':'#f5f4f0','--color-surface':'#faf9f6',
        '--color-border':'#e8d9c5','--color-accent':'#8fad88',
        '--color-accent-dark':'#6b8456','--color-accent-alt':'#c2714f',
        '--color-text':'#3a2e28','--color-text-muted':'#9a8872',
        '--color-highlight':'#eae4d8',
        '--focus-ring':'rgba(143,173,136,0.20)','--shadow-accent':'rgba(143,173,136,0.30)',
      }
    },
    {
      id: 'theme_ocean', name: 'Ocean', desc: 'Deep twilight blue & aqua', cost: 30,
      swatches: ['#f0f4fa','#3548c0','#85d5c8'],
      vars: {
        '--color-bg':'#f0f4fa','--color-surface':'#f7f9fd',
        '--color-border':'#c8d8f5','--color-accent':'#3548c0',
        '--color-accent-dark':'#263a8f','--color-accent-alt':'#85d5c8',
        '--color-text':'#1a2240','--color-text-muted':'#5a7ab8',
        '--color-highlight':'#dae6f5',
        '--focus-ring':'rgba(53,72,192,0.20)','--shadow-accent':'rgba(53,72,192,0.30)',
      }
    },
    {
      id: 'theme_lavender', name: 'Lavender', desc: 'Soft mauve & peach dreams', cost: 30,
      swatches: ['#faf7fc','#d7b8f1','#685bc7'],
      vars: {
        '--color-bg':'#faf7fc','--color-surface':'#fdfbfe',
        '--color-border':'#e8ddf7','--color-accent':'#d7b8f1',
        '--color-accent-dark':'#b491d9','--color-accent-alt':'#685bc7',
        '--color-text':'#2d1f3a','--color-text-muted':'#9d85b8',
        '--color-highlight':'#f0e8f8',
        '--focus-ring':'rgba(215,184,241,0.20)','--shadow-accent':'rgba(215,184,241,0.30)',
      }
    },
    {
      id: 'theme_rose', name: 'Blushing pilgrims', desc: 'Blush pink', cost: 40,
      swatches: ['#fdf5f2','#ff98a9','#E84D66'],
      vars: {
        '--color-bg':'#fdf5f2','--color-surface':'#fffaf8',
        '--color-border':'#f0d5d0','--color-accent':'#ff98a9',
        '--color-accent-dark':'#e0607a','--color-accent-alt':'#E84D66',
        '--color-text':'#3a1f25','--color-text-muted':'#a07880',
        '--color-highlight':'#ffe8f0',
        '--focus-ring':'rgba(255,152,169,0.20)','--shadow-accent':'rgba(255,152,169,0.30)',
      }
    },
    {
      id: 'theme_sunset', name: 'Sunset', desc: 'Golden hour vibes', cost: 40,
      swatches: ['#fdf5e8','#c47c2b','#e8b46a'],
      vars: {
        '--color-bg':'#fdf5e8','--color-surface':'#fffbf2',
        '--color-border':'#f0d8a8','--color-accent':'#c47c2b',
        '--color-accent-dark':'#9e5f18','--color-accent-alt':'#e8b46a',
        '--color-text':'#3a2808','--color-text-muted':'#a08040',
        '--color-highlight':'#faefd0',
        '--focus-ring':'rgba(196,124,43,0.20)','--shadow-accent':'rgba(196,124,43,0.30)',
      }
    },
    {
      id: 'theme_dark', name: 'Night Mode', desc: 'Dark & elegant', cost: 50,
      swatches: ['#1a1612','#c2714f','#8fad88'],
      vars: {
        '--color-bg':'#1a1612','--color-surface':'#231e19',
        '--color-border':'#3d3028','--color-accent':'#c2714f',
        '--color-accent-dark':'#a05038','--color-accent-alt':'#8fad88',
        '--color-text':'#f0e8dc','--color-text-muted':'#8a7060',
        '--color-highlight':'#2e241e',
        '--focus-ring':'rgba(194,113,79,0.25)','--shadow-accent':'rgba(194,113,79,0.35)',
        '--shadow-base':'rgba(0,0,0,0.25)','--shadow-base-md':'rgba(0,0,0,0.35)','--shadow-base-lg':'rgba(0,0,0,0.45)',
      }
    },

    /* ── PREMIUM TIER (100 ⭐) ── */
    {
      id: 'theme_cottoncandy', name: 'Cotton Candy', desc: 'Soft pink & dreamy mauve', cost: 100,
      swatches: ['#fff0f5','#FF98A9','#D7B8F1'],
      vars: {
        '--color-bg':'#fff0f5','--color-surface':'#fff8fb',
        '--color-border':'#f8d0e0','--color-accent':'#FF98A9',
        '--color-accent-dark':'#e0607a','--color-accent-alt':'#D7B8F1',
        '--color-text':'#3a1525','--color-text-muted':'#c06890',
        '--color-highlight':'#ffe8f2',
        '--focus-ring':'rgba(255,152,169,0.22)','--shadow-accent':'rgba(255,152,169,0.35)',
      }
    },
    {
      id: 'theme_pearlagua', name: 'Pearl Aqua', desc: 'Tropical teal & sunshine yellow', cost: 100,
      swatches: ['#f0fbfa','#85D5C8','#FFEE46'],
      vars: {
        '--color-bg':'#f0fbfa','--color-surface':'#f8fefe',
        '--color-border':'#b8e8e4','--color-accent':'#85D5C8',
        '--color-accent-dark':'#52b0a8','--color-accent-alt':'#FFEE46',
        '--color-text':'#0e2e2a','--color-text-muted':'#5a9e98',
        '--color-highlight':'#d0f0ec',
        '--focus-ring':'rgba(133,213,200,0.22)','--shadow-accent':'rgba(133,213,200,0.35)',
      }
    },
    {
      id: 'theme_tropicalfire', name: 'Tropical Fire', desc: 'Electric lime meets vibrant coral', cost: 100,
      swatches: ['#f5fde8','#FE572A','#DAFF02'],
      vars: {
        '--color-bg':'#f5fde8','--color-surface':'#fffef2',
        '--color-border':'#f0f0a8','--color-accent':'#FE572A',
        '--color-accent-dark':'#d04010','--color-accent-alt':'#DAFF02',
        '--color-text':'#2a1608','--color-text-muted':'#a07030',
        '--color-highlight':'#f5efe8',
        '--focus-ring':'rgba(254,87,42,0.22)','--shadow-accent':'rgba(254,87,42,0.35)',
      }
    },
    {
      id: 'theme_blissful', name: 'Blissful Breeze', desc: 'Soft mauve with peachy warmth', cost: 100,
      swatches: ['#fcf5f8','#D7B8F1','#E8D9C5'],
      vars: {
        '--color-bg':'#fcf5f8','--color-surface':'#fef9fb',
        '--color-border':'#f0ddf5','--color-accent':'#D7B8F1',
        '--color-accent-dark':'#b491d9','--color-accent-alt':'#E8D9C5',
        '--color-text':'#2d1f3a','--color-text-muted':'#a88fa8',
        '--color-highlight':'#f5e8f2',
        '--focus-ring':'rgba(215,184,241,0.22)','--shadow-accent':'rgba(215,184,241,0.35)',
      }
    },

    /* ── PREMIUM TIER (120 ⭐) ── */
    {
      id: 'theme_tigerflame', name: 'Tiger Flame', desc: 'Fire orange meets electric lime', cost: 120,
      swatches: ['#fff5f0','#FE572A','#DAFF02'],
      vars: {
        '--color-bg':'#fff5f0','--color-surface':'#fffaf8',
        '--color-border':'#ffd8c8','--color-accent':'#FE572A',
        '--color-accent-dark':'#d04010','--color-accent-alt':'#DAFF02',
        '--color-text':'#2a0f08','--color-text-muted':'#a04030',
        '--color-highlight':'#ffe8e0',
        '--focus-ring':'rgba(254,87,42,0.22)','--shadow-accent':'rgba(254,87,42,0.38)',
      }
    },
    {
      id: 'theme_parchment', name: 'Slate & Parchment', desc: 'Warm parchment with deep slate', cost: 120,
      swatches: ['#F2EFEB','#685BC7','#85D5C8'],
      vars: {
        '--color-bg':'#F2EFEB','--color-surface':'#F9F7F4',
        '--color-border':'#d8d0c8','--color-accent':'#685BC7',
        '--color-accent-dark':'#4a3fa0','--color-accent-alt':'#85D5C8',
        '--color-text':'#201E1F','--color-text-muted':'#887a98',
        '--color-highlight':'#e8e4f8',
        '--focus-ring':'rgba(104,91,199,0.20)','--shadow-accent':'rgba(104,91,199,0.30)',
      }
    },

    /* ── PREMIUM TIER (140 ⭐) ── */
    {
      id: 'theme_rosewood', name: 'Rosewood & Gold', desc: 'Deep rose with warm gold shimmer', cost: 140,
      swatches: ['#fff2f4','#C03D55','#FFF088'],
      vars: {
        '--color-bg':'#fff2f4','--color-surface':'#fff8f9',
        '--color-border':'#f0c0cc','--color-accent':'#C03D55',
        '--color-accent-dark':'#962840','--color-accent-alt':'#FFF088',
        '--color-text':'#2a0810','--color-text-muted':'#904060',
        '--color-highlight':'#ffe0e8',
        '--focus-ring':'rgba(192,61,85,0.20)','--shadow-accent':'rgba(192,61,85,0.32)',
      }
    },
    {
      id: 'theme_bananacream', name: 'Banana & Slate', desc: 'Electric yellow with deep purple contrast', cost: 140,
      swatches: ['#fefce8','#685BC7','#DAFF02'],
      vars: {
        '--color-bg':'#fefce8','--color-surface':'#ffffef',
        '--color-border':'#e8e090','--color-accent':'#685BC7',
        '--color-accent-dark':'#4a3fa0','--color-accent-alt':'#DAFF02',
        '--color-text':'#1a1640','--color-text-muted':'#706890',
        '--color-highlight':'#f4f0a0',
        '--focus-ring':'rgba(104,91,199,0.20)','--shadow-accent':'rgba(104,91,199,0.30)',
      }
    },

    /* ── ULTRA TIER (160 ⭐) — gradient accent ── */
    {
      id: 'theme_indigobloom', name: 'Indigo Bloom', desc: 'Purple luxury with electric gradient', cost: 160,
      swatches: ['#f5f0ff','#7A1FA2','#D5A7E7'],
      gradient: 'linear-gradient(135deg, #7A1FA2 0%, #3548C0 100%)',
      vars: {
        '--color-bg':'#f5f0ff','--color-surface':'#fcf8ff',
        '--color-border':'#d8b8f0','--color-accent':'#7A1FA2',
        '--color-accent-dark':'#5a1480','--color-accent-alt':'#D5A7E7',
        '--color-text':'#1e0830','--color-text-muted':'#8060a8',
        '--color-highlight':'#eed8f8',
        '--focus-ring':'rgba(122,31,162,0.22)','--shadow-accent':'rgba(122,31,162,0.35)',
        '--accent-gradient':'linear-gradient(135deg, #7A1FA2 0%, #3548C0 100%)',
      }
    },
    {
      id: 'theme_vibrantcoral', name: 'Vibrant Coral', desc: 'Dark stage with coral fire gradient', cost: 160,
      swatches: ['#201E1F','#FE6F61','#FF98A9'],
      gradient: 'linear-gradient(135deg, #FE572A 0%, #FE6F61 60%, #FF98A9 100%)',
      vars: {
        '--color-bg':'#201E1F','--color-surface':'#2c2829',
        '--color-border':'#403840','--color-accent':'#FE6F61',
        '--color-accent-dark':'#d04832','--color-accent-alt':'#FF98A9',
        '--color-text':'#f5ece0','--color-text-muted':'#a08078',
        '--color-highlight':'#382830',
        '--focus-ring':'rgba(254,111,97,0.25)','--shadow-accent':'rgba(254,111,97,0.40)',
        '--shadow-base':'rgba(0,0,0,0.25)','--shadow-base-md':'rgba(0,0,0,0.35)','--shadow-base-lg':'rgba(0,0,0,0.50)',
        '--accent-gradient':'linear-gradient(135deg, #FE572A 0%, #FE6F61 60%, #FF98A9 100%)',
      }
    },

    /* ── ULTRA TIER (200 ⭐) — maximum gradient ── */
    {
      id: 'theme_shadownoir', name: 'Shadow Noir', desc: 'Carbon black with neon coral & lime explosion', cost: 200,
      swatches: ['#1A1A1A','#FE6F61','#DAFF02'],
      gradient: 'linear-gradient(135deg, #FE572A 0%, #FE6F61 45%, #DAFF02 100%)',
      vars: {
        '--color-bg':'#1A1A1A','--color-surface':'#201E1F',
        '--color-border':'#343030','--color-accent':'#FE6F61',
        '--color-accent-dark':'#d04030','--color-accent-alt':'#DAFF02',
        '--color-text':'#f0ece0','--color-text-muted':'#807870',
        '--color-highlight':'#2a2424',
        '--focus-ring':'rgba(254,111,97,0.28)','--shadow-accent':'rgba(254,111,97,0.45)',
        '--shadow-base':'rgba(0,0,0,0.30)','--shadow-base-md':'rgba(0,0,0,0.45)','--shadow-base-lg':'rgba(0,0,0,0.60)',
        '--accent-gradient':'linear-gradient(135deg, #FE572A 0%, #FE6F61 45%, #DAFF02 100%)',
      }
    },
    {
      id: 'theme_neonspace', name: 'Neon Space', desc: 'Deep space indigo with neon-pink to ocean-twilight warp', cost: 200,
      swatches: ['#252851','#FF017E','#A1BEF8'],
      gradient: 'linear-gradient(135deg, #FF017E 0%, #3548C0 55%, #A1BEF8 100%)',
      vars: {
        '--color-bg':'#0e1030','--color-surface':'#252851',
        '--color-border':'#3548C0','--color-accent':'#FF017E',
        '--color-accent-dark':'#c00060','--color-accent-alt':'#A1BEF8',
        '--color-text':'#f0f4ff','--color-text-muted':'#8090c8',
        '--color-highlight':'#1a2060',
        '--focus-ring':'rgba(255,1,126,0.28)','--shadow-accent':'rgba(255,1,126,0.45)',
        '--shadow-base':'rgba(0,0,0,0.30)','--shadow-base-md':'rgba(0,0,0,0.45)','--shadow-base-lg':'rgba(0,0,0,0.65)',
        '--accent-gradient':'linear-gradient(135deg, #FF017E 0%, #3548C0 55%, #A1BEF8 100%)',
      }
    },
  ],

  fonts: [
    {
      id: 'font_journal', name: 'Journal', desc: 'Handwritten & warm', cost: 0,
      preview: 'Aa', previewStyle: "font-family:'Caveat',cursive",
      vars: { '--font-display':"'Caveat', cursive", '--font-body':"'Lora', Georgia, serif" }
    },
    {
      id: 'font_elegant', name: 'Elegant', desc: 'Timeless & refined', cost: 25,
      preview: 'Aa', previewStyle: "font-family:'Playfair Display',serif",
      vars: { '--font-display':"'Playfair Display', serif", '--font-body':"'Cormorant Garamond', Georgia, serif" }
    },
    {
      id: 'font_modern', name: 'Modern', desc: 'Clean & minimal', cost: 25,
      preview: 'Aa', previewStyle: "font-family:'Syne',sans-serif",
      vars: { '--font-display':"'Syne', sans-serif", '--font-body':"'DM Sans', system-ui, sans-serif" }
    },
    {
      id: 'font_dreamy', name: 'Dreamy', desc: 'Playful & soft', cost: 25,
      preview: 'Aa', previewStyle: "font-family:'Pacifico',cursive",
      vars: { '--font-display':"'Pacifico', cursive", '--font-body':"'Nunito', system-ui, sans-serif" }
    },
  ],

  /* Shop avatars (bought with ⭐) */
  avatars: [
    { id:'default',  emoji:'😊', name:'Me',     desc:'The default you',  cost:0  },
    { id:'avatar1',  emoji:'🫧', name:'Blooby', desc:'Bubbly & bouncy',  cost:10 },
    { id:'avatar2',  emoji:'🐔', name:'Pluck',  desc:'Bold & feisty',    cost:10 },
    { id:'avatar3',  emoji:'🤌', name:'Gino',   desc:'Smooth & stylish', cost:20 },
    { id:'avatar4',  emoji:'🐸', name:'Fluck',   desc:'The elegant frog', cost:20 },
    { id:'avatar5',  emoji:'🐰', name:'PPil',   desc:'Gentle & jumpy', cost:20 },
    { id:'avatar6',  emoji:'🦊', name:'Groz',   desc:'Fluctuant curiosity', cost:50 },
    
    /* ── PENDING AVATARS (uncomment when illustrations ready) ── */
    // { id:'avatar6',  emoji:'⚡', name:'Dlullo',    desc:'Calmly turbulent', cost:30 },
    // { id:'avatar7',  emoji:'🌶️', name:'Blolly',    desc:'Cleverly absurd', cost:30 },
    // { id:'avatar8',  emoji:'🌌', name:'Cloz',      desc:'Cold as fire', cost:40 },
    // { id:'avatar9',  emoji:'🎲', name:'Flurp',     desc:'Loudly silent', cost:40 },
    // { id:'avatar10', emoji:'☮️', name:'Glibbon',   desc:'Sweetly annoying', cost:40 },
    // { id:'avatar11', emoji:'🎮', name:'Hollox',    desc:'Deafeningly quiet', cost:50 },
    // { id:'avatar12', emoji:'✨', name:'Jillop',    desc:'Tragically funny', cost:50 },
    // { id:'avatar13', emoji:'⚡', name:'Klozzy',    desc:'Shyly wild', cost:50 },
    // { id:'avatar14', emoji:'🔮', name:'Mullon',    desc:'Politely mean', cost:60 },
    // { id:'avatar15', emoji:'🌈', name:'Nollix',    desc:'Wisely naive', cost:60 },
    // { id:'avatar16', emoji:'🔥', name:'Plubby',    desc:'Darkly brilliant', cost:70 },
    // { id:'avatar17', emoji:'🌠', name:'Quixol',    desc:'Vainly modest', cost:70 },
    // { id:'avatar18', emoji:'👑', name:'Rlomad',    desc:'Clearly confused', cost:80 },
    // { id:'avatar19', emoji:'🎩', name:'Sflazzz',   desc:'Seriously ridiculous', cost:80 },
    // { id:'avatar20', emoji:'⚛️', name:'Trill',     desc:'Sweetly bitter', cost:90 },
    // { id:'avatar21', emoji:'🌙', name:'Ullorp',    desc:'Lively sedated', cost:90 },
    // { id:'avatar22', emoji:'💨', name:'Vlamp',     desc:'Ecstatically restless', cost:100 },
    // { id:'avatar23', emoji:'👻', name:'Whizzop',   desc:'Composed chaos', cost:100 },
    // { id:'avatar24', emoji:'🗿', name:'Xylone',    desc:'Scholarly confused', cost:120 },
    // { id:'avatar25', emoji:'💎', name:'Zlazzleton',desc:'Magnificently mediocre', cost:120 },
  ],
};

/* ── SHOP STATE ── */

function getDefaultShopState() {
  return {
    owned:             ['theme_journal','font_journal','default'],
    active:            { theme:'theme_journal', font:'font_journal', avatar:'default' },
    spent:             0,
    unlockedMissions:  [],
  };
}

function getShopState() {
  try {
    const raw = localStorage.getItem(CONFIG.getUserStorageKey(CONFIG.SHOP_STORAGE_KEY));
    if (!raw) return getDefaultShopState();
    const saved  = JSON.parse(raw);
    const merged = { ...getDefaultShopState(), ...saved };
    ['theme_journal','font_journal','default'].forEach(id => {
      if (!merged.owned.includes(id)) merged.owned.push(id);
    });
    if (!merged.unlockedMissions) merged.unlockedMissions = [];
    return merged;
  } catch(e) { return getDefaultShopState(); }
}

function saveShopState(shopState) {
  localStorage.setItem(CONFIG.getUserStorageKey(CONFIG.SHOP_STORAGE_KEY), JSON.stringify(shopState));
  if (auth.currentUser) {
    setDoc(doc(db,'users',auth.currentUser.uid,'shop','state'), shopState)
      .catch(e => console.warn('Shop sync failed:', e.message));
  }
}

async function syncShopFromFirestore() {
  if (!auth.currentUser) return;
  try {
    const snap = await withTimeout(getDoc(doc(db,'users',auth.currentUser.uid,'shop','state')), 8000);
    if (snap.exists()) {
      const cloud  = snap.data();
      const merged = { ...getDefaultShopState(), ...cloud };
      ['theme_journal','font_journal','default'].forEach(id => {
        if (!merged.owned.includes(id)) merged.owned.push(id);
      });
      if (!merged.unlockedMissions) merged.unlockedMissions = [];
      localStorage.setItem(CONFIG.getUserStorageKey(CONFIG.SHOP_STORAGE_KEY), JSON.stringify(merged));
      // Aggiorna la UI dopo la sync
      applyActiveItems();
      updateStatsUI();
      if (typeof renderShopTab === 'function') renderShopTab(_shopActiveTab);
    }
  } catch(e) { console.warn('Shop cloud sync failed:', e.message); }
}

// Sincronizza le impostazioni da Firestore
async function syncSettingsFromFirestore() {
  if (!auth.currentUser) return;
  try {
    const snap = await withTimeout(getDoc(doc(db,'users',auth.currentUser.uid,'settings','data')), 8000);
    if (snap.exists()) {
      const cloud = snap.data();
      localStorage.setItem(CONFIG.getUserStorageKey(CONFIG.SETTINGS_STORAGE_KEY), JSON.stringify(cloud));
      settings = cloud;
    }
  } catch(e) { console.warn('Settings cloud sync failed:', e.message); }
}

// Sincronizza il profilo da Firestore
async function syncProfileFromFirestore() {
  if (!auth.currentUser) return;
  try {
    const snap = await withTimeout(getDoc(doc(db,'users',auth.currentUser.uid,'profile','data')), 8000);
    if (snap.exists() && snap.data().displayName) {
      localStorage.setItem(CONFIG.getUserStorageKey(PROFILE_KEY), snap.data().displayName);
    }
  } catch(e) { console.warn('Profile cloud sync failed:', e.message); }
}

/* ── APPLY ACTIVE ITEMS ── */

function getAvatarEmoji(id) {
  const shopAv    = SHOP_CATALOG.avatars.find(a => a.id===id);
  if (shopAv) return shopAv.emoji;
  const missionAv = MISSIONS.find(m => m.id===id);
  if (missionAv) return missionAv.emoji;
  return '👤';
}

/** Returns a star icon img with ⭐ as fallback. */
function starHTML(size = 16) {
  return `<img src="symbols/star.png" width="${size}" height="${size}" alt="⭐" class="cost-star-img" onerror="this.outerHTML='⭐'">`;
}

/**
 * Returns an <img> pointing to avatars/{id}.png.
 * If the file doesn't exist, onerror swaps it back to the emoji span.
 * size  — display size in px (default 40)
 */
function avatarImgHTML(id, emoji, size = 40) {
  const esc = emoji.replace(/'/g, '&#39;');
  return `<img src="avatars/${id}.png" width="${size}" height="${size}" alt="${esc}" class="avatar-img" onerror="this.outerHTML='<span style=\\'font-size:${size * 0.8}px\\'>${esc}</span>'">`;
}

function applyActiveItems() {
  const { active } = getShopState();
  const theme = SHOP_CATALOG.themes.find(t => t.id===active.theme) || SHOP_CATALOG.themes[0];
  const font  = SHOP_CATALOG.fonts.find(f  => f.id===active.font)  || SHOP_CATALOG.fonts[0];

  const vars    = { ...theme.vars, ...font.vars };
  const entries = Object.entries(vars);
  document.getElementById('app-overrides').textContent = entries.length
    ? `:root {\n${entries.map(([k,v]) => `  ${k}: ${v};`).join('\n')}\n}`
    : '';

  const light = hex => {
    const [r,g,b] = [1,3,5].map(i => { const c = parseInt(hex.slice(i,i+2),16)/255; return c<=0.03928 ? c/12.92 : ((c+0.055)/1.055)**2.4; });
    return 0.2126*r + 0.7152*g + 0.0722*b;
  };
  const bg = vars['--color-bg'] || '#faf6f0';
  const root = document.documentElement;
  root.style.setProperty('--color-on-accent', light(vars['--color-accent'] || '#c2714f') > 0.36 ? '#201a17' : '#fff');
  root.style.setProperty('--color-on-alt', light(vars['--color-accent-alt'] || '#8fad88') > 0.3 ? '#201a17' : '#fff');
  // Pale accents need more of the text colour mixed in to stay readable on a light page.
  const pale = light(vars['--color-accent'] || '#c2714f') > 0.36 && light(bg) > 0.2;
  if (pale) root.style.setProperty('--color-accent-ink', 'color-mix(in srgb, var(--color-accent) 42%, var(--color-text))');
  else root.style.removeProperty('--color-accent-ink');
  root.style.colorScheme = light(bg) < 0.2 ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', vars['--color-surface'] || '#fff9f3');

  const avatarId  = active.avatar;
  const emoji     = getAvatarEmoji(avatarId);
  const sizes     = { 'header-avatar-emoji': 56, 'shop-avatar-big': 112, 'profile-avatar-display': 160 };
  Object.entries(sizes).forEach(([elId, sz]) => {
    const el = document.getElementById(elId);
    if (el) el.innerHTML = avatarImgHTML(avatarId, emoji, sz);
  });
}

/* ── BUY / EQUIP ── */

async function buyItem(itemId) {
  const shopState = getShopState();
  if (shopState.owned.includes(itemId)) return false;
  const item = findItemById(itemId);
  if (!item || getAvailablePoints() < item.cost) return false;
  shopState.owned.push(itemId);
  shopState.spent += item.cost;
  saveShopState(shopState);
  updateStatsUI();
  return true;
}

async function equipItem(itemId) {
  const shopState = getShopState();
  // Mission avatar?
  if (MISSIONS.some(m => m.id===itemId)) {
    if (!shopState.unlockedMissions.includes(itemId)) return;
    shopState.active.avatar = itemId;
    saveShopState(shopState);
    applyActiveItems();
    return;
  }
  // Regular shop item
  if (!shopState.owned.includes(itemId)) return;
  const item = findItemById(itemId);
  if (!item) return;
  shopState.active[item._type] = itemId;
  saveShopState(shopState);
  applyActiveItems();
}

function findItemById(id) {
  for (const [type, list] of Object.entries(SHOP_CATALOG)) {
    const singular = type.replace(/s$/,'');
    const item = list.find(i => i.id===id);
    if (item) return { ...item, _type: singular };
  }
  return null;
}

/* ── SHOP MODAL RENDER ── */

let _shopActiveTab = 'themes';

function openShopModal(startTab) {
  renderShopTab(startTab || _shopActiveTab);
  document.getElementById('shopModal').style.display='flex';
}

function renderShopTab(tab) {
  _shopActiveTab = tab;
  const shopState = getShopState();
  const available = getAvailablePoints();
  const { earned } = calcStats();

  const pd=document.getElementById('shop-points-display');
  const ed=document.getElementById('shop-earned-display');
  if(pd) pd.textContent=available;
  if(ed) ed.textContent=earned;

  const bigAv  = getAvatarEmoji(shopState.active.avatar);
  const bigEl  = document.getElementById('shop-avatar-big');
  if(bigEl) bigEl.innerHTML = avatarImgHTML(shopState.active.avatar, bigAv, 112);

  document.querySelectorAll('.shop-tab').forEach(btn => btn.classList.toggle('active',btn.dataset.tab===tab));

  const content=document.getElementById('shop-content');
  content.innerHTML='';

  /* ── MISSIONS TAB ── */
  if (tab==='missions') {
    content.className='shop-content shop-content--missions';
    const all   = loadAllData();
    const stats = calcStats();

    // Sort: active first, then unlocked, then locked
    const sorted = [...MISSIONS].sort((a, b) => {
      const aActive   = shopState.active.avatar === a.id;
      const bActive   = shopState.active.avatar === b.id;
      const aUnlocked = shopState.unlockedMissions.includes(a.id);
      const bUnlocked = shopState.unlockedMissions.includes(b.id);
      if (aActive   !== bActive)   return aActive   ? -1 : 1;
      if (aUnlocked !== bUnlocked) return aUnlocked ? -1 : 1;
      return 0;
    });

    sorted.forEach(mission => {
      const unlocked = shopState.unlockedMissions.includes(mission.id);
      const active   = shopState.active.avatar === mission.id;
      const current  = Math.min(mission.target, mission.progress(all, stats));
      const pct      = Math.round((current / mission.target) * 100);

      const card = document.createElement('div');
      card.className = `mission-card${active?' mission-card--active':unlocked?' mission-card--unlocked':''}`;

      let actionHTML = '';
      if (active)        actionHTML = `<div class="shop-badge-active">✓ Equipped</div>`;
      else if (unlocked) actionHTML = `<button class="shop-btn shop-btn--equip" data-action="equip" data-id="${mission.id}">Equip</button>`;

      card.innerHTML = `
        <div class="mission-emoji-col${unlocked ? '' : ' mission-emoji-col--locked'}">
          ${unlocked ? avatarImgHTML(mission.id, mission.emoji, 44) : '🔒'}
        </div>
        <div class="mission-body">
          <div class="mission-name">${mission.name}</div>
          <div class="mission-desc">${mission.desc}</div>
          ${unlocked
            ? `<div class="mission-unlocked-note">✓ Avatar unlocked — equip it!</div>`
            : `<div class="mission-progress-wrap">
                 <div class="mission-progress-fill" style="width:${pct}%"></div>
               </div>
               <div class="mission-progress-label">${current} / ${mission.target}</div>`
          }
        </div>
        <div class="mission-action">${actionHTML}</div>
      `;
      card.querySelector('[data-action]')?.addEventListener('click', async e => {
        const { action, id } = e.currentTarget.dataset;
        if (action==='buy') {
          if (await buyItem(id)) { card.classList.add('just-bought'); setTimeout(()=>renderShopTab(_shopActiveTab),400); }
        } else if (action==='equip') {
          await equipItem(id); renderShopTab(_shopActiveTab);
        }
      });
      content.appendChild(card);
    });
    return;
  }

  /* ── REGULAR TABS (themes / fonts / avatars) ── */
  content.className='shop-content';
  const singular = tab.replace(/s$/,'');

  // For avatars: merge shop avatars + unlocked mission avatars
  let items = [...SHOP_CATALOG[tab]];
  if (tab === 'avatars') {
    const missionAvatars = MISSIONS
      .filter(m => shopState.unlockedMissions.includes(m.id))
      .map(m => ({
        id:   m.id,
        emoji: m.emoji,
        name:  m.name,
        desc:  `🎯 Mission reward`,
        cost:  0,
        _fromMission: true,
      }));
    items = [...items, ...missionAvatars];
  }

  // Nuovo sort: equipped → a pagamento posseduti → a pagamento non posseduti → missione posseduti
  items = items.slice().sort((a, b) => {
    function avatarRank(item) {
      const isActive = shopState.active[singular] === item.id;
      const isDefault = item.id === 'default';
      const isOwned = shopState.owned.includes(item.id);
      const isMission = !!item._fromMission;
      const isPaid = item.cost > 0 && !isMission;
      // 0: equipped
      if (isActive) return 0;
      // 1: default (solo se non equipped)
      if (isDefault) return 1;
      // 2: paid & owned
      if (isPaid && isOwned) return 2;
      // 3: paid & not owned
      if (isPaid && !isOwned) return 3;
      // 4: mission & owned (unlocked)
      if (isMission && shopState.unlockedMissions.includes(item.id)) return 4;
      // 5: altri free avatar (non dovrebbe esserci)
      return 5;
    }
    const ra = avatarRank(a), rb = avatarRank(b);
    if (ra !== rb) return ra - rb;
    return 0;
  });

  items.forEach(item => {
    const owned     = shopState.owned.includes(item.id) || item._fromMission;
    const active    = shopState.active[singular] === item.id;
    const canAfford = available >= item.cost;

    const card = document.createElement('div');
    card.className = `shop-card${active?' shop-card--active':owned?' shop-card--owned':!canAfford?' shop-card--locked':''}`;

    let previewHTML = '';
    if (tab==='themes') {
      const solidSwatches = item.swatches.slice(0,3)
        .map(c=>`<span class="theme-swatch" style="background:${c}"></span>`).join('');
      const gradientStrip = item.gradient
        ? `<span class="theme-swatch-gradient" style="background:${item.gradient}"></span>` : '';
      previewHTML = `<div class="shop-preview--theme">
        <div class="theme-swatch-row">${solidSwatches}</div>
        ${gradientStrip}
      </div>`;
    } else if (tab==='fonts') {
      previewHTML = `<div class="shop-preview--font" style="${item.previewStyle}">${item.preview}</div>`;
    } else {
      previewHTML = `<div class="shop-preview--avatar">${avatarImgHTML(item.id, item.emoji, 56)}</div>`;
    }

    const costLabel = item.cost===0 ? (item._fromMission ? '🎯 Mission' : 'Free') : `${item.cost} ${starHTML(14)}`;
    let actionHTML = '';
    if (active)         actionHTML = `<div class="shop-badge-active">✓ Equipped</div>`;
    else if (owned)     actionHTML = `<button class="shop-btn shop-btn--equip" data-action="equip" data-id="${item.id}">Equip</button>`;
    else if (canAfford) actionHTML = `<button class="shop-btn shop-btn--buy" data-action="buy" data-id="${item.id}">Buy · ${costLabel}</button>`;
    else                actionHTML = `<button class="shop-btn shop-btn--locked" disabled>Need ${item.cost} ${starHTML(14)}</button>`;

    const missionTag = item._fromMission
      ? `<div class="shop-card-mission-tag">🎯 Mission</div>` : '';
    // Tier badge for premium themes
    const tierBadge = item.cost >= 200
      ? `<span class="shop-card-tier shop-card-tier--ultra">✦ Ultra</span>`
      : item.cost >= 100
        ? `<span class="shop-card-tier shop-card-tier--premium">${starHTML(12)} Premium</span>`
        : '';

    card.innerHTML = `${tierBadge}${previewHTML}<div class="shop-card-name">${item.name}</div>${missionTag}<div class="shop-card-sub">${item.desc}</div>${actionHTML}`;
    card.querySelector('[data-action]')?.addEventListener('click', async e => {
      const { action, id } = e.currentTarget.dataset;
      if (action==='buy') {
        if (await buyItem(id)) { card.classList.add('just-bought'); setTimeout(()=>renderShopTab(_shopActiveTab),400); }
      } else if (action==='equip') {
        await equipItem(id); renderShopTab(_shopActiveTab);
      }
    });
    content.appendChild(card);
  });
}


/* ╔══════════════════════════════╗
   ║  13. MISSIONS SYSTEM         ║
   ╚══════════════════════════════╝

   MISSIONS unlock special avatar emoji — they cannot be
   bought with ⭐, only earned through specific behaviours.

   Each mission:
   ─────────────────────────────────────────────────────
   id        unique string, used as avatar ID when equipped
   emoji     the avatar emoji awarded
   name      short title
   desc      displayed in the missions tab
   target    numeric threshold (how many times / days)
   progress  (all, stats) → number  (current progress)
*/

/* Helper: count entries using a category identified by its emoji character */
function catCountByEmoji(all, targetEmoji) {
  // Normalise: remove variation selectors for comparison
  const norm = e => e.replace(/\uFE0F|\u200D/g,'');
  const matchingLabels = settings.categories
    .filter(c => norm(c.emoji).startsWith(norm(targetEmoji)))
    .map(c => c.label);
  let count = 0;
  Object.values(all).forEach(day => {
    (day.gratitudes||[]).forEach(g => { if(matchingLabels.includes(g.category)) count++; });
  });
  return count;
}

/** Helper: detect if a category is a "Sport" based on emoji AND/OR name */
function isSportCategory(category) {
  if (!category) return false;
  const { label, emoji } = category;
  
  // Sport-related emojis: ball sports, racket sports, etc.
  const sportEmojis = ['⚽','🏀','🏈','⚾','🥎','🎾','🏐','🏓','🏸','⛳','🏑','🏒','🥍','🛷','🏔️','⛷️','🏂','🤿','🏄','🏊','🤽','🏇','🤺','🏌️','🏇','⛹️','🤺','🤼','🤸','⛹️','🥋','🥊'];
  
  // Sport-related keywords in label (case-insensitive)
  const sportKeywords = ['sport','gym','volleyball','volley','pallavolo','calcio','football','basket','basketball','tennis','calcetto','running','corsa','nuoto','swimming','cycling'];
  
  const norm = e => e.replace(/\uFE0F|\u200D/g,'');
  const normalizedEmoji = norm(emoji);
  
  // Check by emoji match
  const isEventuallySportEmoji = sportEmojis.some(se => 
    normalizedEmoji.startsWith(norm(se))
  );
  
  // Check by name match (case-insensitive)
  const labelLower = label.toLowerCase();
  const isSportByName = sportKeywords.some(kw => labelLower.includes(kw));
  
  return isEventuallySportEmoji || isSportByName;
}

/** Helper: detect if a category is "Love" based on emoji AND/OR name */
function isLoveCategory(category) {
  if (!category) return false;
  const { label, emoji } = category;
  
  const loveEmojis = ['❤️','❤','💕','💖','💗','💝','💞','💘','💑','👫'];
  const loveKeywords = ['love','amore','amour','romantic','romance'];
  
  const norm = e => e.replace(/\uFE0F|\u200D/g,'');
  const normalizedEmoji = norm(emoji);
  
  const isLoveEmoji = loveEmojis.some(le => normalizedEmoji.startsWith(norm(le)));
  const labelLower = label.toLowerCase();
  const isLoveByName = loveKeywords.some(kw => labelLower.includes(kw));
  
  return isLoveEmoji || isLoveByName;
}

/** Helper: detect if a category is "School" based on emoji AND/OR name */
function isSchoolCategory(category) {
  if (!category) return false;
  const { label, emoji } = category;
  
  const schoolEmojis = ['📚','📖','✏️','✏','📝','📕','📗','📘','📙','🎓'];
  const schoolKeywords = ['school','university','uni','education','study','studying','learning','academic','classe'];
  
  const norm = e => e.replace(/\uFE0F|\u200D/g,'');
  const normalizedEmoji = norm(emoji);
  
  const isSchoolEmoji = schoolEmojis.some(se => normalizedEmoji.startsWith(norm(se)));
  const labelLower = label.toLowerCase();
  const isSchoolByName = schoolKeywords.some(kw => labelLower.includes(kw));
  
  return isSchoolEmoji || isSchoolByName;
}

/** Helper: detect if a category is "Family" based on emoji AND/OR name */
function isFamilyCategory(category) {
  if (!category) return false;
  const { label, emoji } = category;
  
  const familyEmojis = ['🏡','🏠','👨‍👩‍👧‍👦','👪','🏘️','❤️','👨‍👩‍👧','👨‍👩‍👦','👶','👧','👦'];
  const familyKeywords = ['family','famiglia','famiglie','parent','mamma','papà','padre','madre','brother','sorella','fratello','sister','relatives','parenti'];
  
  const norm = e => e.replace(/\uFE0F|\u200D/g,'');
  const normalizedEmoji = norm(emoji);
  
  const isFamilyEmoji = familyEmojis.some(fe => normalizedEmoji.startsWith(norm(fe)));
  const labelLower = label.toLowerCase();
  const isFamilyByName = familyKeywords.some(kw => labelLower.includes(kw));
  
  return isFamilyEmoji || isFamilyByName;
}

/** Helper: detect if a category is "Friendship" based on emoji AND/OR name */
function isFriendshipCategory(category) {
  if (!category) return false;
  const { label, emoji } = category;
  
  const friendshipEmojis = ['🤝','👫','👬','👭','🫂','👥','💑','🤜','🤛','✌️','🙌'];
  const friendshipKeywords = ['friend','amico','amici','friendship','amicizia','buddy','pal','companion','friends','amiche'];
  
  const norm = e => e.replace(/\uFE0F|\u200D/g,'');
  const normalizedEmoji = norm(emoji);
  
  const isFriendshipEmoji = friendshipEmojis.some(fie => normalizedEmoji.startsWith(norm(fie)));
  const labelLower = label.toLowerCase();
  const isFriendshipByName = friendshipKeywords.some(kw => labelLower.includes(kw));
  
  return isFriendshipEmoji || isFriendshipByName;
}

/** Helper: detect if a category is "Health" based on emoji AND/OR name */
function isHealthCategory(category) {
  if (!category) return false;
  const { label, emoji } = category;
  
  const healthEmojis = ['🌱','🌿','💚','🏥','⚕️','💊','🩺','🧘','🏃','🚴','🏋️','🧗','🤸','🧘‍♀️','🧑‍⚕️'];
  const healthKeywords = ['health','salute','wellness','well-being','benessere','fitness','exercise','workout','yoga','meditation','meditazione','sport','dieta','diet'];
  
  const norm = e => e.replace(/\uFE0F|\u200D/g,'');
  const normalizedEmoji = norm(emoji);
  
  const isHealthEmoji = healthEmojis.some(he => normalizedEmoji.startsWith(norm(he)));
  const labelLower = label.toLowerCase();
  const isHealthByName = healthKeywords.some(kw => labelLower.includes(kw));
  
  return isHealthEmoji || isHealthByName;
}

/** Helper: detect if a category is "Work" based on emoji AND/OR name */
function isWorkCategory(category) {
  if (!category) return false;
  const { label, emoji } = category;
  
  const workEmojis = ['💼','🏢','📊','💻','🖥️','⌨️','🖱️','📈','📉','📋','✍️','🧑‍💼','👔','🏭','🏪','🏬'];
  const workKeywords = ['work','lavoro','job','office','ufficio','career','carriera','business','progetto','project','task','meeting','riunione','azienda','company'];
  
  const norm = e => e.replace(/\uFE0F|\u200D/g,'');
  const normalizedEmoji = norm(emoji);
  
  const isWorkEmoji = workEmojis.some(we => normalizedEmoji.startsWith(norm(we)));
  const labelLower = label.toLowerCase();
  const isWorkByName = workKeywords.some(kw => labelLower.includes(kw));
  
  return isWorkEmoji || isWorkByName;
}

/** Helper: count entries using a category identified by a predicate function */
function catCountByPredicate(all, predicateFn) {
  const matchingLabels = settings.categories
    .filter(predicateFn)
    .map(c => c.label);
  let count = 0;
  Object.values(all).forEach(day => {
    (day.gratitudes||[]).forEach(g => { if(matchingLabels.includes(g.category)) count++; });
  });
  return count;
}

const MISSIONS = [

  /* ── MOOD MISSIONS ── */
  {
    id: 'mis_sad',
    emoji: '😢', name: 'Cloudy Day',
    desc: 'Log a sadness score of 3 or below on the mood slider',
    target: 1,
    progress: (all) => Object.values(all).filter(d => d.happiness != null && d.happiness <= 3).length,
  },
  {
    id: 'mis_ecstatic',
    emoji: '🤩', name: 'Pure Joy',
    desc: 'Log a perfect happiness score of 10',
    target: 1,
    progress: (all) => Object.values(all).filter(d => d.happiness >= 10).length,
  },
  {
    id: 'mis_sunshine',
    emoji: '🌈', name: 'Sunshine Streak',
    desc: 'Log happiness of 8 or above on 5 different days',
    target: 5,
    progress: (all) => Object.values(all).filter(d => d.happiness >= 8).length,
  },
  {
    id: 'mis_resilient',
    emoji: '🛡️', name: 'Resilient',
    desc: 'Log sadness (≤ 3) but still complete all 3 gratitude entries that day',
    target: 1,
    progress: (all) => Object.values(all)
      .filter(d => d.happiness != null && d.happiness <= 3 && d.completed).length,
  },

  /* ── CATEGORY MISSIONS ── */
  {
    id: 'mis_love',
    emoji: '🥰', name: 'Lovebird',
    desc: 'Use the Love ❤️ category 5 times',
    target: 5,
    progress: (all) => catCountByPredicate(all, isLoveCategory),
  },
  {
    id: 'mis_nerd',
    emoji: '🤓', name: 'Scholar',
    desc: 'Use the School 📚 category 5 times',
    target: 5,
    progress: (all) => catCountByPredicate(all, isSchoolCategory),
  },
  {
    id: 'mis_athlete',
    emoji: '💪', name: 'Athlete',
    desc: 'Use the Sport ⚽ category 5 times',
    target: 5,
    progress: (all) => catCountByPredicate(all, isSportCategory),
  },
  {
    id: 'mis_family',
    emoji: '🏠', name: 'Family First',
    desc: 'Use the Family 🏡 category 5 times',
    target: 5,
    progress: (all) => catCountByPredicate(all, isFamilyCategory),
  },
  {
    id: 'mis_bestfriend',
    emoji: '🫂', name: 'Best Friends',
    desc: 'Use the Friendship 🤝 category 5 times',
    target: 5,
    progress: (all) => catCountByPredicate(all, isFriendshipCategory),
  },
  {
    id: 'mis_wellness',
    emoji: '🌿', name: 'Wellness',
    desc: 'Use the Health 🌱 category 5 times',
    target: 5,
    progress: (all) => catCountByPredicate(all, isHealthCategory),
  },
  {
    id: 'mis_hustle',
    emoji: '🧑‍💻', name: 'Hustle',
    desc: 'Use the Work 💼 category 5 times',
    target: 5,
    progress: (all) => catCountByPredicate(all, isWorkCategory),
  },

  /* ── HABIT MISSIONS ── */
  {
    id: 'mis_photographer',
    emoji: '📸', name: 'Photographer',
    desc: 'Add a photo to any gratitude entry',
    target: 1,
    progress: (all) => Object.values(all).some(d => d.gratitudes?.some(g => g.photoUrl)) ? 1 : 0,
  },
  {
    id: 'mis_journal50',
    emoji: '✍️', name: 'Journaler',
    desc: 'Write 50 gratitude entries in total',
    target: 50,
    progress: (all) => Object.values(all).reduce((s,d) => s + (d.gratitudes||[]).filter(g => g.text?.trim()).length, 0),
  },
  {
    id: 'mis_abundant',
    emoji: '🌻', name: 'Abundant',
    desc: 'Write 5 or more entries on a single day',
    target: 1,
    progress: (all) => Object.values(all).some(d => (d.gratitudes||[]).filter(g => g.text?.trim()).length >= 5) ? 1 : 0,
  },
  {
    id: 'mis_explorer',
    emoji: '🗺️', name: 'Explorer',
    desc: 'Use 4 different categories in a single day',
    target: 1,
    progress: (all) => Object.values(all).some(d => {
      const cats = new Set((d.gratitudes||[]).map(g => g.category).filter(Boolean));
      return cats.size >= 4;
    }) ? 1 : 0,
  },

  /* ── WRITING MISSIONS ── */
  {
    id: 'mis_overflow',
    emoji: '🌊', name: 'Overflow',
    desc: 'Write 10 or more gratitude entries on a single day',
    target: 1,
    progress: (all) => Object.values(all).some(d => (d.gratitudes||[]).filter(g => g.text?.trim()).length >= 10) ? 1 : 0,
  },
  {
    id: 'mis_novelist',
    emoji: '📖', name: 'Novelist',
    desc: 'Write a single gratitude entry with more than 100 words',
    target: 1,
    progress: (all) => Object.values(all).some(d =>
      (d.gratitudes||[]).some(g => (g.text||'').trim().split(/\s+/).filter(Boolean).length > 100)
    ) ? 1 : 0,
  },
  {
    id: 'mis_wordsmith',
    emoji: '✒️', name: 'Wordsmith',
    desc: 'Write more than 500 words in total across all your entries',
    target: 500,
    progress: (all) => Object.values(all).reduce((total, d) =>
      total + (d.gratitudes||[]).reduce((s, g) => s + (g.text||'').trim().split(/\s+/).filter(Boolean).length, 0), 0),
  },
  {
    id: 'mis_deepdive',
    emoji: '🔬', name: 'Deep Dive',
    desc: 'Write 50 or more words in a single entry on 3 different days',
    target: 3,
    progress: (all) => Object.values(all).filter(d =>
      (d.gratitudes||[]).some(g => (g.text||'').trim().split(/\s+/).filter(Boolean).length >= 50)
    ).length,
  },
  {
    id: 'mis_earlybird',
    emoji: '🌅', name: 'Early Bird',
    desc: 'Write a gratitude entry 7 days in a row before the end of the day',
    target: 7,
    progress: (all) => {
      const days = Object.keys(all).filter(k => (all[k]?.gratitudes||[]).some(g => g.text?.trim())).sort();
      let streak = 0, best = 0;
      for (let i = 0; i < days.length; i++) {
        if (i === 0) { streak = 1; }
        else {
          const prev = new Date(days[i-1]), curr = new Date(days[i]);
          const diff = (curr - prev) / 86400000;
          streak = diff === 1 ? streak + 1 : 1;
        }
        if (streak > best) best = streak;
      }
      return Math.min(best, 7);
    },
  },
  {
    id: 'mis_centurion',
    emoji: '💯', name: 'Centurion',
    desc: 'Write 100 gratitude entries in total',
    target: 100,
    progress: (all) => Object.values(all).reduce((s,d) => s + (d.gratitudes||[]).filter(g => g.text?.trim()).length, 0),
  },

  /* ── STREAK / COMPLETION MISSIONS ── */
  {
    id: 'mis_week',
    emoji: '🗓️', name: 'First Week',
    desc: 'Complete 7 consecutive days',
    target: 7,
    progress: (_all, stats) => Math.min(stats?.best||0, 7),
  },
  {
    id: 'mis_onfire',
    emoji: '🔥', name: 'On Fire',
    desc: 'Reach a 10-day streak',
    target: 10,
    progress: (_all, stats) => Math.min(stats?.best||0, 10),
  },
  {
    id: 'mis_champion',
    emoji: '🏆', name: 'Champion',
    desc: 'Complete 30 total days',
    target: 30,
    progress: (all) => Object.keys(all).filter(k => all[k]?.completed).length,
  },
  {
    id: 'mis_legend',
    emoji: '⚡', name: 'Legend',
    desc: 'Reach a 30-day streak',
    target: 30,
    progress: (_all, stats) => Math.min(stats?.best||0, 30),
  },

  /* ── RETURN / MEMORY MISSIONS ── */
  {
    id: 'mis_phoenix',
    emoji: '🌅', name: 'Phoenix',
    desc: 'Come back and write after 3 or more days of silence',
    target: 1,
    progress: (all) => {
      const days = Object.keys(all)
        .filter(k => (all[k]?.gratitudes||[]).some(g => g.text?.trim()))
        .sort();
      for (let i = 1; i < days.length; i++) {
        const prev = keyToDate(days[i-1]);
        const curr = keyToDate(days[i]);
        const diff = Math.round((curr - prev) / 86400000);
        if (diff > 3) return 1;
      }
      return 0;
    },
  },
  {
    id: 'mis_archivist',
    emoji: '📜', name: 'Archivist',
    desc: 'Re-read an entry you wrote at least a month ago',
    target: 1,
    progress: () => {
      const key = CONFIG.getUserStorageKey('gratitude_visited_old');
      return localStorage.getItem(key) ? 1 : 0;
    },
  },
];

/**
 * Run after every save + on init.
 * Checks all missions; unlocks any that are now complete.
 * Shows an animated toast for each new unlock.
 */
async function checkAndUnlockMissions() {
  const all       = loadAllData();
  const stats     = calcStats();
  const shopState = getShopState();
  let changed     = false;

  const fresh = [];
  MISSIONS.forEach(mission => {
    if (shopState.unlockedMissions.includes(mission.id)) return; // already done
    const current = mission.progress(all, stats);
    if (current >= mission.target) {
      shopState.unlockedMissions.push(mission.id);
      changed = true;
      fresh.push(mission);
    }
  });
  if (fresh.length) showMissionUnlockedToast(fresh[fresh.length-1], fresh.length);

  if (changed) {
    saveShopState(shopState);
    // Live-update missions tab if it's open
    if (document.getElementById('shopModal').style.display !== 'none' && _shopActiveTab==='missions') {
      renderShopTab('missions');
    }
  }
}

/** Toast that slides up, opens the Missions tab on tap, and auto-dismisses */
function showMissionUnlockedToast(mission, count = 1) {
  document.querySelector('.mission-toast')?.remove();
  const toast = document.createElement('button');
  toast.type='button';
  toast.className='mission-toast';
  toast.setAttribute('aria-live','polite');
  toast.innerHTML=`
    <span class="mission-toast-emoji">${avatarImgHTML(mission.id, mission.emoji, 40)}</span>
    <span class="mission-toast-body">
      <span class="mission-toast-title">${count > 1 ? `${count} missions unlocked` : 'Mission unlocked'}</span>
      <span class="mission-toast-name">${mission.name}</span>
      <span class="mission-toast-hint">Tap to see your new avatar${count > 1 ? 's' : ''}</span>
    </span>
  `;
  const dismiss = () => { toast.classList.remove('mission-toast--visible'); setTimeout(() => toast.remove(), 450); };
  toast.addEventListener('click', () => { dismiss(); openShopModal('missions'); });
  document.body.appendChild(toast);
  requestAnimationFrame(() => requestAnimationFrame(() => toast.classList.add('mission-toast--visible')));
  setTimeout(dismiss, 4500);
}


/* ╔══════════════════════════════╗
   ║  14. PROFILE MODAL           ║
   ╚══════════════════════════════╝ */

const PROFILE_KEY = CONFIG.PROFILE_STORAGE_KEY;

function getDisplayName() {
  const local = localStorage.getItem(CONFIG.getUserStorageKey(PROFILE_KEY));
  if (local) return local;
  return auth.currentUser?.displayName || '';
}

async function saveDisplayName(name) {
  localStorage.setItem(CONFIG.getUserStorageKey(PROFILE_KEY), name);
  if (auth.currentUser) {
    try {
      await updateProfile(auth.currentUser, { displayName: name });
      await setDoc(doc(db,'users',auth.currentUser.uid,'profile','data'), { displayName: name }, { merge:true });
    } catch(e) { console.warn('Display name sync failed:', e.message); }
  }
}

function openProfileModal() {
  const shopState = getShopState();
  const avatarId  = shopState.active.avatar;
  const emoji     = getAvatarEmoji(avatarId);
  const user      = auth.currentUser;
  const name      = getDisplayName();
  const bigEl     = document.getElementById('profile-avatar-display');
  if(bigEl) bigEl.innerHTML = avatarImgHTML(avatarId, emoji, 160);
  const nameInput=document.getElementById('profile-name-input');
  if(nameInput) nameInput.value=name;
  const toast=document.getElementById('profile-name-saved-toast');
  if(toast) toast.textContent='';
  const emailEl=document.getElementById('profile-email');
  if(emailEl) { emailEl.textContent=user?.email||''; emailEl.style.display=user?.email?'block':'none'; }
  document.getElementById('profile-actions-loggedin').style.display  = user ? 'block':'none';
  document.getElementById('profile-actions-loggedout').style.display = user ? 'none':'block';
  document.getElementById('profileModal').style.display='flex';
}

function closeProfileModal() { document.getElementById('profileModal').style.display='none'; }


/* ╔══════════════════════════════╗
   ║  15. EVENT LISTENERS         ║
   ╚══════════════════════════════╝ */

async function goToDay(date, animate = false) {
  const key = dateToKey(date);
  if (key > todayKey() || !auth.currentUser) return;
  const direction = key < (state.renderedKey || key) ? -1 : 1;
  const changed = key !== state.renderedKey;
  state.currentDate = date;
  await renderDay(key);
  calState.year = date.getFullYear(); calState.month = date.getMonth();
  renderCalendar();
  if (animate && changed && state.renderedKey === key && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.querySelector('.main-content').animate(
      [{ opacity:0, transform:`translateX(${direction*16}px)` }, { opacity:1, transform:'none' }],
      { duration:200, easing:'cubic-bezier(0.23, 1, 0.32, 1)' });
  }
}

function initEventListeners() {

  // Date navigation
  document.getElementById('btn-prev').addEventListener('click', e => goToDay(addDays(state.currentDate,-1), e.detail > 0));
  document.getElementById('btn-next').addEventListener('click', e => goToDay(addDays(state.currentDate,1), e.detail > 0));
  document.getElementById('todayBtn').addEventListener('click', e => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    goToDay(new Date(), e.detail > 0);
  });

  // Swipe on the date to move between days
  const dateBox = document.querySelector('.date-display');
  let startX = null;
  dateBox.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') startX = e.clientX; });
  dateBox.addEventListener('pointercancel', () => { startX = null; });
  dateBox.addEventListener('pointerup', e => {
    if (startX === null) return;
    const dx = e.clientX - startX; startX = null;
    if (Math.abs(dx) > 50) goToDay(addDays(state.currentDate, dx > 0 ? -1 : 1), true);
  });

  // Keyboard: Escape closes, arrows change day (when not typing)
  document.addEventListener('keydown', e => {
    const open = [...document.querySelectorAll('.modal-overlay')].find(m => m.style.display !== 'none');
    if (e.key === 'Escape' && open && (open.id !== 'login-modal' || auth.currentUser)) { open.style.display='none'; return; }
    if (open || e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowLeft')  goToDay(addDays(state.currentDate,-1));
    if (e.key === 'ArrowRight') goToDay(addDays(state.currentDate,1));
  });

  // Move focus into a dialog when it opens, give it back when it closes
  let opener = null;
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    let wasOpen = false;
    new MutationObserver(() => {
      const isOpen = overlay.style.display !== 'none';
      if (isOpen === wasOpen) return;
      wasOpen = isOpen;
      const app = document.getElementById('app-container');
      if (isOpen) { opener = document.activeElement; app.inert = true; overlay.querySelector('.modal-box').focus({ preventScroll:true }); }
      else { app.inert = false; opener?.focus?.({ preventScroll:true }); }
    }).observe(overlay, { attributes:true, attributeFilter:['style'] });
  });

  // An app left open overnight must move on to the new day
  let lastToday = todayKey();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { flushAutoSave(); return; }
    if (todayKey() === lastToday) return;
    const wasOnToday = state.renderedKey === lastToday;
    lastToday = todayKey();
    if (wasOnToday) goToDay(new Date()); else document.getElementById('btn-next').disabled = false;
  });
  window.addEventListener('pagehide', flushAutoSave);
  window.addEventListener('online', async () => {
    await syncAllFromFirestore(); setAutosaveStatus('saved', '✓ Back online and synced'); renderCalendar(); updateStatsUI();
  });

  // Add entry
  document.getElementById('btn-add-entry').addEventListener('click', () => {
    const list=document.getElementById('gratitude-list');
    const entry=createEntryElement(list.querySelectorAll('.gratitude-entry').length, true);
    list.appendChild(entry); entry.scrollIntoView({ behavior:'smooth', block:'nearest' });
  });

  // Happiness slider
  document.getElementById('happiness-slider').addEventListener('input', e => {
    updateHappinessUI(parseInt(e.target.value,10), false); triggerAutoSave(false);
  });
  document.getElementById('happiness-slider').addEventListener('change', () => triggerAutoSave(true));

  // Calendar
  document.getElementById('calendar-toggle').addEventListener('click', () => toggleCalendar());
  document.getElementById('cal-prev-month').addEventListener('click', () => {
    calState.month--; if(calState.month<0){calState.month=11;calState.year--;} renderCalendar();
  });
  document.getElementById('cal-next-month').addEventListener('click', () => {
    const now=new Date();
    if (calState.year<now.getFullYear()||(calState.year===now.getFullYear()&&calState.month<now.getMonth())) {
      calState.month++; if(calState.month>11){calState.month=0;calState.year++;} renderCalendar();
    }
  });

  // Stats
  document.getElementById('statsBtn').addEventListener('click', openStatsModal);
  document.getElementById('closeStats').addEventListener('click', () => document.getElementById('statsModal').style.display='none');

  // Settings
  document.getElementById('settingsBtn').addEventListener('click', () => {
    renderSettingsUI(); document.getElementById('settingsModal').style.display='flex';
  });
  document.getElementById('closeSettings').addEventListener('click', () => document.getElementById('settingsModal').style.display='none');

  // Shop
  document.getElementById('shopBtn').addEventListener('click', () => openShopModal('themes'));
  document.getElementById('closeShop').addEventListener('click', () => document.getElementById('shopModal').style.display='none');
  document.querySelectorAll('.shop-tab').forEach(btn => btn.addEventListener('click', () => renderShopTab(btn.dataset.tab)));

  // Avatar → profile
  document.getElementById('avatarBtn').addEventListener('click', openProfileModal);
  document.getElementById('closeProfile').addEventListener('click', closeProfileModal);

  // Profile: save name
  const nameInput=document.getElementById('profile-name-input');
  const nameSave =document.getElementById('profile-name-save');
  const toast    =document.getElementById('profile-name-saved-toast');
  nameSave.addEventListener('click', async () => {
    const name=nameInput.value.trim();
    await saveDisplayName(name);
    if(toast){ toast.textContent='✓ Name saved!'; setTimeout(()=>{ if(toast) toast.textContent=''; },2500); }
    nameSave.style.opacity='0';
  });
  nameInput.addEventListener('input', () => { if(nameSave) nameSave.style.opacity='1'; });
  nameInput.addEventListener('keydown', e => { if(e.key==='Enter'){ e.preventDefault(); nameSave.click(); } });

  // Profile: logout / sign in
  document.getElementById('profile-logout-btn').addEventListener('click', async () => {
    await signOut(auth);
    closeProfileModal();
    // Pulisci localStorage utente e nascondi app
    Object.keys(localStorage).forEach(k => {
      if (k.includes(auth.currentUser?.uid)) localStorage.removeItem(k);
    });
    hideApp();
  });
  document.getElementById('profile-signin-btn').addEventListener('click', () => {
    closeProfileModal(); showLoginModal(true);
  });
  document.getElementById('profile-goto-shop').addEventListener('click', () => {
    closeProfileModal(); openShopModal('avatars');
  });

  // Login modal
  document.querySelector('.login-form').addEventListener('submit', e => e.preventDefault());
  document.getElementById('close-login-modal').addEventListener('click', () => showLoginModal(false));
  document.getElementById('btn-google-login').addEventListener('click', async () => {
    try { await signInWithPopup(auth,googleProvider); showLoginModal(false); }
    catch(e) { showLoginError(e.message); }
  });
  document.getElementById('btn-email-login').addEventListener('click', async () => {
    const email=document.getElementById('login-email').value.trim();
    const pass=document.getElementById('login-password').value;
    if (!email||!pass) { showLoginError('Please enter email and password.'); return; }
    try { await signInWithEmailAndPassword(auth,email,pass); showLoginModal(false); }
    catch(e) { showLoginError('Sign-in failed: '+e.message); }
  });
  document.getElementById('btn-email-signup').addEventListener('click', async () => {
    const email=document.getElementById('login-email').value.trim();
    const pass=document.getElementById('login-password').value;
    if (!email||!pass) { showLoginError('Please enter email and password.'); return; }
    if (pass.length<6) { showLoginError('Password must be at least 6 characters.'); return; }
    try { await createUserWithEmailAndPassword(auth,email,pass); showLoginModal(false); }
    catch(e) { showLoginError('Sign-up failed: '+e.message); }
  });

  // Close any modal by clicking the dim backdrop
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', e => { if(e.target===overlay) overlay.style.display='none'; });
  });
}

function showLoginModal(visible) {
  document.getElementById('login-modal').style.display=visible?'flex':'none';
  document.getElementById('close-login-modal').hidden = !auth.currentUser;
  if (visible) {
    document.getElementById('login-error').style.display='none';
    document.getElementById('login-email').value='';
    document.getElementById('login-password').value='';
  }
}
function showLoginError(msg) {
  const el=document.getElementById('login-error'); el.textContent=msg; el.style.display='block';
}


/* ╔══════════════════════════════╗
   ║  16. INIT                    ║
   ╚══════════════════════════════╝ */

async function loadUserData() {
  settings = defaultSettings();
  loadSettings();                       // local copy first, cloud overrides it
  try {
    await Promise.all([
      syncAllFromFirestore(), syncShopFromFirestore(),
      syncSettingsFromFirestore(), syncProfileFromFirestore(),
    ]);
  } catch (err) {
    console.warn('Sync failed, loading from local cache:', err);
  }
  applyActiveItems();
  state.currentDate = new Date();
  calState.year = state.currentDate.getFullYear(); calState.month = state.currentDate.getMonth();
  await renderDay(dateToKey(state.currentDate));
  renderCalendar();
  updateStatsUI();
  showApp();
  await checkAndUnlockMissions();
}

async function init(user) {
  initEventListeners();
  const overlay = document.getElementById('loading-overlay');
  if (user) await loadUserData(); else hideApp();
  if (overlay) { overlay.classList.add('hidden'); setTimeout(() => overlay.remove(), 500); }
}

let _initialized = false;

onAuthStateChanged(auth, async user => {
  if (!_initialized) {
    _initialized = true;
    await init(user);
  } else if (user) {
    await loadUserData();
  } else {
    state.renderedKey = null;
    hideApp();
  }
});

function showApp() {
  document.getElementById('app-container').style.display = '';
  showLoginModal(false);
}
function hideApp() {
  document.getElementById('app-container').style.display = 'none';
  showLoginModal(true);
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW:', e.message));
