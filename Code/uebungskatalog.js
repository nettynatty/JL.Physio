const STORAGE_BUCKET = "exercise-images";

let exercises = [];
let activeRegion = "Alle";
let searchQuery = "";
let selectedExerciseId = null;

let uploadedStartImg = "";
let uploadedExecImg = "";
let uploadedStartBlob = null;
let uploadedExecBlob = null;

const exercisesSectionEl = document.getElementById("exercisesSection");
const gridEl = document.getElementById("exerciseGrid");
const countMetaEl = document.getElementById("catalogCountMeta");
const catalogSearchInput = document.getElementById("catalogSearchInput");
const regionFilterBar = document.getElementById("regionFilterBar");
const mainRegionSelector = document.getElementById("mainRegionSelector");
const exactRegionSelector = document.getElementById("exactRegionSelector");
const infoMessageEl = document.getElementById("infoMessage");

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showInfoMessage(msg) {
  if (!infoMessageEl) return;
  infoMessageEl.textContent = msg;
  infoMessageEl.classList.add("show");
  clearTimeout(infoMessageEl._timer);
  infoMessageEl._timer = setTimeout(() => infoMessageEl.classList.remove("show"), 3200);
}

function openModal(id) {
  document.getElementById(id).classList.add("open");
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove("open");
  document.querySelectorAll(".combobox-dropdown").forEach((d) => { d.hidden = true; });
}

document.querySelectorAll("[data-close-modal]").forEach((btn) => {
  btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
});

document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) {
      backdrop.classList.remove("open");
      document.querySelectorAll(".combobox-dropdown").forEach((d) => { d.hidden = true; });
    }
  });
});

