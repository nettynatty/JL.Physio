let exercises = [];
let activeRegion = "Alle";
let searchQuery = "";
let selectedExerciseId = null;

let uploadedStartImg = "";
let uploadedExecImg = "";
let uploadedStartBlob = null;
let uploadedExecBlob = null;

const gridEl = document.getElementById("exerciseGrid");
const countMetaEl = document.getElementById("catalogCountMeta");
const catalogSearchInput = document.getElementById("catalogSearchInput");
const regionFilterBar = document.getElementById("regionFilterBar");
const mainRegionSelector = document.getElementById("mainRegionSelector");
const exactRegionSelector = document.getElementById("exactRegionSelector");
const infoMessageEl = document.getElementById("infoMessage");

function showInfoMessage(msg) {
  if (!infoMessageEl) return;
  infoMessageEl.textContent = msg;
  infoMessageEl.classList.add("show");
  setTimeout(() => infoMessageEl.classList.remove("show"), 3200);
}

function openModal(id) {
  document.getElementById(id).classList.add("open");
}

function closeModal(id) {
  document.getElementById(id).classList.remove("open");
}

document.querySelectorAll("[data-close-modal]").forEach((btn) => {
  btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
});

document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) backdrop.classList.remove("open");
  });
});

// Bild rendern (inkl. Font-Awesome-Fallback)
function renderMediaHtml(src, altText) {
  if (!src) {
    return `<div class="media-placeholder-icon" aria-label="Kein Bild hinterlegt"><i class="fa-regular fa-image"></i></div>`;
  }
  return `
    <img src="${src}" alt="${altText}"
        onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
    <div class="media-placeholder-icon" style="display:none;" aria-label="Bild nicht gefunden">
      <i class="fa-regular fa-image"></i>
    </div>
  `;
}

// Tags aus Übung ermitteln
function getExerciseTags(ex) {
  if (Array.isArray(ex.tags) && ex.tags.length > 0) {
    return ex.tags;
  }
  const exactList = Array.isArray(ex.genaueRegion)
    ? ex.genaueRegion
    : typeof ex.genaueRegion === "string" && ex.genaueRegion.trim()
      ? ex.genaueRegion.split(",").map((s) => s.trim())
      : [];
  return Array.from(new Set([ex.uebergeordneteRegion, ...exactList].filter(Boolean)));
}

