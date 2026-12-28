let mergedPlan = [];
let currentIndex = 0;
let currentPatientId = null;
let toastTimer = null;
let praiseIndex = 0;

// Lob/Motivation
const praiseMessages = [
  'Super gemacht! Weiter so!',
  'Klasse! Du bist auf dem richtigen Weg.',
  'Eine Übung geschafft – ein Schritt weiter!',
  'Sehr gut! Jede Bewegung zählt.',
  'Wunderbar! Du bleibst dran.'
];

function getTodayKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toArray(val) {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    return val.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  }
  return [];
}

function preloadImages(plan) {
  plan.forEach(ex => {
    [ex.bildStart, ex.bildAusfuehrung].forEach(src => {
      if (src) {
        const preload = new Image();
        preload.src = src;
      }
    });
  });
}

function showMotivationToast(message) {
  const toast = document.getElementById('motivation-toast');
  const toastText = document.getElementById('motivation-toast-text');
  if (!toast || !toastText) return;

  toastText.textContent = message;
  toast.classList.add('show');

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
  }, 2600);
}

async function initTraining() {
  try {
    // Auth check
    const auth = await requireAuth(['patient']);
    if (!auth) return;

    currentPatientId = auth.profile.patient_id;
    if (!currentPatientId) {
      window.location.href = 'index.html';
      return;
    }

    const today = getTodayKey();

    // Daten laden
    const [planRes, exercisesRes, progressRes] = await Promise.all([
      sb.from('patient_plans')
        .select('*')
        .eq('patient_id', currentPatientId)
        .order('sort_order', { ascending: true }),
      sb.from('exercises').select('*'),
      sb.from('daily_progress')
        .select('uebung_id, erledigt')
        .eq('patient_id', currentPatientId)
        .eq('progress_date', today)
    ]);

    if (planRes.error) throw new Error(`patient_plans: ${planRes.error.message}`);
    if (exercisesRes.error) throw new Error(`exercises: ${exercisesRes.error.message}`);
    if (progressRes.error) throw new Error(`daily_progress: ${progressRes.error.message}`);

    const exerciseMap = {};
    (exercisesRes.data || []).forEach(ex => {
      exerciseMap[ex.id] = {
        name: ex.name || ex.id,
        bildStart: ex.bild_start || '',
        bildAusfuehrung: ex.bild_ausfuehrung || '',
        startposition: toArray(ex.startposition),
        ausfuehrung: toArray(ex.ausfuehrung),
        zuBeachten: toArray(ex.zu_beachten),
        gutZuWissen: toArray(ex.gut_zu_wissen)
      };
    });

    const progressMap = {};
    (progressRes.data || []).forEach(row => {
      progressMap[row.uebung_id] = row.erledigt === true;
    });

    mergedPlan = (planRes.data || []).map(item => {
      const details = exerciseMap[item.uebung_id] || { name: item.uebung_id };
      return {
        uebungId: item.uebung_id,
        saetze: item.saetze,
        wiederholungen: item.wiederholungen,
        gewicht: item.gewicht,
        hilfsmittel: item.hilfsmittel,
        pause: item.pause,
        haeufigkeit: item.haeufigkeit,
        ...details,
        erledigtHeute: progressMap[item.uebung_id] === true
      };
    });

    if (mergedPlan.length === 0) {
      window.location.href = 'index.html';
      return;
    }

    // URL Index
    const params = new URLSearchParams(window.location.search);
    const urlIndex = params.get('index');

    if (urlIndex !== null && !Number.isNaN(Number(urlIndex))) {
      currentIndex = Math.max(0, Math.min(Number(urlIndex), mergedPlan.length - 1));
    } else {
      const firstOpen = mergedPlan.findIndex(ex => !ex.erledigtHeute);
      currentIndex = firstOpen !== -1 ? firstOpen : 0;
    }

    preloadImages(mergedPlan);
    renderCurrentExercise();
    document.getElementById('training-view').style.display = 'block';
  } catch (error) {
    console.error('Fehler beim Laden des Übungsmodus:', error);
    window.location.href = 'index.html';
  }
}