// Wiederverwendbare suchbare Combobox (identisch zur Patientenverwaltung)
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
    const items = getItems().filter((item) =>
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

    items.forEach((item) => {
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

// Bereinigung
function normalizeRegionTag(tag) {
  if (!tag) return "";
  const cleaned = String(tag).replace(/\s*\(.*?\)\s*/g, "").trim();
  const lower = cleaned.toLowerCase();

  if (lower === "spg") return "Sprunggelenk";
  if (lower === "kg") return "Kniegelenk";
  if (lower === "hg") return "Hüftgelenk";
  if (lower === "lws") return "LWS";
  if (lower === "bws") return "BWS";
  if (lower === "hws") return "HWS";

  return cleaned;
}

function normalizeTagList(val) {
  const arr = Array.isArray(val)
    ? val
    : typeof val === "string" && val.trim()
      ? val.split(",")
      : [];
  return Array.from(new Set(arr.map(normalizeRegionTag).filter(Boolean)));
}

// Tags aus Übung ermitteln
function getExerciseTags(ex) {
  const rawTags =
    Array.isArray(ex.tags) && ex.tags.length > 0
      ? ex.tags
      : [
          ex.uebergeordneteRegion,
          ...(Array.isArray(ex.genaueRegion) ? ex.genaueRegion : [ex.genaueRegion])
        ];
  return normalizeTagList(rawTags);
}

// Bild rendern
function renderMediaHtml(src, altText) {
  if (!src) {
    return `<div class="media-placeholder-icon" aria-label="Kein Bild hinterlegt"><i class="fa-regular fa-image"></i></div>`;
  }
  return `
    <img src="${src}" alt="${escapeHtml(altText)}"
        onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
    <div class="media-placeholder-icon" style="display:none;" aria-label="Bild nicht gefunden">
      <i class="fa-regular fa-image"></i>
    </div>
  `;
}

// Übungen laden
async function loadExercisesFromSupabase() {
  try {
    const auth = await requireAuth(["therapist_full", "admin"]);
    if (!auth) return;

    const { data, error } = await sb
      .from("exercises")
      .select("*")
      .order("name", { ascending: true });

    if (error) throw error;

    exercises = (data || []).map((item) => ({
      id: item.id,
      name: item.name || "",
      uebergeordneteRegion: normalizeRegionTag(item.uebergeordnete_region || ""),
      genaueRegion: normalizeTagList(item.genaue_region),
      tags: normalizeTagList(item.tags),
      bildStart: item.bild_start || "",
      bildAusfuehrung: item.bild_ausfuehrung || "",
      startposition: Array.isArray(item.startposition)
        ? item.startposition
        : linesToArray(item.startposition || ""),
      ausfuehrung: Array.isArray(item.ausfuehrung)
        ? item.ausfuehrung
        : linesToArray(item.ausfuehrung || ""),
      zuBeachten: Array.isArray(item.zu_beachten)
        ? item.zu_beachten
        : linesToArray(item.zu_beachten || ""),
      gutZuWissen: Array.isArray(item.gut_zu_wissen)
        ? item.gut_zu_wissen
        : linesToArray(item.gut_zu_wissen || "")
    }));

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
    console.error("Fehler beim Laden aus Supabase:", error);
    if (countMetaEl) countMetaEl.textContent = "Fehler beim Laden";
    if (gridEl) {
      gridEl.innerHTML = `
        <div class="catalog-empty-state">
          <i class="fa-solid fa-circle-exclamation"></i>
          <p>Die Übungen konnten nicht aus Supabase geladen werden. Bitte Konsole (F12) prüfen.</p>
        </div>
      `;
    }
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
        .map((t) => `<span class="tag-pill">${escapeHtml(t)}</span>`)
        .join("");

      return `
        <article class="exercise-card">
          <div class="exercise-card-media">
            ${renderMediaHtml(ex.bildAusfuehrung, `${ex.name} – Ausführung`)}
          </div>
          <div class="exercise-card-body">
            <h3 class="exercise-card-title">${escapeHtml(ex.name)}</h3>
            <div class="exercise-card-tags">
              <i class="fa-solid fa-tag" aria-hidden="true"></i>
              <div class="tag-pill-group">
                ${tagsHtml}
              </div>
            </div>
            <div class="exercise-card-footer">
              <button type="button" class="btn btn-secondary btn-sm" onclick="openDetailModal('${escapeHtml(ex.id)}')">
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

// Einzelauswahl (Übergeordnete Region)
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

// Mehrfachauswahl (Genaue Regionen)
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
    normalizeTagList(exercise.genaueRegion).forEach((r) => activeTags.add(r));
    normalizeTagList(exercise.tags).forEach((t) => {
      if (t !== exercise.uebergeordneteRegion) activeTags.add(t);
    });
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
        ? items.map((line) => `<li>${escapeHtml(line)}</li>`).join("")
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
    .map((t) => `<span class="tag-pill">${escapeHtml(t)}</span>`)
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
  const removeStartBtn = document.getElementById("btnRemoveStartImage");

  const execWrap = document.getElementById("execPreviewWrap");
  const execImg = document.getElementById("exExecImagePreview");
  const removeExecBtn = document.getElementById("btnRemoveExecImage");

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
      startImg.onerror = () => {
        startWrap.classList.remove("has-image");
        if (removeStartBtn) removeStartBtn.hidden = true;
      };
      startImg.onload = () => {
        startWrap.classList.add("has-image");
        if (removeStartBtn) removeStartBtn.hidden = false;
      };
      startImg.src = uploadedStartImg;
    } else {
      startImg.src = "";
      startWrap.classList.remove("has-image");
      if (removeStartBtn) removeStartBtn.hidden = true;
    }

    uploadedExecImg = exerciseToEdit.bildAusfuehrung || "";
    if (uploadedExecImg) {
      execImg.onerror = () => {
        execWrap.classList.remove("has-image");
        if (removeExecBtn) removeExecBtn.hidden = true;
      };
      execImg.onload = () => {
        execWrap.classList.add("has-image");
        if (removeExecBtn) removeExecBtn.hidden = false;
      };
      execImg.src = uploadedExecImg;
    } else {
      execImg.src = "";
      execWrap.classList.remove("has-image");
      if (removeExecBtn) removeExecBtn.hidden = true;
    }
  } else {
    document.getElementById("formModalTitle").textContent = "Neue Übung anlegen";
    document.getElementById("editExerciseId").value = "";
    setSelectedMainRegion("Untere Extremität");
    setSelectedExactRegions(null);
    uploadedStartImg = "";
    uploadedExecImg = "";
    startImg.src = "";
    execImg.src = "";
    startWrap.classList.remove("has-image");
    execWrap.classList.remove("has-image");
    if (removeStartBtn) removeStartBtn.hidden = true;
    if (removeExecBtn) removeExecBtn.hidden = true;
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

// Bild in Supabase Storage hochladen
async function uploadExerciseImageToStorage(blob, exerciseId, suffix) {
  if (!blob) return null;
  const filePath = `${exerciseId}/${suffix}.webp`;

  const { error: uploadError } = await sb.storage
    .from(STORAGE_BUCKET)
    .upload(filePath, blob, {
      contentType: "image/webp",
      upsert: true
    });

  if (uploadError) {
    throw new Error(`Storage-Upload (${suffix}): ${uploadError.message}`);
  }

  const { data } = sb.storage.from(STORAGE_BUCKET).getPublicUrl(filePath);
  return `${data.publicUrl}?v=${Date.now()}`;
}

// Handler Bild Upload & Entfernen
function bindImageInput(btnId, removeBtnId, inputId, previewImgId, previewWrapId, isStart) {
  const inputEl = document.getElementById(inputId);
  const previewImg = document.getElementById(previewImgId);
  const previewWrap = document.getElementById(previewWrapId);
  const removeBtn = document.getElementById(removeBtnId);

  document.getElementById(btnId).addEventListener("click", () => {
    inputEl.click();
  });

  inputEl.addEventListener("change", async (e) => {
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

      previewImg.src = dataUrl;
      previewWrap.classList.add("has-image");
      if (removeBtn) removeBtn.hidden = false;
    } catch (err) {
      console.error("Fehler bei der Bildkomprimierung:", err);
      showInfoMessage("Das Bild konnte nicht verarbeitet werden.");
    }
  });

  if (removeBtn) {
    removeBtn.addEventListener("click", () => {
      if (isStart) {
        uploadedStartImg = "";
        uploadedStartBlob = null;
      } else {
        uploadedExecImg = "";
        uploadedExecBlob = null;
      }
      inputEl.value = "";
      previewImg.src = "";
      previewWrap.classList.remove("has-image");
      removeBtn.hidden = true;
    });
  }
}

bindImageInput(
  "btnSelectStartImage",
  "btnRemoveStartImage",
  "exStartImageFile",
  "exStartImagePreview",
  "startPreviewWrap",
  true
);
bindImageInput(
  "btnSelectExecImage",
  "btnRemoveExecImage",
  "exExecImageFile",
  "exExecImagePreview",
  "execPreviewWrap",
  false
);

function linesToArray(text) {
  if (!text) return [];
  return String(text)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

document.getElementById("exerciseForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const submitBtn = document.getElementById("btnSaveExercise");
  const editId = document.getElementById("editExerciseId").value;
  const mainReg = normalizeRegionTag(getSelectedMainRegion());
  const selectedExact = normalizeTagList(getSelectedExactRegions());

  if (!mainReg) {
    showInfoMessage("Bitte wähle eine übergeordnete Körperregion aus.");
    return;
  }

  if (selectedExact.length === 0) {
    showInfoMessage("Bitte wähle mindestens eine genaue Körperregion aus.");
    return;
  }

  const generatedTags = Array.from(new Set([mainReg, ...selectedExact]));
  const exerciseId = editId || `uebung-${Date.now()}`;

  try {
    if (submitBtn) submitBtn.disabled = true;

    let finalStartUrl = uploadedStartImg;
    let finalExecUrl = uploadedExecImg;

    if (uploadedStartBlob) {
      finalStartUrl = await uploadExerciseImageToStorage(uploadedStartBlob, exerciseId, "start");
    }
    if (uploadedExecBlob) {
      finalExecUrl = await uploadExerciseImageToStorage(uploadedExecBlob, exerciseId, "exec");
    }

    const dbPayload = {
      id: exerciseId,
      name: document.getElementById("exName").value.trim(),
      uebergeordnete_region: mainReg,
      genaue_region: selectedExact,
      tags: generatedTags,
      bild_start: finalStartUrl || null,
      bild_ausfuehrung: finalExecUrl || null,
      startposition: linesToArray(document.getElementById("exStart").value),
      ausfuehrung: linesToArray(document.getElementById("exExecution").value),
      zu_beachten: linesToArray(document.getElementById("exCaution").value),
      gut_zu_wissen: linesToArray(document.getElementById("exGoodToKnow").value)
    };

    const { error } = editId
      ? await sb.from("exercises").update(dbPayload).eq("id", editId)
      : await sb.from("exercises").insert(dbPayload);

    if (error) throw error;

    const localObj = {
      id: dbPayload.id,
      name: dbPayload.name,
      uebergeordneteRegion: dbPayload.uebergeordnete_region,
      genaueRegion: selectedExact,
      tags: dbPayload.tags,
      bildStart: dbPayload.bild_start || "",
      bildAusfuehrung: dbPayload.bild_ausfuehrung || "",
      startposition: dbPayload.startposition,
      ausfuehrung: dbPayload.ausfuehrung,
      zuBeachten: dbPayload.zu_beachten,
      gutZuWissen: dbPayload.gut_zu_wissen
    };

    if (editId) {
      const idx = exercises.findIndex((item) => item.id === editId);
      if (idx !== -1) exercises[idx] = localObj;
      showInfoMessage(`„${localObj.name}“ wurde aktualisiert.`);
    } else {
      exercises.push(localObj);
      showInfoMessage(`„${localObj.name}“ wurde zum Katalog hinzugefügt.`);
    }

    uploadedStartBlob = null;
    uploadedExecBlob = null;
    closeModal("formModal");
    renderCatalog();
  } catch (err) {
    console.error("Fehler beim Speichern in Supabase:", err);
    showInfoMessage(`Fehler beim Speichern: ${err.message}`);
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

// Löschen (Modal öffnen)
document.getElementById("btnTriggerDelete").addEventListener("click", () => {
  const ex = exercises.find((item) => item.id === selectedExerciseId);
  if (!ex) return;
  document.getElementById("deleteModalText").textContent =
    `Möchtest du „${ex.name}“ wirklich unwiderruflich aus dem Übungskatalog entfernen?`;
  closeModal("detailModal");
  openModal("deleteConfirmModal");
});

// Endgültig löschen
document.getElementById("btnConfirmDelete").addEventListener("click", async () => {
  const ex = exercises.find((item) => item.id === selectedExerciseId);
  if (!ex) return;

  const { error } = await sb
    .from("exercises")
    .delete()
    .eq("id", ex.id);

  if (error) {
    console.error("Fehler beim Löschen in Supabase:", error);
    showInfoMessage(`Fehler beim Löschen: ${error.message}`);
    return;
  }

  exercises = exercises.filter((item) => item.id !== ex.id);
  closeModal("deleteConfirmModal");
  renderCatalog();
  showInfoMessage(`„${ex.name}“ wurde gelöscht.`);
});

// Vorlagen
let templates = [];
let templateSearchQuery = "";
let selectedTemplateId = null;

const templatesSectionEl = document.getElementById("templatesSection");
const templateGridEl = document.getElementById("templateGrid");
const templateCountMetaEl = document.getElementById("templateCountMeta");
const templateSearchInput = document.getElementById("templateSearchInput");
const tplExerciseRowsEl = document.getElementById("tplExerciseRows");

// Tab-Umschalter
document.querySelectorAll(".catalog-tab").forEach((tabBtn) => {
  tabBtn.addEventListener("click", () => {
    const target = tabBtn.dataset.tab;
    document.querySelectorAll(".catalog-tab").forEach((b) => {
      const active = b === tabBtn;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });

    const isTpl = target === "templates";
    exercisesSectionEl.hidden = isTpl;
    templatesSectionEl.hidden = !isTpl;

    if (isTpl) loadTemplatesFromSupabase();
  });
});

async function loadTemplatesFromSupabase() {
  try {
    const { data, error } = await sb
      .from("plan_templates")
      .select("*")
      .order("name", { ascending: true });

    if (error) throw error;
    templates = data || [];
    renderTemplates();
  } catch (err) {
    console.error("Fehler beim Laden der Vorlagen:", err);
    templateCountMetaEl.textContent = "Fehler beim Laden";
  }
}

function getTemplateExerciseId(item) {
  return typeof item === "string" ? item : (item.exerciseId || item.uebung_id || item.uebungId || "");
}

function renderTemplates() {
  const filtered = templates.filter((tpl) => {
    const hay = `${tpl.name || ""} ${tpl.description || ""}`.toLowerCase();
    return hay.includes(templateSearchQuery.toLowerCase());
  });

  templateCountMetaEl.textContent = `${filtered.length} von ${templates.length} Vorlagen`;

  if (filtered.length === 0) {
    templateGridEl.innerHTML = `
      <div class="catalog-empty-state">
        <i class="fa-solid fa-layer-group"></i>
        <p>Noch keine Vorlagen vorhanden.</p>
      </div>
    `;
    return;
  }

  templateGridEl.innerHTML = filtered
    .map((tpl) => {
      const exList = Array.isArray(tpl.exercises) ? tpl.exercises : [];
      const previewNames = exList
        .slice(0, 3)
        .map((e) => {
          const exId = getTemplateExerciseId(e);
          const match = exercises.find((x) => x.id === exId);
          return `<li>${escapeHtml(match ? match.name : (e.name || "Übung"))}</li>`;
        })
        .join("");

      const moreCount = exList.length > 3 ? `<li>+ ${exList.length - 3} weitere</li>` : "";

      return `
        <article class="exercise-card">
          <div class="exercise-card-body">
            <h3 class="exercise-card-title">${escapeHtml(tpl.name)}</h3>
            ${tpl.description ? `<p class="tpl-card-desc">${escapeHtml(tpl.description)}</p>` : ""}
            <ul class="clean-bullet-list tpl-card-list">
              ${previewNames}${moreCount}
            </ul>
            <div class="exercise-card-footer exercise-card-footer-between">
              <span class="tag-pill">${exList.length} ${exList.length === 1 ? "Übung" : "Übungen"}</span>
              <button type="button" class="btn btn-secondary btn-sm" onclick="openTemplateDetailModal('${escapeHtml(tpl.id)}')">
                Vorschau <i class="fa-solid fa-arrow-right"></i>
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

if (templateSearchInput) {
  templateSearchInput.addEventListener("input", (e) => {
    templateSearchQuery = e.target.value.trim();
    renderTemplates();
  });
}

function openTemplateDetailModal(id) {
  const tpl = templates.find((t) => t.id === id);
  if (!tpl) return;

  selectedTemplateId = tpl.id;
  document.getElementById("tplDetailTitle").textContent = tpl.name;
  document.getElementById("tplDetailDesc").textContent = tpl.description || "";

  const exList = Array.isArray(tpl.exercises) ? tpl.exercises : [];
  document.getElementById("tplDetailExercisesList").innerHTML = exList.length
    ? exList
        .map((item, idx) => {
          const exId = getTemplateExerciseId(item);
          const match = exercises.find((x) => x.id === exId);
          const name = match ? match.name : (item.name || "Unbekannte Übung");
          return `
            <div class="tpl-preview-item">
              <strong>${idx + 1}. ${escapeHtml(name)}</strong>
            </div>
          `;
        })
        .join("")
    : `<p>Diese Vorlage enthält noch keine Übungen.</p>`;

  openModal("templateDetailModal");
}

function addTemplateExerciseRow(data = {}) {
  const selectedId = getTemplateExerciseId(data);
  const selectedMatch = exercises.find((x) => x.id === selectedId);
  const initialLabel = selectedMatch ? selectedMatch.name : (data.name || "");

  const row = document.createElement("div");
  row.className = "tpl-exercise-row";
  row.innerHTML = `
    <div class="patient-combobox">
      <div class="combobox-input-wrap">
        <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
        <input
          type="search"
          class="tpl-ex-search-input"
          placeholder="Übung suchen …"
          value="${escapeHtml(initialLabel)}"
          autocomplete="off"
          aria-label="Übung auswählen"
        />
      </div>
      <input type="hidden" class="tpl-ex-id-input" value="${escapeHtml(selectedId)}" />
      <ul class="combobox-dropdown" role="listbox" hidden></ul>
    </div>
    <button type="button" class="btn-remove-row tpl-remove-row" title="Übung entfernen" aria-label="Zeile entfernen">
      <i class="fa-solid fa-trash-can"></i>
    </button>
  `;

  setupSearchableCombobox({
    searchInput: row.querySelector(".tpl-ex-search-input"),
    hiddenInput: row.querySelector(".tpl-ex-id-input"),
    dropdown: row.querySelector(".combobox-dropdown"),
    getItems: () =>
      [...exercises]
        .sort((a, b) => a.name.localeCompare(b.name, "de", { sensitivity: "base" }))
        .map((ex) => ({
          value: ex.id,
          label: ex.name,
          html: `<strong>${escapeHtml(ex.name)}</strong>`
        })),
    emptyText: "Keine passende Übung gefunden."
  });

  row.querySelector(".tpl-remove-row").addEventListener("click", () => row.remove());
  tplExerciseRowsEl.appendChild(row);
}

document.getElementById("btnAddTemplateRow").addEventListener("click", () => addTemplateExerciseRow());

function openTemplateFormModal(tpl = null) {
  document.getElementById("templateForm").reset();
  tplExerciseRowsEl.innerHTML = "";

  if (tpl) {
    document.getElementById("tplFormTitle").textContent = "Vorlage bearbeiten";
    document.getElementById("editTemplateId").value = tpl.id;
    document.getElementById("tplName").value = tpl.name || "";
    document.getElementById("tplDesc").value = tpl.description || "";
    const list = Array.isArray(tpl.exercises) ? tpl.exercises : [];
    if (list.length) list.forEach((item) => addTemplateExerciseRow(item));
    else addTemplateExerciseRow();
  } else {
    document.getElementById("tplFormTitle").textContent = "Neue Vorlage erstellen";
    document.getElementById("editTemplateId").value = "";
    addTemplateExerciseRow();
  }

  openModal("templateFormModal");
}

document.getElementById("btnOpenNewTemplate").addEventListener("click", () => openTemplateFormModal(null));

document.getElementById("btnEditTemplate").addEventListener("click", () => {
  const tpl = templates.find((t) => t.id === selectedTemplateId);
  if (!tpl) return;
  closeModal("templateDetailModal");
  openTemplateFormModal(tpl);
});

document.getElementById("templateForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const editId = document.getElementById("editTemplateId").value;
  const rows = Array.from(tplExerciseRowsEl.querySelectorAll(".tpl-exercise-row"));

  // Speichert nur Übungs-ID und Name (keine Sätze, Wdh., Gewicht etc.)
  const exPayload = rows
    .map((row) => {
      const exId = row.querySelector(".tpl-ex-id-input")?.value || "";
      if (!exId) return null;
      const match = exercises.find((x) => x.id === exId);
      return {
        exerciseId: exId,
        name: match ? match.name : ""
      };
    })
    .filter(Boolean);

  if (exPayload.length === 0) {
    showInfoMessage("Bitte füge mindestens eine Übung zur Vorlage hinzu.");
    return;
  }

  const dbPayload = {
    id: editId || `vorlage-${Date.now()}`,
    name: document.getElementById("tplName").value.trim(),
    description: document.getElementById("tplDesc").value.trim(),
    exercises: exPayload
  };

  try {
    const { error } = editId
      ? await sb.from("plan_templates").update(dbPayload).eq("id", editId)
      : await sb.from("plan_templates").insert(dbPayload);

    if (error) throw error;

    showInfoMessage(editId ? "Vorlage aktualisiert." : "Vorlage gespeichert.");
    closeModal("templateFormModal");
    await loadTemplatesFromSupabase();
  } catch (err) {
    console.error("Fehler beim Speichern der Vorlage:", err);
    showInfoMessage(`Fehler: ${err.message}`);
  }
});

document.getElementById("btnDeleteTemplate").addEventListener("click", async () => {
  const tpl = templates.find((t) => t.id === selectedTemplateId);
  if (!tpl) return;
  if (!confirm(`Möchtest du die Vorlage „${tpl.name}“ wirklich löschen?`)) return;

  try {
    const { error } = await sb.from("plan_templates").delete().eq("id", tpl.id);
    if (error) throw error;

    closeModal("templateDetailModal");
    showInfoMessage(`„${tpl.name}“ wurde gelöscht.`);
    await loadTemplatesFromSupabase();
  } catch (err) {
    console.error("Fehler beim Löschen:", err);
    showInfoMessage(`Fehler: ${err.message}`);
  }
});

// Initial aus Supabase laden
loadExercisesFromSupabase();