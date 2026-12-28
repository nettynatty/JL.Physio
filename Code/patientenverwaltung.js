let exerciseDetailsMap = {};
let patients = [];
let planTemplates = [];
let selectedPatientId = null;

const patientListEl = document.getElementById("patientList");
const patientCountEl = document.getElementById("patientCountMeta");
const searchInputEl = document.getElementById("patientSearchInput");
const globalSearchEl = document.getElementById("globalSearchInput");
const infoMessageEl = document.getElementById("info-message");

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sortPatientsAlphabetically() {
  patients.sort((a, b) => {
    const last = (a.nachname || "").localeCompare(b.nachname || "", "de", { sensitivity: "base" });
    if (last !== 0) return last;
    return (a.vorname || "").localeCompare(b.vorname || "", "de", { sensitivity: "base" });
  });
}

// Wiederverwendbare suchbare Combobox
function setupSearchableCombobox({
  searchInput,
  hiddenInput,
  dropdown,
  getItems,
  emptyText = "Keine Einträge gefunden.",
  onSelect
}) {
  if (!searchInput || !hiddenInput || !dropdown) return;

  const render = (filter = "") => {
    const q = filter.trim().toLowerCase();
    const items = getItems().filter(item =>
      item.label.toLowerCase().includes(q)
    );

    dropdown.innerHTML = "";

    if (items.length === 0) {
      const li = document.createElement("li");
      li.className = "combobox-empty";
      li.textContent = emptyText;
      dropdown.appendChild(li);
      return;
    }

    items.forEach(item => {
      const li = document.createElement("li");
      li.className = `combobox-option ${String(hiddenInput.value) === String(item.value) ? "selected" : ""}`;
      li.setAttribute("role", "option");
      li.innerHTML = item.html || escapeHtml(item.label);

      li.addEventListener("mousedown", (e) => {
        e.preventDefault();
        searchInput.value = item.label;
        hiddenInput.value = item.value;
        dropdown.hidden = true;
        if (typeof onSelect === "function") onSelect(item);
      });

      dropdown.appendChild(li);
    });
  };

  searchInput.addEventListener("focus", () => {
    render("");
    dropdown.hidden = false;
  });

  searchInput.addEventListener("input", (e) => {
    hiddenInput.value = "";
    render(e.target.value);
    dropdown.hidden = false;
  });

  searchInput.addEventListener("blur", () => {
    setTimeout(() => {
      dropdown.hidden = true;
    }, 150);
  });
}

// Daten aus Supabase laden
async function loadData() {
  try {
    const auth = await requireAuth(["therapist_full", "admin"]);
    if (!auth) return;

    const [patientsRes, plansRes, exercisesRes] = await Promise.all([
      sb.from("patients").select("*").order("nachname", { ascending: true }),
      sb.from("patient_plans").select("*").order("sort_order", { ascending: true }),
      sb.from("exercises").select("*")
    ]);

    if (patientsRes.error) {
      throw new Error(`patients: ${patientsRes.error.message}`);
    }
    if (plansRes.error) {
      throw new Error(`patient_plans: ${plansRes.error.message}`);
    }
    if (exercisesRes.error) {
      throw new Error(`exercises: ${exercisesRes.error.message}`);
    }

    // Übungen aus exercises
    exerciseDetailsMap = {};
    (exercisesRes.data || []).forEach(item => {
      if (item.id) {
        exerciseDetailsMap[item.id] = {
          id: item.id,
          name: item.name,
          uebergeordneteRegion: item.uebergeordnete_region,
          genaueRegion: item.genaue_region,
          tags: item.tags,
          bildStart: item.bild_start,
          bildAusfuehrung: item.bild_ausfuehrung,
          startposition: item.startposition,
          ausfuehrung: item.ausfuehrung,
          zuBeachten: item.zu_beachten,
          gutZuWissen: item.gut_zu_wissen
        };
      }
    });

    // Pläne aus patient_plans gruppieren
    const plansByPatient = {};
    (plansRes.data || []).forEach(row => {
      if (!plansByPatient[row.patient_id]) {
        plansByPatient[row.patient_id] = [];
      }
      plansByPatient[row.patient_id].push({
        planRowId: row.id,
        uebungId: row.uebung_id,
        saetze: row.saetze ?? 3,
        wiederholungen: row.wiederholungen ?? 10,
        gewicht: row.gewicht || "-",
        hilfsmittel: row.hilfsmittel || "-",
        pause: row.pause || "60 s",
        haeufigkeit: row.haeufigkeit || "Jeden 2. Tag",
        sortOrder: row.sort_order ?? 0
      });
    });

    // Patienten mit jeweiligem Übungsplan
    patients = (patientsRes.data || []).map(p => ({
      id: p.id,
      vorname: p.vorname || "",
      nachname: p.nachname || "",
      geburtsdatum: p.geburtsdatum || null,
      email: p.email || "–",
      registrierungStatus: p.registrierung_status || "–",
      uebungsplan: plansByPatient[p.id] || []
    }));

    sortPatientsAlphabetically();

    await loadTemplates();

    if (patients.length > 0) {
      selectPatient(patients[0].id);
    } else {
      renderPatientList();
    }
    updateNextPatientId();

    handlePatientUrlParams();
  } catch (error) {
    console.error("Fehler beim Laden der Daten aus Supabase:", error);
    if (patientCountEl) patientCountEl.textContent = "Fehler beim Laden";
    if (patientListEl) {
      patientListEl.innerHTML = `<li class="patient-list-empty">Daten konnten nicht aus Supabase geladen werden. Bitte Konsole (F12) prüfen.</li>`;
    }
  }
}