function updateProgressUI() {
  const total = mergedPlan.length;
  const doneCount = mergedPlan.filter(ex => ex.erledigtHeute).length;
  const progressText = document.getElementById('progress-text');
  const progressBar = document.getElementById('progress-bar');

  if (progressText) {
    progressText.textContent = `${doneCount} von ${total} Übungen geschafft`;
  }
  if (progressBar) {
    progressBar.max = total;
    progressBar.value = doneCount;
  }
}

function updateDoneButtonUI(isDone) {
  const doneBtn = document.getElementById('toggle-done-btn');
  if (!doneBtn) return;

  doneBtn.classList.toggle('is-done', isDone);
  doneBtn.setAttribute('aria-pressed', String(isDone));

  if (isDone) {
    doneBtn.innerHTML = '<i class="fa-solid fa-circle-check"></i> <span>ERLEDIGT</span>';
  } else {
    doneBtn.innerHTML = '<i class="fa-regular fa-circle-check"></i> <span>ALS ERLEDIGT MARKIEREN</span>';
  }
}

function renderCurrentExercise() {
  const ex = mergedPlan[currentIndex];
  const total = mergedPlan.length;
  const isFirst = currentIndex === 0;
  const isLast = currentIndex === total - 1;

  document.getElementById('step-indicator').textContent = `ÜBUNG ${currentIndex + 1}/${total}`;
  document.getElementById('ex-title').textContent = ex.name;

  updateDoneButtonUI(ex.erledigtHeute);

  // Badges
  const badgeContainer = document.getElementById('ex-dosage-badges');
  badgeContainer.innerHTML = '';

  const badges = [
    { icon: 'fa-solid fa-rotate', label: 'Dosierung', value: `${ex.saetze ?? '–'} × ${ex.wiederholungen ?? '–'} Wiederholungen` },
    { icon: 'fa-solid fa-dumbbell', label: 'Gewicht', value: ex.gewicht },
    { icon: 'fa-solid fa-toolbox', label: 'Hilfsmittel', value: ex.hilfsmittel },
    { icon: 'fa-solid fa-hourglass-half', label: 'Pause', value: ex.pause },
    { icon: 'fa-solid fa-calendar-days', label: 'Häufigkeit', value: ex.haeufigkeit }
  ];

  badges.forEach(b => {
    if (b.value && b.value !== '-') {
      const span = document.createElement('span');
      span.className = 'dosage-pill';
      span.innerHTML = `<i class="${b.icon}" aria-hidden="true"></i> <span><strong>${b.label}:</strong> ${b.value}</span>`;
      badgeContainer.appendChild(span);
    }
  });

  // Bilder
  function setExerciseImage(imgId, src, altText) {
    const imgEl = document.getElementById(imgId);
    if (!imgEl) return;
    const mediaBox = imgEl.parentElement;

    if (src) {
      mediaBox.style.display = 'none';
      imgEl.onload = () => {
        mediaBox.style.display = 'flex';
      };
      imgEl.alt = altText;
      imgEl.src = src;

      if (imgEl.complete && imgEl.naturalWidth > 0) {
        mediaBox.style.display = 'flex';
      }
    } else {
      imgEl.onload = null;
      imgEl.removeAttribute('src');
      mediaBox.style.display = 'none';
    }
  }

  setExerciseImage('ex-image-start', ex.bildStart, `${ex.name} – Startposition`);
  setExerciseImage('ex-image-exec', ex.bildAusfuehrung, `${ex.name} – Ausführung`);

  // Listen
  fillList('ex-start-list', ex.startposition);
  fillList('ex-exec-list', ex.ausfuehrung);
  fillList('ex-cues-list', ex.zuBeachten);

  // Infos
  const infoBox = document.getElementById('ex-info-box');
  infoBox.removeAttribute('open');
  if (ex.gutZuWissen && ex.gutZuWissen.length > 0) {
    infoBox.style.display = 'block';
    fillList('ex-info-list', ex.gutZuWissen);
  } else {
    infoBox.style.display = 'none';
  }

  // Fortschritt
  updateProgressUI();

  // Buttons
  const prevBtn = document.getElementById('prev-exercise-btn');
  const nextBtn = document.getElementById('next-exercise-btn');

  prevBtn.style.visibility = isFirst ? 'hidden' : 'visible';

  if (isLast) {
    nextBtn.innerHTML = '<span>ZUR ÜBERSICHT</span> <i class="fa-solid fa-check"></i>';
  } else {
    nextBtn.innerHTML = '<span>NÄCHSTE ÜBUNG</span> <i class="fa-solid fa-arrow-right"></i>';
  }
}

