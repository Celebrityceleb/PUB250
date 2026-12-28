
import { supabase } from "./config.js";

/* =========================================
   ADMIN ACTIVITY LOGS
========================================= */

const ALLOWED_ROLES = [
    "super_admin",
    "course_rep",
    "assistant_course_rep"
];

export async function loadAdminActivityLogs(container) {
    if (!container) return;

    container.innerHTML = `
        <div class="admin-section">
            <h2>Activity Logs</h2>
            <p>Loading recorded administrative activities...</p>
        </div>
    `;

    try {
        const {
            data: { user },
            error: userError
        } = await supabase.auth.getUser();

        if (userError || !user) {
            throw new Error("Your session could not be verified.");
        }

        const { data: profile, error: profileError } =
            await supabase
                .from("profiles")
                .select("role, approval_status")
                .eq("id", user.id)
                .single();

        if (profileError || !profile) {
            throw new Error("Administrator profile could not be loaded.");
        }

        if (
            !ALLOWED_ROLES.includes(profile.role) ||
            profile.approval_status !== "approved"
        ) {
            throw new Error("You are not authorised to view activity logs.");
        }

        await displayActivityLogs(container);

    } catch (error) {
        container.innerHTML = `
            <div class="admin-section">
                <h2>Activity Logs</h2>
                <p class="error-message">
                    ${escapeHTML(error.message)}
                </p>
            </div>
        `;
    }
}

/* =========================================
   LOAD AND DISPLAY LOGS
========================================= */

async function displayActivityLogs(container) {
    container.innerHTML = `
        <div class="admin-section">
            <h2>Activity Logs</h2>
            <p>Loading records...</p>
        </div>
    `;

    const { data: logs, error } = await supabase
        .from("activity_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);

    if (error) {
        throw new Error(error.message);
    }

    const userIds = [
        ...new Set(
            (logs || []).flatMap(log =>
                [log.actor_id, log.target_user_id].filter(Boolean)
            )
        )
    ];

    let profiles = [];

    if (userIds.length) {
        const { data, error: profileError } = await supabase
            .from("profiles")
            .select("id, full_name, matric_no, email, role")
            .in("id", userIds);

        if (profileError) {
            throw new Error(profileError.message);
        }

        profiles = data || [];
    }

    const profileMap = new Map(
        profiles.map(profile => [profile.id, profile])
    );

    renderLogs(container, logs || [], profileMap);
}

/* =========================================
   RENDER LOGS
========================================= */

function renderLogs(container, logs, profileMap) {
    const rows = logs.map(log => {
        const actor = profileMap.get(log.actor_id);
        const target = profileMap.get(log.target_user_id);

        const actorName = actor?.full_name || "Unknown administrator";
        const targetName = target
            ? `${target.full_name || "Unnamed account"}${
                target.matric_no ? ` (${target.matric_no})` : ""
            }`
            : "Not specified";

        const action = formatAction(log.action);
        const details = formatDetails(log.details);
        const date = formatDate(log.created_at);

        return `
            <div class="activity-log-card">
                <div class="activity-log-header">
                    <strong>${escapeHTML(action)}</strong>
                    <span>${escapeHTML(date)}</span>
                </div>

                <p>
                    <strong>Performed by:</strong>
                    ${escapeHTML(actorName)}
                </p>

                <p>
                    <strong>Role:</strong>
                    ${escapeHTML(actor?.role || "Unknown")}
                </p>

                <p>
                    <strong>Affected account:</strong>
                    ${escapeHTML(targetName)}
                </p>

                ${
                    details
                        ? `<p><strong>Details:</strong> ${escapeHTML(details)}</p>`
                        : ""
                }
            </div>
        `;
    }).join("");

    container.innerHTML = `
        <div class="admin-section activity-logs-section">

            <div class="activity-logs-heading">
                <div>
                    <h2>Activity Logs</h2>
                    <p>Track administrative activities on PUB250.</p>
                </div>

                <button
                    type="button"
                    class="btn btn-primary"
                    id="refreshActivityLogs"
                >
                    Refresh
                </button>
            </div>

            <div class="activity-log-summary">
                <strong>${logs.length}</strong>
                <span>Recent recorded activities</span>
            </div>

            <div class="activity-log-list">
                ${
                    logs.length
                        ? rows
                        : `
                            <div class="empty-state">
                                <h3>No Activity Records</h3>
                                <p>No administrative activities have been recorded yet.</p>
                            </div>
                        `
                }
            </div>

            <p class="activity-log-note">
                Showing the latest ${logs.length} records.
            </p>

        </div>
    `;

    document
        .getElementById("refreshActivityLogs")
        ?.addEventListener("click", () => {
            loadAdminActivityLogs(container);
        });
}

/* =========================================
   HELPERS
========================================= */

function formatAction(action) {
    if (!action) return "Unknown activity";

    return String(action)
        .replace(/_/g, " ")
        .replace(/\b\w/g, letter => letter.toUpperCase());
}

function formatDetails(details) {
    if (!details || typeof details !== "object") return "";

    return Object.entries(details)
        .map(([key, value]) => {
            const label = formatAction(key);

            const readableValue =
                typeof value === "object"
                    ? JSON.stringify(value)
                    : String(value);

            return `${label}: ${readableValue}`;
        })
        .join(" • ");
}

function formatDate(value) {
    if (!value) return "Date unavailable";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Date unavailable";
    }

    return date.toLocaleString();
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}
