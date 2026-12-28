const SUPABASE_URL = "https://mfqbktavhutilcjtbobo.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_9dk6KNedwmitDRTTeRSN7w_LWOp-etj";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Prüfung ob man eingeloggt ist und die richtige Rolle hat
async function requireAuth(allowedRoles = []) {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    window.location.href = "login.html";
    return null;
  }

  const { data: profile, error } = await sb
    .from("user_profiles")
    .select("role, patient_id, display_name")
    .eq("id", session.user.id)
    .single();

  if (error || !profile) {
    await sb.auth.signOut();
    window.location.href = "login.html";
    return null;
  }

  if (allowedRoles.length > 0 && !allowedRoles.includes(profile.role)) {
    window.location.href = profile.role === "patient" ? "index.html" : "startseite_therapeutin.html";
    return null;
  }

  return { session, profile };
}

async function logoutUser() {
  await sb.auth.signOut();
  window.location.href = "login.html";
}

// Passwort-Modal Logik (automatisch auf jeder Seite aktiv)
document.addEventListener("DOMContentLoaded", () => {
  const modal = document.getElementById("passwordModal");
  const openBtn = document.getElementById("btnOpenPasswordModal");
  const closeBtn = document.getElementById("btnClosePasswordModal");
  const cancelBtn = document.getElementById("btnCancelPasswordModal");
  const form = document.getElementById("changePasswordForm");
  const feedback = document.getElementById("passwordFeedback");
  const saveBtn = document.getElementById("btnSavePassword");

  if (!modal || !openBtn || !form) return;

  const openModal = () => {
    form.reset();
    feedback.textContent = "";
    feedback.classList.remove("success");
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
  };

  const closeModal = () => {
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
  };

  openBtn.addEventListener("click", openModal);
  if (closeBtn) closeBtn.addEventListener("click", closeModal);
  if (cancelBtn) cancelBtn.addEventListener("click", closeModal);

  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const newPassword = document.getElementById("newPasswordInput").value;
    const confirmPassword = document.getElementById("confirmPasswordInput").value;

    feedback.classList.remove("success");

    if (newPassword.length < 6) {
      feedback.textContent = "Das Passwort muss mindestens 6 Zeichen lang sein.";
      return;
    }

    if (newPassword !== confirmPassword) {
      feedback.textContent = "Die beiden Passwörter stimmen nicht überein.";
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = "Speichert ...";

    const { error } = await sb.auth.updateUser({ password: newPassword });

    saveBtn.disabled = false;
    saveBtn.textContent = "Passwort speichern";

    if (error) {
      feedback.textContent = `Fehler: ${error.message}`;
      return;
    }

    feedback.textContent = "Passwort erfolgreich geändert!";
    feedback.classList.add("success");
    setTimeout(closeModal, 1200);
  });
});