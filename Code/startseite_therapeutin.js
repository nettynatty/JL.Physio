document.addEventListener("DOMContentLoaded", async () => {
  let patients = [];
  let exercises = [];

  const patientsCountEl = document.getElementById("active-patients-count");
  const exercisesCountEl = document.getElementById("catalog-exercises-count");

  // Praxis-Überblick (Zahlen)
  try {
    const [patientsRes, exercisesRes] = await Promise.all([
      fetch("fiktive_patienten.json"),
      fetch("uebungen.json")
    ]);

    if (patientsRes.ok) {
      const patientsData = await patientsRes.json();
      patients = Array.isArray(patientsData) ? patientsData : [];
      if (patientsCountEl) {
        patientsCountEl.textContent = patients.length;
      }
    }

    if (exercisesRes.ok) {
      const exercisesData = await exercisesRes.json();
      exercises = Array.isArray(exercisesData)
        ? exercisesData
        : (exercisesData.uebungen || []);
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

        const matchesExercise = exercises.some((ex) =>
          ex.name && ex.name.toLowerCase().includes(query.toLowerCase())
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