document.addEventListener("DOMContentLoaded", async () => {
  //Login & Rolle prüfen
  const auth = await requireAuth(["therapist_full", "admin"]);
  if (!auth) return;

  let exercises = [];

  const patientsCountEl = document.getElementById("active-patients-count");
  const exercisesCountEl = document.getElementById("catalog-exercises-count");
  const patientsSubtextEl = document.getElementById("patients-subtext");

  // Praxis-Überblick
  try {
    const [patientsRes, exercisesRes] = await Promise.all([
      sb.from("patients").select("id", { count: "exact", head: true }),
      sb.from("exercises").select("id, name")
    ]);

    if (patientsRes.error) {
      console.error("Fehler beim Laden der Patient:innen:", patientsRes.error);
      if (patientsSubtextEl) patientsSubtextEl.textContent = "Fehler beim Laden";
    } else if (patientsCountEl) {
      patientsCountEl.textContent = patientsRes.count ?? 0;
      if (patientsSubtextEl) {
        patientsSubtextEl.textContent =
          patientsRes.count === 0 ? "Noch keine Patient:innen" : "Alle Pläne aktuell";
      }
    }

    if (exercisesRes.error) {
      console.error("Fehler beim Laden der Übungen:", exercisesRes.error);
    } else {
      exercises = Array.isArray(exercisesRes.data) ? exercisesRes.data : [];
      if (exercisesCountEl) {
        exercisesCountEl.textContent = exercises.length;
      }
    }
  } catch (error) {
    console.error("Fehler beim Laden der Praxis-Überblick-Daten:", error);
  }

  // Globale Suche
  const searchInput = document.querySelector(".search-box input");

  if (searchInput) {
    searchInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        const query = searchInput.value.trim();
        if (!query) return;

        const matchesExercise = exercises.some(
          (ex) => ex.name && ex.name.toLowerCase().includes(query.toLowerCase())
        );

        if (matchesExercise) {
          window.location.href = `uebungskatalog.html?search=${encodeURIComponent(query)}`;
        } else {
          window.location.href = `patientenverwaltung.html?search=${encodeURIComponent(query)}`;
        }
      }
    });
  }
});