// Vorlagen laden
async function loadTemplates() {
  try {
    if (typeof sb !== "undefined" && sb) {
      const { data, error } = await sb
        .from("plan_templates")
        .select("*")
        .order("name", { ascending: true });

      if (!error && Array.isArray(data)) {
        planTemplates = data;
      }
    }
  } catch (err) {
    planTemplates = [];
  }
  resetTemplateComboboxes();
}

function resetTemplateComboboxes() {
  ["planTemplateSearch", "pdfTemplateSearch"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  ["planTemplateSelect", "pdfTemplateSelect"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
}

function applyTemplateToBuilder(templateId, containerId) {
  if (!templateId) return;
  const tpl = planTemplates.find(t => String(t.id) === String(templateId));
  const container = document.getElementById(containerId);
  if (!tpl || !container) return;

  container.innerHTML = "";
  const list = Array.isArray(tpl.exercises) ? tpl.exercises : [];
  if (list.length === 0) {
    createExerciseBuilderRow(container);
    return;
  }
  list.forEach(ex => createExerciseBuilderRow(container, {
    ...ex,
    uebungId: ex.exerciseId || ex.uebungId || ex.uebung_id
  }));
  showInfoMessage(`Vorlage „${tpl.name}“ wurde geladen.`);
}

function handlePatientUrlParams() {
  const patientParams = new URLSearchParams(window.location.search);
  const patientAction = patientParams.get("action");

  const actionToModalMap = {
    "plan-erstellen": "modalCreatePlan",
    "pdf-erstellen": "modalCreatePdf",
    "neue-patientin": "modalNewPatient"
  };

  if (patientAction && actionToModalMap[patientAction]) {
    openModal(actionToModalMap[patientAction]);
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  const patientSearchQuery = patientParams.get("search");
  if (patientSearchQuery) {
    if (searchInputEl) {
      searchInputEl.value = patientSearchQuery;
    }
    renderPatientList(patientSearchQuery);
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}

function getExerciseLabel(uebungId) {
  const item = exerciseDetailsMap[uebungId];
  return item ? (item.name || item.titel || item.uebung || uebungId) : uebungId;
}

// Hilfsfunktionen
function showInfoMessage(message) {
  if (!infoMessageEl) return;
  infoMessageEl.textContent = message;
  infoMessageEl.classList.add("show");
  clearTimeout(infoMessageEl._timer);
  infoMessageEl._timer = setTimeout(() => infoMessageEl.classList.remove("show"), 3200);
}

function updateNextPatientId() {
  const npIdInput = document.getElementById("npId");
  if (npIdInput) {
    let maxNum = 0;
    patients.forEach(p => {
      const m = String(p.id || "").match(/^pat-(\d+)$/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    });
    npIdInput.value = `pat-${maxNum + 1}`;
  }
}

// Patienten-Liste & Patientenakte rendern
function renderPatientList(filter = "") {
  sortPatientsAlphabetically();
  const q = filter.trim().toLowerCase();
  const filtered = patients.filter(p =>
    `${p.nachname} ${p.vorname}`.toLowerCase().includes(q) ||
    `${p.vorname} ${p.nachname}`.toLowerCase().includes(q)
  );

  if (patientCountEl) {
    patientCountEl.textContent = `${filtered.length} von ${patients.length} angezeigt`;
  }
  if (!patientListEl) return;

  patientListEl.innerHTML = "";

  if (filtered.length === 0) {
    patientListEl.innerHTML = `<li class="patient-list-empty">Keine passenden Patient:innen gefunden.</li>`;
    return;
  }

  filtered.forEach(patient => {
    const li = document.createElement("li");
    const isActive = patient.id === selectedPatientId;
    const planCount = Array.isArray(patient.uebungsplan) ? patient.uebungsplan.length : 0;

    li.className = `patient-item ${isActive ? "active" : ""}`;
    li.setAttribute("role", "option");
    li.setAttribute("aria-selected", isActive ? "true" : "false");
    li.tabIndex = 0;

    li.innerHTML = `
      <div class="patient-item-info">
        <span class="patient-name"><strong>${escapeHtml(patient.nachname.toUpperCase())}</strong> ${escapeHtml(patient.vorname)}</span>
        <span class="patient-sub">${planCount} ${planCount === 1 ? "Übung" : "Übungen"} im Plan</span>
      </div>
      <span class="patient-item-arrow" aria-hidden="true">
        <i class="fa-solid fa-chevron-right"></i>
      </span>
    `;

    li.addEventListener("click", () => selectPatient(patient.id));
    li.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        selectPatient(patient.id);
      }
    });

    patientListEl.appendChild(li);
  });
}

function selectPatient(id) {
  selectedPatientId = id;
  const patient = patients.find(p => p.id === id);
  if (!patient) return;

  const detailTitleEl = document.getElementById("detailTitle");
  if (detailTitleEl) detailTitleEl.textContent = `Patientenakte von ${patient.vorname} ${patient.nachname}`;

  const detailBadgeEl = document.getElementById("detailPatientIdBadge");
  if (detailBadgeEl) detailBadgeEl.textContent = patient.id;

  document.getElementById("detailFirstName").textContent = patient.vorname || "–";
  document.getElementById("detailLastName").textContent = patient.nachname || "–";
  document.getElementById("detailEmail").textContent = patient.email || "–";

  const planBody = document.getElementById("detailPlanTableBody");
  const tableWrapper = document.getElementById("planTableContainer");
  const emptyState = document.getElementById("emptyPlanState");
  const planMeta = document.getElementById("detailPlanSubtitle");
  const plan = Array.isArray(patient.uebungsplan) ? patient.uebungsplan : [];

  if (planMeta) {
    planMeta.textContent = `${plan.length} ${plan.length === 1 ? "Übung" : "Übungen"} zugewiesen`;
  }
  planBody.innerHTML = "";

  if (plan.length === 0) {
    tableWrapper.hidden = true;
    emptyState.hidden = false;
  } else {
    tableWrapper.hidden = false;
    emptyState.hidden = true;

    plan.forEach((ex, idx) => {
      const tr = document.createElement("tr");
      const gewichtText = ex.gewicht && ex.gewicht !== "-" ? ex.gewicht : "–";
      const hilfsmittelText = ex.hilfsmittel && ex.hilfsmittel !== "-" ? ex.hilfsmittel : "–";

      tr.innerHTML = `
        <td><span class="exercise-index">${idx + 1}</span></td>
        <td><strong>${escapeHtml(getExerciseLabel(ex.uebungId))}</strong></td>
        <td>${ex.saetze} × ${ex.wiederholungen} Wiederholungen</td>
        <td>${escapeHtml(gewichtText)}</td>
        <td>${escapeHtml(hilfsmittelText)}</td>
        <td>${escapeHtml(ex.pause || "–")}</td>
        <td><span class="frequency-pill">${escapeHtml(ex.haeufigkeit || "–")}</span></td>
      `;
      planBody.appendChild(tr);
    });
  }

  renderPatientList(searchInputEl ? searchInputEl.value : "");
}

function clearPatientDetail() {
  selectedPatientId = null;
  const detailTitleEl = document.getElementById("detailTitle");
  if (detailTitleEl) detailTitleEl.textContent = "Patientenakte";

  const detailBadgeEl = document.getElementById("detailPatientIdBadge");
  if (detailBadgeEl) detailBadgeEl.textContent = "–";

  document.getElementById("detailFirstName").textContent = "–";
  document.getElementById("detailLastName").textContent = "–";
  document.getElementById("detailEmail").textContent = "–";

  const planMeta = document.getElementById("detailPlanSubtitle");
  if (planMeta) planMeta.textContent = "0 Übungen zugewiesen";

  document.getElementById("detailPlanTableBody").innerHTML = "";
  document.getElementById("planTableContainer").hidden = true;
  document.getElementById("emptyPlanState").hidden = false;

  renderPatientList(searchInputEl ? searchInputEl.value : "");
}

function formatPatientDisplayName(patient) {
  return `${patient.nachname.toUpperCase()} ${patient.vorname}`;
}

function loadPatientExercisesIntoBuilder(patientId) {
  const rowsContainer = document.getElementById("planBuilderList");
  if (!rowsContainer) return;

  rowsContainer.innerHTML = "";
  const current = patients.find(p => p.id === patientId);
  if (current && Array.isArray(current.uebungsplan) && current.uebungsplan.length > 0) {
    current.uebungsplan.forEach(ex => createExerciseBuilderRow(rowsContainer, ex));
  } else {
    createExerciseBuilderRow(rowsContainer);
  }
}

// Modal & Formular-Logik
function getAvailableExerciseEntries() {
  const entries = Object.entries(exerciseDetailsMap);
  if (entries.length > 0) {
    return entries.map(([id, item]) => [id, item.name || item.titel || item.uebung || id]);
  }
  const ids = new Set();
  patients.forEach(p => (p.uebungsplan || []).forEach(ex => ids.add(ex.uebungId)));
  return Array.from(ids).map(id => [id, id]);
}

function createExerciseBuilderRow(container, data = {}) {
  if (!container) return;
  const row = document.createElement("div");
  row.className = "exercise-builder-row";

  const initialId = data.uebungId || "";
  const initialLabel = initialId ? getExerciseLabel(initialId) : "";

  row.innerHTML = `
    <div class="patient-combobox">
      <div class="combobox-input-wrap">
        <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
        <input
          type="search"
          class="ex-search-input"
          placeholder="Übung suchen …"
          value="${escapeHtml(initialLabel)}"
          autocomplete="off"
          aria-label="Übung"
        />
      </div>
      <input type="hidden" class="ex-id-input" value="${escapeHtml(initialId)}" />
      <ul class="combobox-dropdown" role="listbox" hidden></ul>
    </div>
    <input type="number" min="1" class="ex-dosage-input" placeholder="Sätze" value="${data.saetze ?? ""}" aria-label="Sätze" />
    <input type="number" min="1" class="ex-dosage-input" placeholder="Wiederholungen" value="${data.wiederholungen ?? ""}" aria-label="Wiederholungen" />
    <input type="text" class="ex-dosage-input" placeholder="z. B. 2 kg oder -" value="${escapeHtml(data.gewicht ?? "")}" aria-label="Gewicht" />
    <input type="text" class="ex-dosage-input" placeholder="z. B. Stepper oder -" value="${escapeHtml(data.hilfsmittel ?? "")}" aria-label="Hilfsmittel" />
    <input type="text" class="ex-dosage-input" placeholder="z. B. 60 s" value="${escapeHtml(data.pause ?? "")}" aria-label="Pause" />
    <input type="text" class="ex-dosage-input" placeholder="Häufigkeit" value="${escapeHtml(data.haeufigkeit ?? "")}" aria-label="Häufigkeit" />
    <button type="button" class="btn-remove-row" title="Übung entfernen" aria-label="Übung entfernen">
      <i class="fa-solid fa-trash-can"></i>
    </button>
  `;

  setupSearchableCombobox({
    searchInput: row.querySelector(".ex-search-input"),
    hiddenInput: row.querySelector(".ex-id-input"),
    dropdown: row.querySelector(".combobox-dropdown"),
    getItems: () =>
      getAvailableExerciseEntries()
        .sort((a, b) => a[1].localeCompare(b[1], "de", { sensitivity: "base" }))
        .map(([id, name]) => ({ value: id, label: name })),
    emptyText: "Keine passende Übung gefunden."
  });

  row.querySelector(".btn-remove-row").addEventListener("click", () => row.remove());
  container.appendChild(row);
}

function populatePlanModal() {
  const searchEl = document.getElementById("planPatientSearch");
  const hiddenEl = document.getElementById("planPatientSelect");
  const dropdown = document.getElementById("planPatientDropdown");
  const tplSearch = document.getElementById("planTemplateSearch");
  const tplHidden = document.getElementById("planTemplateSelect");

  if (tplSearch) tplSearch.value = "";
  if (tplHidden) tplHidden.value = "";
  if (dropdown) dropdown.hidden = true;

  const current = patients.find(p => p.id === selectedPatientId) || patients[0];
  if (current) {
    selectedPatientId = current.id;
    if (searchEl) searchEl.value = formatPatientDisplayName(current);
    if (hiddenEl) hiddenEl.value = current.id;
    loadPatientExercisesIntoBuilder(current.id);
  } else {
    if (searchEl) searchEl.value = "";
    if (hiddenEl) hiddenEl.value = "";
    const rowsContainer = document.getElementById("planBuilderList");
    if (rowsContainer) {
      rowsContainer.innerHTML = "";
      createExerciseBuilderRow(rowsContainer);
    }
  }
}

function populateEditPatientModal() {
  const current = patients.find(p => p.id === selectedPatientId);
  if (!current) return;
  document.getElementById("epFirstName").value = current.vorname || "";
  document.getElementById("epLastName").value = current.nachname || "";
  document.getElementById("epEmail").value = current.email !== "–" ? current.email : "";
}

function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;

  if (modalId === "modalNewPatient") updateNextPatientId();
  if (modalId === "modalCreatePlan") populatePlanModal();
  if (modalId === "modalEditPatient") populateEditPatientModal();
  if (modalId === "modalCreatePdf") {
    const pdfTplSearch = document.getElementById("pdfTemplateSearch");
    const pdfTplHidden = document.getElementById("pdfTemplateSelect");
    if (pdfTplSearch) pdfTplSearch.value = "";
    if (pdfTplHidden) pdfTplHidden.value = "";
    const pdfRows = document.getElementById("pdfBuilderList");
    if (pdfRows && pdfRows.children.length === 0) {
      createExerciseBuilderRow(pdfRows);
    }
    const pdfDateInput = document.getElementById("pdfDate");
    if (pdfDateInput && !pdfDateInput.value) {
      pdfDateInput.value = new Date().toISOString().split("T")[0];
    }
  }

  modal.classList.add("open");
  document.body.style.overflow = "hidden";
}

function closeAllModals() {
  document.querySelectorAll(".modal-backdrop.open").forEach(m => m.classList.remove("open"));
  document.querySelectorAll(".combobox-dropdown").forEach(d => { d.hidden = true; });
  document.body.style.overflow = "";
}

// PDF-Erstellung
function renderCleanList(value) {
  if (!value) return "";
  const items = Array.isArray(value)
    ? value
    : String(value).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (items.length === 0) return "";
  return `<ul class="pdf-clean-list">${items.map(line => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`;
}

function waitForImages(container) {
  const images = Array.from(container.querySelectorAll("img"));
  if (images.length === 0) return Promise.resolve();

  return Promise.all(
    images.map(img => {
      if (img.complete) return Promise.resolve();
      return new Promise(resolve => {
        img.onload = resolve;
        img.onerror = resolve;
      });
    })
  );
}

async function generateExercisePlanPdf({ patientName, dateText, exercises, note }) {
  const sheetEl = document.getElementById("pdfPrintSheet");
  if (!sheetEl) {
    console.warn("Element #pdfPrintSheet wurde im HTML nicht gefunden.");
    return;
  }

  if (!exercises || exercises.length === 0) {
    showInfoMessage("Bitte mindestens eine Übung für das PDF auswählen.");
    return;
  }

  const total = exercises.length;

  const sectionsHtml = exercises
    .map((ex, idx) => {
      const details = exerciseDetailsMap[ex.uebungId] || {};
      const title = getExerciseLabel(ex.uebungId);

      const badgeDefs = [
        { icon: "fa-solid fa-rotate", label: "Dosierung", value: `${ex.saetze} × ${ex.wiederholungen} Wiederholungen` },
        { icon: "fa-solid fa-dumbbell", label: "Gewicht", value: ex.gewicht },
        { icon: "fa-solid fa-toolbox", label: "Hilfsmittel", value: ex.hilfsmittel },
        { icon: "fa-solid fa-hourglass-half", label: "Pause", value: ex.pause },
        { icon: "fa-solid fa-calendar-days", label: "Häufigkeit", value: ex.haeufigkeit }
      ];

      const badgesHtml = badgeDefs
        .filter(b => b.value && b.value !== "-")
        .map(b => `<span class="pdf-dosage-pill"><i class="${b.icon}"></i> <span><strong>${escapeHtml(b.label)}:</strong> ${escapeHtml(b.value)}</span></span>`)
        .join("");

      const startListHtml = renderCleanList(details.startposition);
      const execListHtml = renderCleanList(details.ausfuehrung);
      const cuesListHtml = renderCleanList(details.zuBeachten);
      const infoListHtml = renderCleanList(details.gutZuWissen);

      const startImgHtml = details.bildStart
        ? `<div class="pdf-instruction-media"><img src="${escapeHtml(details.bildStart)}" alt="${escapeHtml(title)} – Startposition" /></div>`
        : "";

      const execImgHtml = details.bildAusfuehrung
        ? `<div class="pdf-instruction-media"><img src="${escapeHtml(details.bildAusfuehrung)}" alt="${escapeHtml(title)} – Ausführung" /></div>`
        : "";

      return `
        <section class="pdf-exercise-section">
          <div class="pdf-exercise-header">
            <span class="pdf-step-kicker">ÜBUNG ${idx + 1}/${total}</span>
            <h2 class="pdf-ex-title">${escapeHtml(title)}</h2>
            <div class="pdf-dosage-badges">${badgesHtml}</div>
          </div>

          <div class="pdf-card pdf-instruction-card">
            <div class="pdf-instruction-text">
              <h3>Startposition</h3>
              ${startListHtml || "<p>–</p>"}
            </div>
            ${startImgHtml}
          </div>

          <div class="pdf-card pdf-instruction-card">
            <div class="pdf-instruction-text">
              <h3>Ausführung</h3>
              ${execListHtml || "<p>–</p>"}
            </div>
            ${execImgHtml}
          </div>

          ${cuesListHtml ? `
            <div class="pdf-card">
              <div class="pdf-caution-header">
                <span class="pdf-icon-circle pdf-caution-icon"><i class="fa-solid fa-exclamation"></i></span>
                <h3>Darauf musst du achten</h3>
              </div>
              ${cuesListHtml}
            </div>
          ` : ""}

          <div class="pdf-card">
            <div class="pdf-caution-header">
              <span class="pdf-icon-circle"><i class="fa-regular fa-lightbulb"></i></span>
              <h3>Gut zu wissen</h3>
            </div>
            ${infoListHtml || `<p class="pdf-muted-hint">Keine zusätzlichen Hinweise für diese Übung hinterlegt.</p>`}
          </div>
        </section>
      `;
    })
    .join("");

  const noteHtml = note
    ? `
      <div class="pdf-note-card">
        <div class="pdf-card-heading-row">
          <span class="pdf-icon-circle pdf-caution-icon"><i class="fa-solid fa-comment-medical"></i></span>
          <span>Persönliche Anmerkungen von Jasmin</span>
        </div>
        <p>${escapeHtml(note)}</p>
      </div>
    `
    : "";

  sheetEl.innerHTML = `
    <table class="pdf-page-wrapper">
      <thead>
        <tr><td><div class="pdf-page-margin-top"></div></td></tr>
      </thead>
      <tbody>
        <tr>
          <td class="pdf-page-body">
            <div class="pdf-intro-page">
              <div class="pdf-header">
                <div>
                  <h1 class="pdf-brand-title">JL Physio</h1>
                  <div class="pdf-brand-sub">by Jasmin Lacher, BSc. · Ihr digitaler Übungsbegleiter</div>
                </div>
                <div class="pdf-meta-box">
                  <strong>${escapeHtml(patientName || "Individueller Übungsplan")}</strong>
                  <span>Erstellt am: ${escapeHtml(dateText)}</span>
                </div>
              </div>

              <div class="pdf-guidelines-card">
                <div class="pdf-card-heading-row">
                  <span class="pdf-icon-circle"><i class="fa-solid fa-info"></i></span>
                  <span>Bitte beachte die allgemeinen Trainingsrichtlinien!</span>
                </div>
                <ul class="pdf-guidelines-list">
                  <li><strong>Schmerzadaptiert trainieren:</strong> Führe die Übungen in einem gut tolerierbaren Schmerzbereich aus. Der Schmerz sollte während der Übung auf einer Skala von 0 bis 10 idealerweise nicht über 3–4 liegen. Bei zunehmenden oder stechenden Schmerzen reduziere die Belastung oder unterbrich die Übung.</li>
                  <li><strong>Sauber vor häufig:</strong> Die korrekte Ausführung ist wichtiger als viele Wiederholungen.</li>
                  <li><strong>Langsam und kontrolliert:</strong> Führe die Bewegungen ohne Schwung oder ruckartige Bewegungen aus.</li>
                  <li><strong>Belastung anpassen:</strong> Berücksichtige deine Tagesform. Nicht jeder Tag ist gleich.</li>
                  <li><strong>Pausen einlegen:</strong> Wenn du die Übung nicht mehr sauber ausführen kannst, pausiere und korrigiere deine Position.</li>
                  <li><strong>Auf Beschwerden achten:</strong> Beobachte, wie dein Körper während und nach dem Training reagiert. Bei deutlich zunehmenden Schmerzen oder Schwellungen reduziere die Belastung und gib mir bitte Bescheid.</li>
                  <li><strong>Feedback geben:</strong> Teile mir gerne mit, was sich bei den Übungen gut angefühlt hat und was schwierig war. So kann ich dein Trainingsprogramm optimal an dich anpassen.</li>
                </ul>
              </div>

              ${noteHtml}
            </div>

            ${sectionsHtml}

            <div class="pdf-footer">
              <span>JL Physio – Physiotherapie Jasmin Lacher, BSc.</span>
              <span>Viel Erfolg beim Training!</span>
            </div>
          </td>
        </tr>
      </tbody>
      <tfoot>
        <tr><td><div class="pdf-page-margin-bottom"></div></td></tr>
      </tfoot>
    </table>
  `;

  await waitForImages(sheetEl);
  await new Promise(resolve => setTimeout(resolve, 300));
  window.print();
  showInfoMessage("Übungsplan-PDF wurde erstellt.");
}

// Event-Listener
function initEventListeners() {
  document.querySelectorAll("[data-modal-open], [data-modal-target]").forEach(btn => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-modal-open") || btn.getAttribute("data-modal-target");
      openModal(targetId);
    });
  });

  document.querySelectorAll("[data-modal-close]").forEach(btn => {
    btn.addEventListener("click", closeAllModals);
  });

  document.querySelectorAll(".modal-backdrop").forEach(backdrop => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeAllModals();
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAllModals();
  });

  if (searchInputEl) {
    searchInputEl.addEventListener("input", (e) => renderPatientList(e.target.value));
  }
  if (globalSearchEl) {
    globalSearchEl.addEventListener("input", (e) => {
      if (searchInputEl) searchInputEl.value = e.target.value;
      renderPatientList(e.target.value);
    });
  }

  // Combobox: Patient:innen im Plan-Modal
  setupSearchableCombobox({
    searchInput: document.getElementById("planPatientSearch"),
    hiddenInput: document.getElementById("planPatientSelect"),
    dropdown: document.getElementById("planPatientDropdown"),
    getItems: () => {
      sortPatientsAlphabetically();
      return patients.map(p => ({
        value: p.id,
        label: formatPatientDisplayName(p),
        html: `<strong>${escapeHtml(p.nachname.toUpperCase())}</strong> ${escapeHtml(p.vorname)}`
      }));
    },
    emptyText: "Keine passenden Patient:innen gefunden.",
    onSelect: (item) => {
      selectedPatientId = item.value;
      loadPatientExercisesIntoBuilder(item.value);
    }
  });

  // Comboboxen: Vorlagen im Plan- & PDF-Modal
  const getTemplateItems = () =>
    planTemplates.map(tpl => {
      const count = Array.isArray(tpl.exercises) ? tpl.exercises.length : 0;
      const label = `${tpl.name} (${count} ${count === 1 ? "Übung" : "Übungen"})`;
      return { value: tpl.id, label };
    });

  setupSearchableCombobox({
    searchInput: document.getElementById("planTemplateSearch"),
    hiddenInput: document.getElementById("planTemplateSelect"),
    dropdown: document.getElementById("planTemplateDropdown"),
    getItems: getTemplateItems,
    emptyText: "Keine passende Vorlage gefunden.",
    onSelect: (item) => applyTemplateToBuilder(item.value, "planBuilderList")
  });

  setupSearchableCombobox({
    searchInput: document.getElementById("pdfTemplateSearch"),
    hiddenInput: document.getElementById("pdfTemplateSelect"),
    dropdown: document.getElementById("pdfTemplateDropdown"),
    getItems: getTemplateItems,
    emptyText: "Keine passende Vorlage gefunden.",
    onSelect: (item) => applyTemplateToBuilder(item.value, "pdfBuilderList")
  });

  // Lösch-Dialog & Ausführung
  let pendingDeleteAction = null;

  function openConfirmDeleteModal({ title, message, onConfirm }) {
    const titleEl = document.getElementById("titleConfirmDelete");
    const textEl = document.getElementById("confirmDeleteText");
    if (titleEl) titleEl.textContent = title;
    if (textEl) textEl.textContent = message;
    pendingDeleteAction = onConfirm;
    openModal("modalConfirmDelete");
  }

  const btnConfirmDeleteExecute = document.getElementById("btnConfirmDeleteExecute");
  if (btnConfirmDeleteExecute) {
    btnConfirmDeleteExecute.addEventListener("click", async () => {
      if (typeof pendingDeleteAction === "function") {
        await pendingDeleteAction();
      }
      pendingDeleteAction = null;
      closeAllModals();
    });
  }

  // Patient löschen
  const btnDeletePatient = document.getElementById("btnDeletePatient");
  if (btnDeletePatient) {
    btnDeletePatient.addEventListener("click", () => {
      const patient = patients.find(p => p.id === selectedPatientId);
      if (!patient) return;

      openConfirmDeleteModal({
        title: "Patient:in löschen",
        message: `Möchtest du ${patient.vorname} ${patient.nachname} (${patient.id}) wirklich aus der Patient:innenliste löschen?`,
        onConfirm: async () => {
          const deletedName = `${patient.vorname} ${patient.nachname}`;

          const { error: planErr } = await sb
            .from("patient_plans")
            .delete()
            .eq("patient_id", patient.id);

          if (planErr) {
            console.error("Fehler beim Löschen der Pläne:", planErr);
            showInfoMessage(`Fehler beim Löschen des Plans: ${planErr.message}`);
            return;
          }

          const { error } = await sb
            .from("patients")
            .delete()
            .eq("id", patient.id);

          if (error) {
            console.error("Fehler beim Löschen der/des Patient:in:", error);
            showInfoMessage(`Fehler beim Löschen: ${error.message}`);
            return;
          }

          patients = patients.filter(p => p.id !== patient.id);
          updateNextPatientId();

          if (patients.length > 0) {
            selectPatient(patients[0].id);
          } else {
            clearPatientDetail();
          }
          showInfoMessage(`${deletedName} wurde gelöscht.`);
        }
      });
    });
  }

  // Übungsplan löschen
  const btnDeletePlan = document.getElementById("btnDeletePlan");
  if (btnDeletePlan) {
    btnDeletePlan.addEventListener("click", () => {
      const patient = patients.find(p => p.id === selectedPatientId);
      if (!patient) return;

      if (!Array.isArray(patient.uebungsplan) || patient.uebungsplan.length === 0) {
        showInfoMessage("Es ist kein Übungsplan vorhanden, der gelöscht werden könnte.");
        return;
      }

      openConfirmDeleteModal({
        title: "Übungsplan löschen",
        message: `Möchtest du den gesamten Übungsplan von ${patient.vorname} ${patient.nachname} wirklich löschen?`,
        onConfirm: async () => {
          const { error } = await sb
            .from("patient_plans")
            .delete()
            .eq("patient_id", patient.id);

          if (error) {
            console.error("Fehler beim Löschen des Übungsplans:", error);
            showInfoMessage(`Fehler beim Löschen: ${error.message}`);
            return;
          }

          patient.uebungsplan = [];
          selectPatient(patient.id);
          showInfoMessage(`Übungsplan von ${patient.vorname} ${patient.nachname} wurde gelöscht.`);
        }
      });
    });
  }

  // Patient anlegen
  const formNewPatient = document.getElementById("formNewPatient");
  if (formNewPatient) {
    formNewPatient.addEventListener("submit", async (e) => {
      e.preventDefault();
      const vorname = document.getElementById("npFirstName").value.trim();
      const nachname = document.getElementById("npLastName").value.trim();
      const email = document.getElementById("npEmail").value.trim();
      const newId = document.getElementById("npId")?.value || `pat-${patients.length + 1}`;

      const { error } = await sb.from("patients").insert({
        id: newId,
        vorname,
        nachname,
        email,
        registrierung_status: "Einladung gesendet"
      });

      if (error) {
        console.error("Fehler beim Anlegen in Supabase:", error);
        showInfoMessage(`Fehler beim Speichern: ${error.message}`);
        return;
      }

      patients.push({
        id: newId,
        vorname,
        nachname,
        email,
        registrierungStatus: "Einladung gesendet",
        uebungsplan: []
      });

      sortPatientsAlphabetically();
      e.target.reset();
      updateNextPatientId();
      closeAllModals();
      selectPatient(newId);
      showInfoMessage(`${vorname} ${nachname} wurde angelegt.`);
    });
  }

  // Patientendaten bearbeiten
  const formEditPatient = document.getElementById("formEditPatient");
  if (formEditPatient) {
    formEditPatient.addEventListener("submit", async (e) => {
      e.preventDefault();
      const current = patients.find(p => p.id === selectedPatientId);
      if (!current) return;

      const updatedVorname = document.getElementById("epFirstName").value.trim() || current.vorname;
      const updatedNachname = document.getElementById("epLastName").value.trim() || current.nachname;
      const updatedEmail = document.getElementById("epEmail").value.trim() || "–";

      const { error } = await sb
        .from("patients")
        .update({
          vorname: updatedVorname,
          nachname: updatedNachname,
          email: updatedEmail
        })
        .eq("id", current.id);

      if (error) {
        console.error("Fehler beim Aktualisieren in Supabase:", error);
        showInfoMessage(`Fehler beim Speichern: ${error.message}`);
        return;
      }

      current.vorname = updatedVorname;
      current.nachname = updatedNachname;
      current.email = updatedEmail;

      sortPatientsAlphabetically();
      closeAllModals();
      selectPatient(current.id);
      showInfoMessage(`Daten von ${current.vorname} ${current.nachname} aktualisiert.`);
    });
  }

  // Übungszeile hinzufügen (Plan)
  const btnAddPlanRow = document.getElementById("btnAddPlanExerciseRow");
  if (btnAddPlanRow) {
    btnAddPlanRow.addEventListener("click", () => {
      createExerciseBuilderRow(document.getElementById("planBuilderList"));
    });
  }

  // Übungsplan speichern
  const formCreatePlan = document.getElementById("formCreatePlan");
  if (formCreatePlan) {
    formCreatePlan.addEventListener("submit", async (e) => {
      e.preventDefault();
      const targetId = document.getElementById("planPatientSelect").value;
      const patient = patients.find(p => p.id === targetId);
      if (!patient) {
        showInfoMessage("Bitte zuerst eine:n Patient:in aus der Liste auswählen.");
        return;
      }

      const rows = document.querySelectorAll("#planBuilderList .exercise-builder-row");
      const newPlan = Array.from(rows)
        .map((row, idx) => {
          const uebungId = row.querySelector(".ex-id-input")?.value || "";
          if (!uebungId) return null;
          const inputs = row.querySelectorAll(".ex-dosage-input");
          return {
            uebungId,
            saetze: inputs[0].value.trim() ? parseInt(inputs[0].value, 10) : null,
            wiederholungen: inputs[1].value.trim() ? parseInt(inputs[1].value, 10) : null,
            gewicht: inputs[2].value.trim() || "-",
            hilfsmittel: inputs[3].value.trim() || "-",
            pause: inputs[4].value.trim() || "-",
            haeufigkeit: inputs[5].value.trim() || "-",
            sortOrder: idx + 1
          };
        })
        .filter(Boolean);

      const { error: delError } = await sb
        .from("patient_plans")
        .delete()
        .eq("patient_id", targetId);

      if (delError) {
        console.error("Fehler beim Löschen des alten Plans:", delError);
        showInfoMessage(`Fehler beim Speichern: ${delError.message}`);
        return;
      }

      if (newPlan.length > 0) {
        const dbRows = newPlan.map(ex => ({
          patient_id: targetId,
          uebung_id: ex.uebungId,
          sort_order: ex.sortOrder,
          saetze: ex.saetze,
          wiederholungen: ex.wiederholungen,
          gewicht: ex.gewicht,
          hilfsmittel: ex.hilfsmittel,
          pause: ex.pause,
          haeufigkeit: ex.haeufigkeit
        }));

        const { error: insError } = await sb
          .from("patient_plans")
          .insert(dbRows);

        if (insError) {
          console.error("Fehler beim Speichern des neuen Plans:", insError);
          showInfoMessage(`Fehler beim Speichern: ${insError.message}`);
          return;
        }
      }

      patient.uebungsplan = newPlan;
      closeAllModals();
      selectPatient(targetId);
      showInfoMessage(`Übungsplan für ${patient.vorname} ${patient.nachname} gespeichert.`);
    });
  }

  // Übungszeile hinzufügen (PDF)
  const btnAddPdfRow = document.getElementById("btnAddPdfExerciseRow");
  if (btnAddPdfRow) {
    btnAddPdfRow.addEventListener("click", () => {
      createExerciseBuilderRow(document.getElementById("pdfBuilderList"));
    });
  }

  // PDF generieren
  const formCreatePdf = document.getElementById("formCreatePdf");
  if (formCreatePdf) {
    formCreatePdf.addEventListener("submit", (e) => {
      e.preventDefault();
      const patientName = document.getElementById("pdfPatientName")?.value.trim() || "";
      const rawDate = document.getElementById("pdfDate")?.value || "";
      const dateText = rawDate
        ? rawDate.split("-").reverse().join(".")
        : new Date().toLocaleDateString("de-AT");
      const note = document.getElementById("pdfNote")?.value.trim() || "";

      const rows = document.querySelectorAll("#pdfBuilderList .exercise-builder-row");
      const exercises = Array.from(rows)
        .map(row => {
          const uebungId = row.querySelector(".ex-id-input")?.value || "";
          if (!uebungId) return null;
          const inputs = row.querySelectorAll(".ex-dosage-input");
          return {
            uebungId,
            saetze: inputs[0].value.trim() ? parseInt(inputs[0].value, 10) : null,
            wiederholungen: inputs[1].value.trim() ? parseInt(inputs[1].value, 10) : null,
            gewicht: inputs[2].value.trim() || "-",
            hilfsmittel: inputs[3].value.trim() || "-",
            pause: inputs[4].value.trim() || "-",
            haeufigkeit: inputs[5].value.trim() || "-"
          };
        })
        .filter(Boolean);

      closeAllModals();
      showInfoMessage("PDF wird vorbereitet …");
      generateExercisePlanPdf({ patientName, dateText, exercises, note });
    });
  }

  // PDF-Download für registrierte Patienten
  const btnDownloadCurrentPdf = document.getElementById("btnDownloadCurrentPdf");
  if (btnDownloadCurrentPdf) {
    btnDownloadCurrentPdf.addEventListener("click", () => {
      const patient = patients.find(p => p.id === selectedPatientId);
      if (!patient) return;

      const exercises = Array.isArray(patient.uebungsplan) ? patient.uebungsplan : [];
      if (exercises.length === 0) {
        showInfoMessage("Diese:r Patient:in hat noch keine Übungen im Plan.");
        return;
      }

      showInfoMessage("PDF wird vorbereitet …");
      generateExercisePlanPdf({
        patientName: `${patient.vorname} ${patient.nachname}`,
        dateText: new Date().toLocaleDateString("de-AT"),
        exercises,
        note: ""
      });
    });
  }
}

initEventListeners();
loadData();