document.addEventListener("DOMContentLoaded", async () => {
  const loginForm = document.getElementById("loginForm");
  const emailInput = document.getElementById("loginEmail");
  const passwordInput = document.getElementById("loginPassword");
  const submitBtn = document.getElementById("loginSubmitBtn");
  const errorBox = document.getElementById("loginErrorBox");
  const errorText = document.getElementById("loginErrorText");
  const togglePwdBtn = document.getElementById("togglePasswordBtn");

  // Wenn eingeloggt, passend weiterleiten
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    await redirectByRole(session.user.id);
    return;
  }

  // Passwort anzeigen bzw. verbergen
  if (togglePwdBtn) {
    togglePwdBtn.addEventListener("click", () => {
      const isPassword = passwordInput.type === "password";
      passwordInput.type = isPassword ? "text" : "password";
      togglePwdBtn.innerHTML = isPassword
        ? '<i class="fa-regular fa-eye-slash" aria-hidden="true"></i>'
        : '<i class="fa-regular fa-eye" aria-hidden="true"></i>';
    });
  }

  // Formular absenden
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.hidden = true;

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span>Wird angemeldet ...</span> <i class="fa-solid fa-spinner fa-spin"></i>';

    try {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });

      if (error || !data.user) {
        throw new Error("E-Mail-Adresse oder Passwort ist ungültig.");
      }

      await redirectByRole(data.user.id);
    } catch (err) {
      errorText.textContent = err.message || "Anmeldung fehlgeschlagen. Bitte erneut versuchen.";
      errorBox.hidden = false;
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<span>Anmelden</span> <i class="fa-solid fa-arrow-right"></i>';
    }
  });

  async function redirectByRole(userId) {
    const { data: profile, error } = await sb
      .from("user_profiles")
      .select("role")
      .eq("id", userId)
      .single();

    if (error || !profile) {
      await sb.auth.signOut();
      throw new Error("Für diesen Account wurde keine Benutzerrolle gefunden.");
    }

    if (profile.role === "patient") {
      window.location.href = "index.html";
    } else {
      window.location.href = "startseite_therapeutin.html";
    }
  }
});