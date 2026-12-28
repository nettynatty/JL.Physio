let mergedPlan = [];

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

async function initOverview() {
  try {
    // Auth check
    const auth = await requireAuth(['patient']);
    if (!auth) return;

    const { profile } = auth;
    const patientId = profile.patient_id;

    // Begrüßung
    const heroHeading = document.querySelector('#hero-banner h2');
    if (heroHeading && profile.display_name) {
      heroHeading.textContent = `Willkommen zurück, ${profile.display_name}!`;
    }

    if (!patientId) {
      document.getElementById('open-exercises-text').textContent =
        'Dein Konto ist noch mit keinem Patientenprofil verknüpft.';
      document.getElementById('status-subtext').textContent =
        'Bitte wende dich an deine Therapeutin.';
      document.getElementById('start-training-btn').style.display = 'none';
      return;
    }

    const today = getTodayKey();

    // Daten laden
    const [planRes, exercisesRes, progressRes] = await Promise.all([
      sb.from('patient_plans')
        .select('*')
        .eq('patient_id', patientId)
        .order('sort_order', { ascending: true }),
      sb.from('exercises').select('*'),
      sb.from('daily_progress')
        .select('uebung_id, erledigt')
        .eq('patient_id', patientId)
        .eq('progress_date', today)
    ]);

    if (planRes.error) throw new Error(`patient_plans: ${planRes.error.message}`);
    if (exercisesRes.error) throw new Error(`exercises: ${exercisesRes.error.message}`);
    if (progressRes.error) throw new Error(`daily_progress: ${progressRes.error.message}`);

    // Übungen mappen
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

    // Fortschritt mappen
    const progressMap = {};
    (progressRes.data || []).forEach(row => {
      progressMap[row.uebung_id] = row.erledigt === true;
    });

    // Daten mergen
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

    renderOverview();
  } catch (error) {
    console.error('Fehler beim Laden des Tagesplans:', error);
    const statusText = document.getElementById('open-exercises-text');
    const statusSubtext = document.getElementById('status-subtext');
    if (statusText) statusText.textContent = 'Trainingsplan konnte nicht geladen werden.';
    if (statusSubtext) statusSubtext.textContent = 'Bitte lade die Seite neu oder prüfe deine Verbindung.';
  }
}

function renderOverview() {
  const listEl = document.getElementById('exercise-overview-list');
  listEl.innerHTML = '';

  const totalCount = mergedPlan.length;
  const openCount = mergedPlan.filter(u => !u.erledigtHeute).length;
  const doneCount = totalCount - openCount;

  const statusKicker = document.getElementById('status-kicker');
  const statusText = document.getElementById('open-exercises-text');
  const statusSubtitle = document.getElementById('status-subtitle');
  const statusSubtext = document.getElementById('status-subtext');
  const startBtn = document.getElementById('start-training-btn');

  if (totalCount === 0) {
    if (statusKicker) statusKicker.textContent = 'DEIN STATUS';
    statusText.textContent = 'Aktuell ist noch kein Übungsplan hinterlegt.';
    if (statusSubtitle) statusSubtitle.textContent = '';
    if (statusSubtext) statusSubtext.textContent = 'Sobald deine Therapeutin einen Plan erstellt, erscheint er hier.';
    startBtn.style.display = 'none';
    return;
  }

  startBtn.style.display = '';

  if (doneCount === 0) {
    // Noch nicht begonnen
    const uebungText = totalCount === 1 ? 'wartet 1 Übung' : `warten ${totalCount} Übungen`;
    if (statusKicker) statusKicker.textContent = 'BEREIT FÜR HEUTE';
    statusText.textContent = 'Dein Training wartet auf dich!';
    if (statusSubtitle) statusSubtitle.textContent = 'Jede Bewegung zählt!';
    if (statusSubtext) {
      statusSubtext.textContent = `Heute ${uebungText} auf dich. Nimm dir bewusst Zeit und starte ganz in deinem Tempo.`;
    }
    startBtn.innerHTML = '<span>TRAINING STARTEN</span> <i class="fa-solid fa-arrow-right"></i>';
  } else if (openCount > 0) {
    // Bereits begonnen
    const geschafftText = doneCount === 1 ? 'eine Übung' : `${doneCount} Übungen`;
    if (statusKicker) statusKicker.textContent = `${doneCount} VON ${totalCount} ERLEDIGT`;
    statusText.textContent = 'Du bist schon mittendrin!';
    if (statusSubtitle) statusSubtitle.textContent = 'Weiter so!';
    if (statusSubtext) {
      statusSubtext.textContent = `Du hast bereits ${geschafftText} geschafft. Noch ${openCount === 1 ? 'eine Übung wartet' : `${openCount} Übungen warten`} auf dich. Mach einfach dort weiter, wo du aufgehört hast.`;
    }
    startBtn.innerHTML = '<span>TRAINING FORTSETZEN</span> <i class="fa-solid fa-arrow-right"></i>';
  } else {
    // Alle erledigt
    if (statusKicker) statusKicker.textContent = `${totalCount} VON ${totalCount} ERLEDIGT`;
    statusText.textContent = 'Tagesziel erreicht!';
    if (statusSubtitle) statusSubtitle.textContent = 'Das hast du großartig gemacht!';
    if (statusSubtext) {
      statusSubtext.textContent = 'Du hast alle Übungen für heute geschafft. Sei stolz auf dich – du hast dir heute aktiv Zeit für deine Gesundheit genommen!';
    }
    startBtn.innerHTML = '<span>ÜBUNGEN ERNEUT ANSEHEN</span> <i class="fa-solid fa-arrow-right"></i>';
  }

  mergedPlan.forEach((ex, index) => {
    const li = document.createElement('li');
    li.className = ex.erledigtHeute ? 'done' : 'open';
    li.innerHTML = `
      <span><strong>ÜBUNG ${index + 1}:</strong> ${ex.name}</span>
      <span class="status-badge">${ex.erledigtHeute ? 'ERLEDIGT' : 'OFFEN'}</span>
    `;
    li.style.cursor = 'pointer';
    li.addEventListener('click', () => {
      window.location.href = `uebungsmodus.html?index=${index}`;
    });
    listEl.appendChild(li);
  });
}

document.getElementById('start-training-btn').addEventListener('click', () => {
  const firstOpenIndex = mergedPlan.findIndex(ex => !ex.erledigtHeute);
  const targetIndex = firstOpenIndex !== -1 ? firstOpenIndex : 0;
  window.location.href = `uebungsmodus.html?index=${targetIndex}`;
});

initOverview();