function fillList(elementId, items) {
  const ul = document.getElementById(elementId);
  ul.innerHTML = '';
  (items || []).forEach(text => {
    const li = document.createElement('li');
    li.textContent = text;
    ul.appendChild(li);
  });
}

// Erledigt-Toggle
async function handleToggleDone() {
  const currentEx = mergedPlan[currentIndex];
  if (!currentEx) return;

  const newStatus = !currentEx.erledigtHeute;
  currentEx.erledigtHeute = newStatus;

  updateDoneButtonUI(newStatus);
  updateProgressUI();

  if (newStatus) {
    const message = praiseMessages[praiseIndex % praiseMessages.length];
    praiseIndex++;
    showMotivationToast(message);
  }

  await saveProgress(currentEx.uebungId, newStatus);
}

// Nur Navigation
function handlePrevExercise() {
  if (currentIndex > 0) {
    currentIndex--;
    renderCurrentExercise();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

// Nur Navigation
function handleNextExercise() {
  if (currentIndex < mergedPlan.length - 1) {
    currentIndex++;
    renderCurrentExercise();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } else {
    window.location.href = 'index.html';
  }
}

async function saveProgress(uebungId, isDone) {
  if (!currentPatientId || !uebungId) return;
  const today = getTodayKey();

  const { error } = await sb.from('daily_progress').upsert(
    {
      patient_id: currentPatientId,
      uebung_id: uebungId,
      progress_date: today,
      erledigt: isDone,
      updated_at: new Date().toISOString()
    },
    { onConflict: 'patient_id,uebung_id,progress_date' }
  );

  if (error) {
    console.error('Fehler beim Speichern des Fortschritts:', error);
  }
}

// Lightbox
const lightbox = document.getElementById('image-lightbox');
const lightboxImg = document.getElementById('lightbox-img');
const lightboxCaption = document.getElementById('lightbox-caption');
const lightboxClose = document.getElementById('lightbox-close');

function openLightbox(src, caption) {
  if (!src) return;
  lightboxImg.src = src;
  lightboxImg.alt = caption;
  lightboxCaption.textContent = caption;
  lightbox.classList.add('open');
  lightbox.setAttribute('aria-hidden', 'false');
}

function closeLightbox() {
  lightbox.classList.remove('open');
  lightbox.setAttribute('aria-hidden', 'true');
  lightboxImg.removeAttribute('src');
}

document.querySelectorAll('.instruction-media').forEach(container => {
  container.addEventListener('click', () => {
    const img = container.querySelector('img');
    if (img && img.getAttribute('src')) {
      openLightbox(img.src, img.alt);
    }
  });
});

if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
if (lightbox) {
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) closeLightbox();
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && lightbox.classList.contains('open')) {
    closeLightbox();
  }
});

document.getElementById('toggle-done-btn').addEventListener('click', handleToggleDone);
document.getElementById('prev-exercise-btn').addEventListener('click', handlePrevExercise);
document.getElementById('next-exercise-btn').addEventListener('click', handleNextExercise);
document.getElementById('exit-training-btn').addEventListener('click', () => {
  window.location.href = 'index.html';
});

initTraining();