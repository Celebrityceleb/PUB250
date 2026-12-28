import { supabase } from "./config.js";

/* =========================================
   PUB250 — ADMIN SETTINGS
   Super Admin only
========================================= */

let settingsContainer = null;
let adminProfile = null;
let academicSessions = [];
let academicLevels = [];
let academicSemesters = [];
let portalSettings = null;

const SETTINGS_SECTIONS = [
    { id: "profile", label: "Profile Settings", icon: "👤" },
    { id: "academic", label: "Academic Settings", icon: "🎓" },
    { id: "portal", label: "Portal Settings", icon: "⚙️" },
    { id: "security", label: "Security Settings", icon: "🔐" },
    { id: "system", label: "System Information", icon: "ℹ️" }
];

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function showMessage(message, type = "success") {
    const box = settingsContainer?.querySelector("#settingsMessage");

    if (!box) return;

    box.textContent = message;
    box.className = `settings-message ${type}`;
    box.hidden = false;

    window.clearTimeout(box._timer);

    box._timer = window.setTimeout(() => {
        box.hidden = true;
    }, 5000);
}

function formatDate(value) {
    if (!value) return "Not available";

    return new Date(value).toLocaleString("en-NG", {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

/* =========================================
   LOAD SETTINGS
========================================= */

export async function loadAdminSettings(container) {
    settingsContainer = container;

    if (window.currentAdminProfile?.role !== "super_admin") {
        container.innerHTML = `
            <div class="settings-access-denied">
                <h2>Access Denied</h2>
                <p>Only the Super Administrator can access portal settings.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <section class="admin-settings-page">

            <div class="settings-page-heading">
                <div>
                    <h2>System Settings</h2>
                    <p>Manage your PUB250 portal configuration and account.</p>
                </div>
            </div>

            <div id="settingsMessage"
                 class="settings-message"
                 hidden></div>

            <div class="settings-layout">

                <aside class="settings-sidebar">
                    ${SETTINGS_SECTIONS.map(section => `
                        <button
                            type="button"
                            class="settings-tab ${section.id === "profile" ? "active" : ""}"
                            data-settings-tab="${section.id}">
                            <span>${section.icon}</span>
                            ${section.label}
                        </button>
                    `).join("")}
                </aside>

                <main class="settings-main">
                    <div id="settingsPanel">
                        <p>Loading settings...</p>
                    </div>
                </main>

            </div>

        </section>
    `;

    container.querySelectorAll("[data-settings-tab]").forEach(button => {
        button.addEventListener("click", () => {
            openSettingsSection(button.dataset.settingsTab);
        });
    });

    await loadSettingsData();

    openSettingsSection("profile");
}

/* =========================================
   FETCH SETTINGS DATA
========================================= */

async function loadSettingsData() {
    const [
        profileResult,
        sessionsResult,
        levelsResult,
        semestersResult,
        portalResult
    ] = await Promise.all([
        supabase
            .from("profiles")
            .select("id, full_name, email, phone, role")
            .eq("id", (await supabase.auth.getUser()).data.user?.id)
            .single(),

        supabase
            .from("academic_sessions")
            .select("id, session_name, is_current")
            .order("id", { ascending: false }),

        supabase
            .from("academic_levels")
            .select("id, level_name, level_number")
            .order("level_number"),

        supabase
            .from("academic_semesters")
            .select("id, semester_name")
            .order("id"),

        supabase
            .from("portal_settings")
            .select("*")
            .eq("id", 1)
            .maybeSingle()
    ]);

    if (profileResult.error) {
        console.error(profileResult.error);
        showMessage("Unable to load administrator profile.", "error");
    } else {
        adminProfile = profileResult.data;
    }

    if (sessionsResult.error) {
        console.error(sessionsResult.error);
    } else {
        academicSessions = sessionsResult.data || [];
    }

    if (levelsResult.error) {
        console.error(levelsResult.error);
    } else {
        academicLevels = levelsResult.data || [];
    }

    if (semestersResult.error) {
        console.error(semestersResult.error);
    } else {
        academicSemesters = semestersResult.data || [];
    }

    if (portalResult.error) {
        console.error(portalResult.error);
    } else {
        portalSettings = portalResult.data;
    }
}

/* =========================================
   SETTINGS NAVIGATION
========================================= */

function openSettingsSection(section) {
    const validSection = SETTINGS_SECTIONS.some(
        item => item.id === section
    );

    if (!validSection) return;

    settingsContainer
        .querySelectorAll("[data-settings-tab]")
        .forEach(button => {
            button.classList.toggle(
                "active",
                button.dataset.settingsTab === section
            );
        });

    switch (section) {
        case "profile":
            renderProfileSettings();
            break;

        case "academic":
            renderAcademicSettings();
            break;

        case "portal":
            renderPortalSettings();
            break;

        case "security":
            renderSecuritySettings();
            break;

        case "system":
            renderSystemSettings();
            break;
    }
}

/* =========================================
   PROFILE SETTINGS
========================================= */

function renderProfileSettings() {
    const panel = settingsContainer.querySelector("#settingsPanel");

    panel.innerHTML = `
        <div class="settings-section-heading">
            <h3>Profile Settings</h3>
            <p>Manage your administrator profile information.</p>
        </div>

        <form id="adminProfileForm" class="settings-form">

            <div class="settings-field">
                <label>Administrator Name</label>
                <input
                    type="text"
                    id="adminFullName"
                    value="${escapeHTML(adminProfile?.full_name)}"
                    required
                    maxlength="100">
            </div>

            <div class="settings-field">
                <label>Email Address</label>
                <input
                    type="email"
                    value="${escapeHTML(adminProfile?.email)}"
                    readonly>
                <small>
                    Email changes require a separate verified account
                    update process.
                </small>
            </div>

            <div class="settings-field">
                <label>Phone Number</label>
                <input
                    type="tel"
                    id="adminPhone"
                    value="${escapeHTML(adminProfile?.phone || "")}"
                    maxlength="25"
                    placeholder="Enter phone number">
            </div>

            <div class="settings-field">
                <label>Account Role</label>
                <input
                    type="text"
                    value="Super Administrator"
                    readonly>
            </div>

            <button type="submit" class="settings-save-button">
                Save Profile Changes
            </button>

        </form>
    `;

    panel.querySelector("#adminProfileForm")
        .addEventListener("submit", saveAdminProfile);
}

async function saveAdminProfile(event) {
    event.preventDefault();

    const fullName = settingsContainer
        .querySelector("#adminFullName")
        .value.trim();

    const phone = settingsContainer
        .querySelector("#adminPhone")
        .value.trim();

    if (!fullName) {
        showMessage("Administrator name cannot be empty.", "error");
        return;
    }

    const button = event.submitter;
    button.disabled = true;
    button.textContent = "Saving...";

    const { data, error } = await supabase
        .from("profiles")
        .update({
            full_name: fullName,
            phone: phone || null
        })
        .eq("id", adminProfile.id)
        .select("id, full_name, email, phone, role")
        .single();

    button.disabled = false;
    button.textContent = "Save Profile Changes";

    if (error) {
        console.error(error);
        showMessage(error.message || "Unable to update profile.", "error");
        return;
    }

    adminProfile = data;

    if (window.currentAdminProfile) {
        window.currentAdminProfile.full_name = data.full_name;
        window.currentAdminProfile.phone = data.phone;
    }

    showMessage("Administrator profile updated successfully.");
}

/* =========================================
   ACADEMIC SETTINGS
========================================= */

function renderAcademicSettings() {
    const panel = settingsContainer.querySelector("#settingsPanel");

    const currentSession = academicSessions.find(
        session => session.is_current
    );

    panel.innerHTML = `
        <div class="settings-section-heading">
            <h3>Academic Settings</h3>
            <p>Manage the active academic session and review academic structure.</p>
        </div>

        <div class="settings-card">

            <h4>Current Academic Session</h4>

            <form id="academicSessionForm" class="settings-form">

                <div class="settings-field">
                    <label>Select Current Session</label>

                    <select id="currentAcademicSession" required>
                        ${academicSessions.map(session => `
                            <option
                                value="${session.id}"
                                ${session.is_current ? "selected" : ""}>
                                ${escapeHTML(session.session_name)}
                                ${session.is_current ? "(Current)" : ""}
                            </option>
                        `).join("")}
                    </select>
                </div>

                <p class="settings-note">
                    Changing the current session affects which academic
                    session is active across the portal.
                </p>

                <button type="submit" class="settings-save-button">
                    Update Current Session
                </button>

            </form>

            <p class="settings-current-status">
                Active session:
                <strong>${escapeHTML(currentSession?.session_name || "Not configured")}</strong>
            </p>

        </div>

        <div class="settings-card">
            <h4>Academic Levels</h4>

            <div class="settings-data-list">
                ${academicLevels.map(level => `
                    <div class="settings-data-item">
                        <span>${escapeHTML(level.level_name)}</span>
                        <span>Level ${escapeHTML(level.level_number)}</span>
                    </div>
                `).join("")}
            </div>

            <p class="settings-note">
                Existing academic levels are preserved.
            </p>
        </div>

        <div class="settings-card">
            <h4>Academic Semesters</h4>

            <div class="settings-data-list">
                ${academicSemesters.map(semester => `
                    <div class="settings-data-item">
                        <span>${escapeHTML(semester.semester_name)}</span>
                    </div>
                `).join("")}
            </div>

            <p class="settings-note">
                Existing semester records are preserved.
            </p>
        </div>
    `;

    panel.querySelector("#academicSessionForm")
        .addEventListener("submit", saveCurrentAcademicSession);
}

async function saveCurrentAcademicSession(event) {
    event.preventDefault();

    const sessionId = Number(
        settingsContainer.querySelector("#currentAcademicSession").value
    );

    if (!sessionId) {
        showMessage("Select a valid academic session.", "error");
        return;
    }

    const button = event.submitter;
    button.disabled = true;
    button.textContent = "Updating...";

    const { error } = await supabase.rpc(
        "set_current_academic_session",
        { p_session_id: sessionId }
    );

    button.disabled = false;
    button.textContent = "Update Current Session";

    if (error) {
        console.error(error);
        showMessage(error.message || "Unable to change academic session.", "error");
        return;
    }

    academicSessions = academicSessions.map(session => ({
        ...session,
        is_current: session.id === sessionId
    }));

    showMessage("Current academic session updated successfully.");

    renderAcademicSettings();
}

/* =========================================
   PORTAL SETTINGS
========================================= */

function renderPortalSettings() {
    const panel = settingsContainer.querySelector("#settingsPanel");

    if (!portalSettings) {
        panel.innerHTML = `
            <div class="settings-section-heading">
                <h3>Portal Settings</h3>
                <p>Manage the public portal configuration.</p>
            </div>

            <p class="settings-error">
                Portal settings could not be loaded. Refresh the page and try again.
            </p>
        `;
        return;
    }

    panel.innerHTML = `
        <div class="settings-section-heading">
            <h3>Portal Settings</h3>
            <p>Configure the portal name and maintenance mode.</p>
        </div>

        <form id="portalSettingsForm" class="settings-form">

            <div class="settings-field">
                <label>Portal Name</label>
                <input
                    type="text"
                    id="portalName"
                    value="${escapeHTML(portalSettings.portal_name)}"
                    required
                    maxlength="100">
            </div>

            <div class="settings-card">
                <div class="settings-toggle-row">
                    <div>
                        <h4>Maintenance Mode</h4>
                        <p>Temporarily mark the portal as unavailable.</p>
                    </div>

                    <input
                        type="checkbox"
                        id="maintenanceMode"
                        ${portalSettings.maintenance_mode ? "checked" : ""}>
                </div>

                <div class="settings-field">
                    <label>Maintenance Message</label>
                    <textarea
                        id="maintenanceMessage"
                        rows="4"
                        maxlength="500">${escapeHTML(portalSettings.maintenance_message)}</textarea>
                </div>
            </div>

            <p class="settings-note">
                When maintenance mode is enabled, student access is blocked
                and the configured maintenance message is displayed.
                Changes to maintenance mode and its message are recorded
                automatically in Activity Logs.
            </p>

            <button type="submit" class="settings-save-button">
                Save Portal Settings
            </button>

        </form>

        <p class="settings-last-updated">
            Last updated: ${formatDate(portalSettings.updated_at)}
        </p>
    `;

    panel.querySelector("#portalSettingsForm")
        .addEventListener("submit", savePortalSettings);
}

async function savePortalSettings(event) {
    event.preventDefault();

    const portalName = settingsContainer
        .querySelector("#portalName")
        .value.trim();

    const maintenanceMode = settingsContainer
        .querySelector("#maintenanceMode")
        .checked;

    const maintenanceMessage = settingsContainer
        .querySelector("#maintenanceMessage")
        .value.trim();

    if (!portalName) {
        showMessage("Portal name cannot be empty.", "error");
        return;
    }

    if (!maintenanceMessage) {
        showMessage("Enter a maintenance message.", "error");
        return;
    }

    const button = event.submitter;
    button.disabled = true;
    button.textContent = "Saving...";

    const { data, error } = await supabase
        .from("portal_settings")
        .upsert({
            id: 1,
            portal_name: portalName,
            maintenance_mode: maintenanceMode,
            maintenance_message: maintenanceMessage,
            updated_by: adminProfile.id,
            updated_at: new Date().toISOString()
        })
        .select("*")
        .single();

    button.disabled = false;
    button.textContent = "Save Portal Settings";

    if (error) {
        console.error(error);
        showMessage(error.message || "Unable to save portal settings.", "error");
        return;
    }

    portalSettings = data;

    showMessage("Portal settings saved successfully.");

    renderPortalSettings();
}

/* =========================================
   SECURITY SETTINGS
========================================= */

function renderSecuritySettings() {
    const panel = settingsContainer.querySelector("#settingsPanel");

    panel.innerHTML = `
        <div class="settings-section-heading">
            <h3>Security Settings</h3>
            <p>Manage your administrator account password.</p>
        </div>

        <div class="settings-card">
            <h4>Change Password</h4>

            <form id="adminPasswordForm" class="settings-form">

                <div class="settings-field">
                    <label>New Password</label>
                    <input
                        type="password"
                        id="newAdminPassword"
                        minlength="8"
                        autocomplete="new-password"
                        required>
                </div>

                <div class="settings-field">
                    <label>Confirm New Password</label>
                    <input
                        type="password"
                        id="confirmAdminPassword"
                        minlength="8"
                        autocomplete="new-password"
                        required>
                </div>

                <p class="settings-note">
                    Use at least 8 characters. Never share your administrator password.
                </p>

                <button type="submit" class="settings-save-button">
                    Update Password
                </button>

            </form>
        </div>

        <div class="settings-card">
            <h4>Account Security</h4>
            <p>
                Your account is protected by Supabase authentication
                and the portal's role-based access controls.
            </p>
            <p>
                Administrator privileges are controlled by the database,
                not by editable profile fields.
            </p>
        </div>
    `;

    panel.querySelector("#adminPasswordForm")
        .addEventListener("submit", updateAdminPassword);
}

async function updateAdminPassword(event) {
    event.preventDefault();

    const password = settingsContainer
        .querySelector("#newAdminPassword")
        .value;

    const confirmation = settingsContainer
        .querySelector("#confirmAdminPassword")
        .value;

    if (password.length < 8) {
        showMessage(
            "Password must contain at least 8 characters.",
            "error"
        );
        return;
    }

    if (password !== confirmation) {
        showMessage(
            "The passwords do not match.",
            "error"
        );
        return;
    }

    const button = event.submitter;
    button.disabled = true;
    button.textContent = "Updating...";

    const { error } = await supabase.auth.updateUser({
        password
    });

    button.disabled = false;
    button.textContent = "Update Password";

    if (error) {
        console.error(error);
        showMessage(
            error.message || "Password update failed.",
            "error"
        );
        return;
    }

    event.target.reset();

    showMessage(
        "Administrator password updated successfully."
    );
}


/* =========================================
   SYSTEM INFORMATION
========================================= */

async function renderSystemSettings() {
    const panel = settingsContainer.querySelector("#settingsPanel");

    panel.innerHTML = `
        <div class="settings-section-heading">
            <h3>System Information</h3>
            <p>Overview of the PUB250 portal configuration.</p>
        </div>

        <div class="settings-card">
            <div class="settings-data-list">

                <div class="settings-data-item">
                    <span>Portal</span>
                    <strong>PUB250 Student Portal</strong>
                </div>

                <div class="settings-data-item">
                    <span>Administrator</span>
                    <strong>${escapeHTML(adminProfile?.full_name)}</strong>
                </div>

                <div class="settings-data-item">
                    <span>Account Role</span>
                    <strong>Super Administrator</strong>
                </div>

                <div class="settings-data-item">
                    <span>Current Academic Session</span>
                    <strong>
                        ${escapeHTML(
                            academicSessions.find(item => item.is_current)?.session_name
                            || "Not configured"
                        )}
                    </strong>
                </div>

                <div class="settings-data-item">
                    <span>Academic Levels</span>
                    <strong>${academicLevels.length}</strong>
                </div>

                <div class="settings-data-item">
                    <span>Academic Semesters</span>
                    <strong>${academicSemesters.length}</strong>
                </div>

                <div class="settings-data-item">
                    <span>Portal Settings</span>
                    <strong>${portalSettings ? "Configured" : "Not configured"}</strong>
                </div>

                <div class="settings-data-item">
                    <span>Application Version</span>
                    <strong>Version not configured</strong>
                </div>

            </div>
        </div>

        <div class="settings-card">
            <h4>Database Connection</h4>
            <p id="settingsDatabaseStatus">
                Checking connection...
            </p>
        </div>
    `;

    const { error } = await supabase
        .from("academic_sessions")
        .select("id")
        .limit(1);

    const status = panel.querySelector("#settingsDatabaseStatus");

    if (!status) return;

    if (error) {
        status.textContent = "Connection check failed.";
        status.className = "settings-error";
    } else {
        status.textContent = "Database connection is working.";
        status.className = "settings-success";
    }
}
