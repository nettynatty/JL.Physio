let exerciseDetailsMap = {};
let patients = [];
let selectedPatientId = null;

const patientListEl = document.getElementById("patientList");
const patientCountEl = document.getElementById("patientCountMeta");
const searchInputEl = document.getElementById("patientSearchInput");
const globalSearchEl = document.getElementById("globalSearchInput");
const infoMessageEl = document.getElementById("info-message");

// Daten aus der JSON laden (Beta)
async function loadData() {
  try {
    const [patientsRes, exercisesRes] = await Promise.all([
      fetch("fiktive_patienten.json"),
      fetch("uebungen.json").catch(() => null)
    ]);

    if (!patientsRes.ok) {
      throw new Error(`fiktive_patienten.json konnte nicht geladen werden (${patientsRes.status})`);
    }

    const patientsData = await patientsRes.json();
    patients = Array.isArray(patientsData) ? patientsData : [];

    if (exercisesRes && exercisesRes.ok) {
      const exercisesData = await exercisesRes.json();
      const list = Array.isArray(exercisesData)
        ? exercisesData
        : (exercisesData.uebungen || []);

      list.forEach(item => {
        if (item.id) {
          exerciseDetailsMap[item.id] = item;
        }
      });
    }

    if (patients.length > 0) {
      selectPatient(patients[0].id);
    } else {
      renderPatientList();
    }
    updateNextPatientId();

    // URL-Parameter von der Startseite auswerten, sobald die Daten geladen sind
    handlePatientUrlParams();
  } catch (error) {
    console.error("Fehler beim Laden der JSON-Daten:", error);
    if (patientCountEl) patientCountEl.textContent = "Fehler beim Laden";
    if (patientListEl) {
      patientListEl.innerHTML = `<li class="patient-list-empty">fiktive_patienten.json konnte nicht geladen werden. Bitte Pfad prüfen.</li>`;
    }
  }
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
    npIdInput.value = `pat-${patients.length + 1}`;
  }
}

// Patienten-Liste & Patientenakte rendern
function renderPatientList(filter = "") {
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
        <span class="patient-name"><strong>${patient.nachname.toUpperCase()}</strong> ${patient.vorname}</span>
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
  document.getElementById("detailBirthdate").textContent = patient.geburtsdatum || "–";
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
        <td><strong>${getExerciseLabel(ex.uebungId)}</strong></td>
        <td>${ex.saetze} × ${ex.wiederholungen} Wiederholungen</td>
        <td>${gewichtText}</td>
        <td>${hilfsmittelText}</td>
        <td>${ex.pause || "–"}</td>
        <td><span class="frequency-pill">${ex.haeufigkeit || "–"}</span></td>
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
  document.getElementById("detailBirthdate").textContent = "–";
  document.getElementById("detailEmail").textContent = "–";

  const planMeta = document.getElementById("detailPlanSubtitle");
  if (planMeta) planMeta.textContent = "0 Übungen zugewiesen";

  document.getElementById("detailPlanTableBody").innerHTML = "";
  document.getElementById("planTableContainer").hidden = true;
  document.getElementById("emptyPlanState").hidden = false;

  renderPatientList(searchInputEl ? searchInputEl.value : "");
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

  const optionsHtml = getAvailableExerciseEntries()
    .map(([id, name]) => `<option value="${id}" ${data.uebungId === id ? "selected" : ""}>${name}</option>`)
    .join("");

  row.innerHTML = `
    <select aria-label="Übung">${optionsHtml}</select>
    <input type="number" min="1" placeholder="Sätze" value="${data.saetze ?? 3}" aria-label="Sätze" />
    <input type="number" min="1" placeholder="Wiederholungen" value="${data.wiederholungen ?? 10}" aria-label="Wiederholungen" />
    <input type="text" placeholder="z. B. 2 kg oder -" value="${data.gewicht ?? "-"}" aria-label="Gewicht" />
    <input type="text" placeholder="z. B. Stepper oder -" value="${data.hilfsmittel ?? "-"}" aria-label="Hilfsmittel" />
    <input type="text" placeholder="z. B. 60 s" value="${data.pause ?? "60 s"}" aria-label="Pause" />
    <input type="text" placeholder="Häufigkeit" value="${data.haeufigkeit ?? "Jeden 2. Tag"}" aria-label="Häufigkeit" />
    <button type="button" class="btn-remove-row" title="Übung entfernen" aria-label="Übung entfernen">
      <i class="fa-solid fa-trash-can"></i>
    </button>
  `;

  row.querySelector(".btn-remove-row").addEventListener("click", () => row.remove());
  container.appendChild(row);
}

function populatePlanModal() {
  const select = document.getElementById("planPatientSelect");
  if (!select) return;

  select.innerHTML = patients
    .map(p => `<option value="${p.id}" ${p.id === selectedPatientId ? "selected" : ""}>${p.nachname.toUpperCase()} ${p.vorname}</option>`)
    .join("");

  const rowsContainer = document.getElementById("planBuilderList");
  if (!rowsContainer) return;

  rowsContainer.innerHTML = "";
  const current = patients.find(p => p.id === selectedPatientId);
  if (current && Array.isArray(current.uebungsplan) && current.uebungsplan.length > 0) {
    current.uebungsplan.forEach(ex => createExerciseBuilderRow(rowsContainer, ex));
  } else {
    createExerciseBuilderRow(rowsContainer);
  }
}