// Übungen aus JSON laden (BETA)
async function loadExercisesFromJson() {
  try {
    const response = await fetch("uebungen.json");
    if (!response.ok) throw new Error(`HTTP-Fehler: ${response.status}`);
    exercises = await response.json();

    // URL-Parameter von der Startseite auswerten, sobald die Übungen geladen sind
    const catalogParams = new URLSearchParams(window.location.search);

    if (catalogParams.get("action") === "neue-uebung") {
      openFormModal(null);
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    const catalogSearchQuery = catalogParams.get("search");
    if (catalogSearchQuery) {
      searchQuery = catalogSearchQuery;
      if (catalogSearchInput) {
        catalogSearchInput.value = catalogSearchQuery;
      }
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    renderCatalog();
  } catch (error) {
    console.error("Fehler beim Laden von uebungen.json:", error);
    countMetaEl.textContent = "Fehler beim Laden";
    gridEl.innerHTML = `
      <div class="catalog-empty-state">
        <i class="fa-solid fa-circle-exclamation"></i>
        <p>Die Datei <strong>uebungen.json</strong> konnte nicht geladen werden. Bitte stelle sicher, dass die Seite über einen lokalen Server (z. B. Live Server) geöffnet wird.</p>
      </div>
    `;
  }
}

// Katalog rendern
function renderCatalog() {
  const filtered = exercises
    .filter((ex) => {
      const tagList = getExerciseTags(ex);

      const matchesRegion =
        activeRegion === "Alle" ||
        tagList.some((tag) => tag.toLowerCase() === activeRegion.toLowerCase());

      const haystack = [ex.name, ...tagList].join(" ").toLowerCase();
      const matchesSearch = haystack.includes(searchQuery.toLowerCase());

      return matchesRegion && matchesSearch;
    })
    .sort((a, b) =>
      a.name.localeCompare(b.name, "de", { sensitivity: "base" })
    );

  countMetaEl.textContent = `${filtered.length} von ${exercises.length} angezeigt`;

  if (filtered.length === 0) {
    gridEl.innerHTML = `
      <div class="catalog-empty-state">
        <i class="fa-solid fa-dumbbell"></i>
        <p>Keine Übungen für deine aktuelle Auswahl gefunden.</p>
      </div>
    `;
    return;
  }

  gridEl.innerHTML = filtered
    .map((ex) => {
      const tagsHtml = getExerciseTags(ex)
        .map((t) => `<span class="tag-pill">${t}</span>`)
        .join("");

      return `
        <article class="exercise-card">
          <div class="exercise-card-media">
            ${renderMediaHtml(ex.bildAusfuehrung, `${ex.name} – Ausführung`)}
          </div>
          <div class="exercise-card-body">
            <h3 class="exercise-card-title">${ex.name}</h3>
            <div class="exercise-card-tags">
              <i class="fa-solid fa-tag" aria-hidden="true"></i>
              <div class="tag-pill-group">
                ${tagsHtml}
              </div>
            </div>
            <div class="exercise-card-footer">
              <button type="button" class="btn btn-secondary btn-sm" onclick="openDetailModal('${ex.id}')">
                Details <i class="fa-solid fa-arrow-right"></i>
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

// Suche und Filter
catalogSearchInput.addEventListener("input", (e) => {
  searchQuery = e.target.value.trim();
  renderCatalog();
});

regionFilterBar.addEventListener("click", (e) => {
  const pill = e.target.closest(".filter-pill");
  if (!pill) return;
  document.querySelectorAll(".filter-pill").forEach((p) => p.classList.remove("active"));
  pill.classList.add("active");
  activeRegion = pill.dataset.region;
  renderCatalog();
});

// Einzelauswahl
if (mainRegionSelector) {
  mainRegionSelector.addEventListener("click", (e) => {
    const pill = e.target.closest(".select-pill");
    if (!pill) return;
    mainRegionSelector.querySelectorAll(".select-pill").forEach((btn) => {
      btn.classList.remove("selected");
    });
    pill.classList.add("selected");
  });
}

function getSelectedMainRegion() {
  if (!mainRegionSelector) return "";
  const active = mainRegionSelector.querySelector(".select-pill.selected");
  return active ? active.dataset.region : "";
}

function setSelectedMainRegion(regionValue) {
  if (!mainRegionSelector) return;
  const target = regionValue || "Untere Extremität";
  mainRegionSelector.querySelectorAll(".select-pill").forEach((btn) => {
    btn.classList.toggle("selected", btn.dataset.region === target);
  });
}

// Mehrfachauswahl
if (exactRegionSelector) {
  exactRegionSelector.addEventListener("click", (e) => {
    const pill = e.target.closest(".select-pill");
    if (!pill) return;
    pill.classList.toggle("selected");
  });
}

function getSelectedExactRegions() {
  if (!exactRegionSelector) return [];
  return Array.from(exactRegionSelector.querySelectorAll(".select-pill.selected")).map(
    (btn) => btn.dataset.tag
  );
}

function setSelectedExactRegions(exercise) {
  if (!exactRegionSelector) return;
  const activeTags = new Set();

  if (exercise) {
    if (Array.isArray(exercise.genaueRegion)) {
      exercise.genaueRegion.forEach((r) => activeTags.add(r));
    } else if (typeof exercise.genaueRegion === "string" && exercise.genaueRegion.trim()) {
      exercise.genaueRegion.split(",").forEach((r) => activeTags.add(r.trim()));
    }

    if (Array.isArray(exercise.tags)) {
      exercise.tags.forEach((t) => {
        if (t !== exercise.uebergeordneteRegion) activeTags.add(t);
      });
    }
  }

  exactRegionSelector.querySelectorAll(".select-pill").forEach((btn) => {
    btn.classList.toggle("selected", activeTags.has(btn.dataset.tag));
  });
}

// Detail Modal
function openDetailModal(id) {
  const ex = exercises.find((item) => item.id === id);
  if (!ex) return;

  selectedExerciseId = ex.id;
  const exactDisplay = Array.isArray(ex.genaueRegion)
    ? ex.genaueRegion.join(", ")
    : ex.genaueRegion;

  document.getElementById("detailModalCategory").textContent = [
    ex.uebergeordneteRegion,
    exactDisplay
  ]
    .filter(Boolean)
    .join(" • ");
  document.getElementById("detailModalTitle").textContent = ex.name;

  document.getElementById("detailStartMediaBox").innerHTML = renderMediaHtml(
    ex.bildStart,
    `${ex.name} – Startposition`
  );
  document.getElementById("detailExecMediaBox").innerHTML = renderMediaHtml(
    ex.bildAusfuehrung,
    `${ex.name} – Ausführung`
  );

  const renderBullets = (elId, items) => {
    const el = document.getElementById(elId);
    el.innerHTML =
      items && items.length
        ? items.map((line) => `<li>${line}</li>`).join("")
        : "<li>Keine Angaben hinterlegt.</li>";
  };

  renderBullets("detailStartList", ex.startposition);
  renderBullets("detailExecList", ex.ausfuehrung);
  renderBullets("detailCautionList", ex.zuBeachten);

  const gtkBlock = document.getElementById("detailGoodToKnowBlock");
  if (ex.gutZuWissen && ex.gutZuWissen.length > 0) {
    renderBullets("detailGoodToKnowList", ex.gutZuWissen);
    gtkBlock.hidden = false;
  } else {
    gtkBlock.hidden = true;
  }

  document.getElementById("detailTagsContainer").innerHTML = getExerciseTags(ex)
    .map((t) => `<span class="tag-pill">${t}</span>`)
    .join("");

  openModal("detailModal");
}

// Modal für Übungserstellung/-bearbeitung
function openFormModal(exerciseToEdit = null) {
  const form = document.getElementById("exerciseForm");
  form.reset();

  uploadedStartBlob = null;
  uploadedExecBlob = null;

  const startWrap = document.getElementById("startPreviewWrap");
  const startImg = document.getElementById("exStartImagePreview");

  const execWrap = document.getElementById("execPreviewWrap");
  const execImg = document.getElementById("exExecImagePreview");

  if (exerciseToEdit) {
    document.getElementById("formModalTitle").textContent = "Übung bearbeiten";
    document.getElementById("editExerciseId").value = exerciseToEdit.id;
    document.getElementById("exName").value = exerciseToEdit.name;
    setSelectedMainRegion(exerciseToEdit.uebergeordneteRegion);
    setSelectedExactRegions(exerciseToEdit);
    document.getElementById("exStart").value = (exerciseToEdit.startposition || []).join("\n");
    document.getElementById("exExecution").value = (exerciseToEdit.ausfuehrung || []).join("\n");
    document.getElementById("exCaution").value = (exerciseToEdit.zuBeachten || []).join("\n");
    document.getElementById("exGoodToKnow").value = (exerciseToEdit.gutZuWissen || []).join("\n");

    uploadedStartImg = exerciseToEdit.bildStart || "";
    if (uploadedStartImg) {
      startImg.onerror = () => startWrap.classList.remove("has-image");
      startImg.onload = () => startWrap.classList.add("has-image");
      startImg.src = uploadedStartImg;
    } else {
      startWrap.classList.remove("has-image");
    }

    uploadedExecImg = exerciseToEdit.bildAusfuehrung || "";
    if (uploadedExecImg) {
      execImg.onerror = () => execWrap.classList.remove("has-image");
      execImg.onload = () => execWrap.classList.add("has-image");
      execImg.src = uploadedExecImg;
    } else {
      execWrap.classList.remove("has-image");
    }
  } else {
    document.getElementById("formModalTitle").textContent = "Neue Übung anlegen";
    document.getElementById("editExerciseId").value = "";
    setSelectedMainRegion("Untere Extremität");
    setSelectedExactRegions(null);
    uploadedStartImg = "";
    uploadedExecImg = "";
    startWrap.classList.remove("has-image");
    execWrap.classList.remove("has-image");
  }

  openModal("formModal");
}

document.getElementById("btnOpenNewExercise").addEventListener("click", () => openFormModal(null));

document.getElementById("btnTriggerEdit").addEventListener("click", () => {
  const ex = exercises.find((item) => item.id === selectedExerciseId);
  if (!ex) return;
  closeModal("detailModal");
  openFormModal(ex);
});

// Bildkomprimierung
function compressImage(file, maxDimension = 900, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        let { width, height } = img;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        const mimeType = "image/webp";
        const dataUrl = canvas.toDataURL(mimeType, quality);

        canvas.toBlob(
          (blob) => resolve({ dataUrl, blob, width, height }),
          mimeType,
          quality
        );
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// Handler Bild Upload
function bindImageInput(btnId, inputId, previewImgId, previewWrapId, isStart) {
  document.getElementById(btnId).addEventListener("click", () => {
    document.getElementById(inputId).click();
  });

  document.getElementById(inputId).addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      const { dataUrl, blob } = await compressImage(file, 900, 0.8);

      if (isStart) {
        uploadedStartImg = dataUrl;
        uploadedStartBlob = blob;
      } else {
        uploadedExecImg = dataUrl;
        uploadedExecBlob = blob;
      }

      document.getElementById(previewImgId).src = dataUrl;
      document.getElementById(previewWrapId).classList.add("has-image");
    } catch (err) {
      console.error("Fehler bei der Bildkomprimierung:", err);
      showInfoMessage("Das Bild konnte nicht verarbeitet werden.");
    }
  });
}

bindImageInput("btnSelectStartImage", "exStartImageFile", "exStartImagePreview", "startPreviewWrap", true);
bindImageInput("btnSelectExecImage", "exExecImageFile", "exExecImagePreview", "execPreviewWrap", false);

function linesToArray(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

// Speichern
document.getElementById("exerciseForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const editId = document.getElementById("editExerciseId").value;
  const mainReg = getSelectedMainRegion();
  const selectedExact = getSelectedExactRegions();

  if (!mainReg) {
    showInfoMessage("Bitte wähle eine übergeordnete Körperregion aus.");
    return;
  }

  if (selectedExact.length === 0) {
    showInfoMessage("Bitte wähle mindestens eine genaue Körperregion aus.");
    return;
  }

  const generatedTags = Array.from(new Set([mainReg, ...selectedExact]));

  const exerciseData = {
    id: editId || `uebung-${exercises.length + 1}`,
    name: document.getElementById("exName").value.trim(),
    uebergeordneteRegion: mainReg,
    genaueRegion: selectedExact.length === 1 ? selectedExact[0] : selectedExact,
    tags: generatedTags,
    bildStart: uploadedStartImg,
    bildAusfuehrung: uploadedExecImg,
    startposition: linesToArray(document.getElementById("exStart").value),
    ausfuehrung: linesToArray(document.getElementById("exExecution").value),
    zuBeachten: linesToArray(document.getElementById("exCaution").value),
    gutZuWissen: linesToArray(document.getElementById("exGoodToKnow").value)
  };

  if (editId) {
    const idx = exercises.findIndex((item) => item.id === editId);
    if (idx !== -1) exercises[idx] = exerciseData;
    showInfoMessage(`„${exerciseData.name}“ wurde aktualisiert.`);
  } else {
    exercises.push(exerciseData);
    showInfoMessage(`„${exerciseData.name}“ wurde zum Katalog hinzugefügt.`);
  }

  closeModal("formModal");
  renderCatalog();
});

// Löschen
document.getElementById("btnTriggerDelete").addEventListener("click", () => {
  const ex = exercises.find((item) => item.id === selectedExerciseId);
  if (!ex) return;
  document.getElementById("deleteModalText").textContent =
    `Möchtest du „${ex.name}“ wirklich unwiderruflich aus dem Übungskatalog entfernen?`;
  closeModal("detailModal");
  openModal("deleteConfirmModal");
});

document.getElementById("btnConfirmDelete").addEventListener("click", () => {
  const ex = exercises.find((item) => item.id === selectedExerciseId);
  exercises = exercises.filter((item) => item.id !== selectedExerciseId);
  closeModal("deleteConfirmModal");
  renderCatalog();
  if (ex) showInfoMessage(`„${ex.name}“ wurde gelöscht.`);
});

// Initial aus uebungen.json laden
loadExercisesFromJson();