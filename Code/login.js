document.addEventListener("DOMContentLoaded", async () => {
  const loginForm = document.getElementById("loginForm");
  const setPasswordForm = document.getElementById("setPasswordForm");
  const emailInput = document.getElementById("loginEmail");
  const passwordInput = document.getElementById("loginPassword");
  const submitBtn = document.getElementById("loginSubmitBtn");
  const errorBox = document.getElementById("loginErrorBox");
  const errorText = document.getElementById("loginErrorText");
  const togglePwdBtn = document.getElementById("togglePasswordBtn");
  const kicker = document.getElementById("loginKicker");
  const title = document.getElementById("loginTitle");
  const subtitle = document.getElementById("loginSubtitle");

  const hash = window.location.hash || "";
  const search = window.location.search || "";

  // Abgelaufene oder ungültige Links abfangen
  if (hash.includes("error_code=otp_expired") || hash.includes("error=access_denied")) {
    errorText.textContent =
      "Dieser Link ist abgelaufen oder wurde bereits verwendet. Bitte fordere über „Passwort vergessen?“ einen neuen an.";
    errorBox.hidden = false;
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  // Hilfsfunktion: Formular zum Passwort festlegen einblenden
  const showSetPasswordForm = () => {
    if (!setPasswordForm) return;
    loginForm.hidden = true;
    setPasswordForm.hidden = false;
    if (errorBox) errorBox.hidden = true;

    if (kicker) kicker.textContent = "Erste Anmeldung";
    if (title) title.textContent = "Passwort festlegen";
    if (subtitle) {
      subtitle.textContent = "Bitte wähle ein persönliches Passwort für deinen Zugang.";
    }
  };

  // Submit-Handler für Passwort festlegen
  if (setPasswordForm) {
    setPasswordForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (errorBox) errorBox.hidden = true;

      const pw = document.getElementById("newPassword").value;
      const pwConfirm = document.getElementById("newPasswordConfirm").value;
      const pwSubmitBtn = document.getElementById("setPasswordSubmitBtn");

      if (pw !== pwConfirm) {
        errorText.textContent = "Die beiden Passwörter stimmen nicht überein.";
        errorBox.hidden = false;
        return;
      }

      if (pwSubmitBtn) {
        pwSubmitBtn.disabled = true;
        pwSubmitBtn.innerHTML =
          '<span>Wird gespeichert ...</span> <i class="fa-solid fa-spinner fa-spin"></i>';
      }

      try {
        const { data, error } = await sb.auth.updateUser({ password: pw });
        if (error) throw error;

        // Hash aus der URL entfernen
        window.history.replaceState({}, document.title, window.location.pathname);

        const userId = data?.user?.id || (await sb.auth.getUser()).data?.user?.id;
        await redirectByRole(userId);
      } catch (err) {
        errorText.textContent =
          err.message || "Das Passwort konnte nicht gespeichert werden.";
        errorBox.hidden = false;
        if (pwSubmitBtn) {
          pwSubmitBtn.disabled = false;
          pwSubmitBtn.innerHTML =
            '<span>Passwort speichern</span> <i class="fa-solid fa-arrow-right"></i>';
        }
      }
    });
  }

  // Supabase-Event abfangen
  sb.auth.onAuthStateChange((event) => {
    if (event === "PASSWORD_RECOVERY" || event === "INVITE") {
      showSetPasswordForm();
    }
  });

  // 2. Prüfung über URL, ob Einladungs- oder Reset-Link geöffnet wurde
  const isInviteOrRecovery =
    hash.includes("type=invite") ||
    hash.includes("type=recovery") ||
    search.includes("type=invite") ||
    search.includes("type=recovery");

  if (isInviteOrRecovery && setPasswordForm) {
    showSetPasswordForm();
    return;
  }

  // 3. Wenn bereits eingeloggt (und kein Fehler in der URL), passend weiterleiten
  const {
    data: { session }
  } = await sb.auth.getSession();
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

  // Passwort vergessen Button
  const forgotPwdBtn = document.getElementById("forgotPasswordBtn");
  if (forgotPwdBtn) {
    forgotPwdBtn.addEventListener("click", async () => {
      errorBox.hidden = true;
      const email = emailInput.value.trim();

      if (!email) {
        errorText.textContent =
          "Bitte gib zuerst deine E-Mail-Adresse oben ein.";
        errorBox.hidden = false;
        emailInput.focus();
        return;
      }

      forgotPwdBtn.disabled = true;
      forgotPwdBtn.textContent = "Wird gesendet ...";

      try {
        const { error } = await sb.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + window.location.pathname
        });

        if (error) throw error;

        errorText.textContent =
          "Falls ein Konto existiert, wurde ein Link zum Zurücksetzen an deine E-Mail gesendet.";
        errorBox.hidden = false;
      } catch (err) {
        errorText.textContent =
          err.message || "Der Reset-Link konnte nicht gesendet werden.";
        errorBox.hidden = false;
      } finally {
        forgotPwdBtn.disabled = false;
        forgotPwdBtn.textContent = "Passwort vergessen?";
      }
    });
  }

  // Login-Formular absenden
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.hidden = true;

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    submitBtn.disabled = true;
    submitBtn.innerHTML =
      '<span>Wird angemeldet ...</span> <i class="fa-solid fa-spinner fa-spin"></i>';

    try {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });

      if (error || !data.user) {
        throw new Error("E-Mail-Adresse oder Passwort ist ungültig.");
      }

      await redirectByRole(data.user.id);
    } catch (err) {
      errorText.textContent =
        err.message || "Anmeldung fehlgeschlagen. Bitte erneut versuchen.";
      errorBox.hidden = false;
      submitBtn.disabled = false;
      submitBtn.innerHTML =
        '<span>Anmelden</span> <i class="fa-solid fa-arrow-right"></i>';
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