function populateEditPatientModal() {
  const current = patients.find(p => p.id === selectedPatientId);
  if (!current) return;
  document.getElementById("epFirstName").value = current.vorname || "";
  document.getElementById("epLastName").value = current.nachname || "";
  document.getElementById("epBirthdate").value = current.geburtsdatum !== "–" ? current.geburtsdatum : "";
  document.getElementById("epEmail").value = current.email !== "–" ? current.email : "";
}

function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;

  if (modalId === "modalNewPatient") updateNextPatientId();
  if (modalId === "modalCreatePlan") populatePlanModal();
  if (modalId === "modalEditPatient") populateEditPatientModal();
  if (modalId === "modalCreatePdf") {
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
  document.body.style.overflow = "";
}

// PDF-Erstellung
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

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

  // Lösch-Dialog & Ausführung (Patienten oder Übungsplan löschen)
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
    btnConfirmDeleteExecute.addEventListener("click", () => {
      if (typeof pendingDeleteAction === "function") {
        pendingDeleteAction();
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
        onConfirm: () => {
          const deletedName = `${patient.vorname} ${patient.nachname}`;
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
        onConfirm: () => {
          patient.uebungsplan = [];
          selectPatient(patient.id);
          showInfoMessage(`Übungsplan von ${patient.vorname} ${patient.nachname} wurde gelöscht.`);
        }
      });
    });
  }

  // Patient anlegen & Registrierungslink aussenden
  const formNewPatient = document.getElementById("formNewPatient");
  if (formNewPatient) {
    formNewPatient.addEventListener("submit", (e) => {
      e.preventDefault();
      const vorname = document.getElementById("npFirstName").value.trim();
      const nachname = document.getElementById("npLastName").value.trim();
      const email = document.getElementById("npEmail").value.trim();
      const rawDate = document.getElementById("npBirthdate").value;
      const geburtsdatum = rawDate ? rawDate.split("-").reverse().join(".") : "–";
      const newId = document.getElementById("npId")?.value || `pat-${patients.length + 1}`;

      patients.push({
        id: newId,
        vorname,
        nachname,
        geburtsdatum,
        email,
        registrierungStatus: "Einladung gesendet",
        uebungsplan: []
      });

      e.target.reset();
      updateNextPatientId();
      closeAllModals();
      selectPatient(newId);
      showInfoMessage(`Registrierungslink wurde an ${email} gesendet.`);
    });
  }

  // Patientendaten bearbeiten
  const formEditPatient = document.getElementById("formEditPatient");
  if (formEditPatient) {
    formEditPatient.addEventListener("submit", (e) => {
      e.preventDefault();
      const current = patients.find(p => p.id === selectedPatientId);
      if (!current) return;

      current.vorname = document.getElementById("epFirstName").value.trim() || current.vorname;
      current.nachname = document.getElementById("epLastName").value.trim() || current.nachname;
      current.geburtsdatum = document.getElementById("epBirthdate").value.trim() || "–";
      current.email = document.getElementById("epEmail").value.trim() || "–";

      closeAllModals();
      selectPatient(current.id);
      showInfoMessage(`Daten von ${current.vorname} ${current.nachname} aktualisiert.`);
    });
  }

  // Übungszeile hinzufügen
  const btnAddPlanRow = document.getElementById("btnAddPlanExerciseRow");
  if (btnAddPlanRow) {
    btnAddPlanRow.addEventListener("click", () => {
      createExerciseBuilderRow(document.getElementById("planBuilderList"));
    });
  }

  // PatientenWechsel im Modal
  const planPatientSelect = document.getElementById("planPatientSelect");
  if (planPatientSelect) {
    planPatientSelect.addEventListener("change", (e) => {
      selectedPatientId = e.target.value;
      populatePlanModal();
    });
  }

  // Übungsplan speichern
  const formCreatePlan = document.getElementById("formCreatePlan");
  if (formCreatePlan) {
    formCreatePlan.addEventListener("submit", (e) => {
      e.preventDefault();
      const targetId = document.getElementById("planPatientSelect").value;
      const patient = patients.find(p => p.id === targetId);
      if (!patient) return;

      const rows = document.querySelectorAll("#planBuilderList .exercise-builder-row");
      patient.uebungsplan = Array.from(rows).map(row => {
        const inputs = row.querySelectorAll("input");
        return {
          uebungId: row.querySelector("select").value,
          saetze: parseInt(inputs[0].value, 10) || 3,
          wiederholungen: parseInt(inputs[1].value, 10) || 10,
          gewicht: inputs[2].value.trim() || "-",
          hilfsmittel: inputs[3].value.trim() || "-",
          pause: inputs[4].value.trim() || "60 s",
          haeufigkeit: inputs[5].value.trim() || "Jeden 2. Tag",
          erledigtHeute: false
        };
      });

      closeAllModals();
      selectPatient(targetId);
      showInfoMessage(`Übungsplan für ${patient.vorname} ${patient.nachname} gespeichert.`);
    });
  }

  // Übungszeile hinzufügen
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
      const exercises = Array.from(rows).map(row => {
        const inputs = row.querySelectorAll("input");
        return {
          uebungId: row.querySelector("select").value,
          saetze: parseInt(inputs[0].value, 10) || 3,
          wiederholungen: parseInt(inputs[1].value, 10) || 10,
          gewicht: inputs[2].value.trim() || "-",
          hilfsmittel: inputs[3].value.trim() || "-",
          pause: inputs[4].value.trim() || "60 s",
          haeufigkeit: inputs[5].value.trim() || "Jeden 2. Tag"
        };
      });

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