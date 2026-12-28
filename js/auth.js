
import { supabase } from "./config.js";

/* =========================================
   GET CURRENT USER PROFILE
========================================= */

export async function getCurrentProfile() {
    const {
        data: { user },
        error: userError
    } = await supabase.auth.getUser();

    if (userError || !user) {
        return null;
    }

    const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select(`
            id,
            full_name,
            matric_no,
            email,
            role,
            approval_status,
            avatar_url
        `)
        .eq("id", user.id)
        .maybeSingle();

    if (profileError || !profile) {
        return null;
    }

    return profile;
}


/* =========================================
   EDGE FUNCTION ERROR HANDLER
========================================= */

async function getFunctionError(error) {
    if (error?.context) {
        try {
            const response = error.context;

            if (typeof response.json === "function") {
                const data = await response.json();

                if (data?.maintenance_mode === true) {
                    return {
                        message: data.maintenance_message ||
                            data.error ||
                            "The portal is temporarily unavailable for maintenance.",
                        maintenanceMode: true
                    };
                }

                if (data?.error) {
                    return {
                        message: data.error,
                        maintenanceMode: false
                    };
                }
            }
        } catch (e) {
            // Continue to the standard error message.
        }
    }

    return {
        message: error?.message || "Login failed. Please try again.",
        maintenanceMode: false
    };
}


/* =========================================
   SHARED STUDENT LOGIN HANDLER
========================================= */

async function completeStudentLogin(loginDetails) {
    const { data, error } = await supabase.functions.invoke(
        "student-login",
        {
            body: loginDetails
        }
    );

    if (error) {
        const functionError = await getFunctionError(error);

        if (functionError.maintenanceMode) {
            window.location.href = "maintenance.html";
        }

        const loginError = new Error(functionError.message);
        loginError.maintenanceMode = functionError.maintenanceMode;
        throw loginError;
    }

    if (!data || !data.success || !data.session) {
        throw new Error(
            data?.error || "Login failed. Please check your credentials."
        );
    }

    const { error: sessionError } = await supabase.auth.setSession({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token
    });

    if (sessionError) {
        await supabase.auth.signOut();
        throw new Error(
            "Your login session could not be created. Please try again."
        );
    }

    const profile = await getCurrentProfile();

    if (
        !profile ||
        profile.role !== "student" ||
        profile.approval_status !== "approved" ||
        (data.student?.id && profile.id !== data.student.id)
    ) {
        await supabase.auth.signOut();

        throw new Error(
            "This account is not an approved student account."
        );
    }

    return profile;
}


/* =========================================
   STUDENT LOGIN — MATRIC NUMBER + ACCESS CODE

   For students who have not received invitations.
========================================= */

export async function studentLogin(matricNo, accessCode) {
    const matric = String(matricNo || "").trim().toUpperCase();
    const code = String(accessCode || "").trim();

    if (!matric || !code) {
        throw new Error("Enter your matriculation number and access code.");
    }

    return await completeStudentLogin({
        matric_no: matric,
        access_code: code
    });
}


/* =========================================
   STUDENT LOGIN — MATRIC NUMBER + PASSWORD

   For students who received invitations and
   created their own passwords.
========================================= */

export async function studentPasswordLogin(matricNo, password) {
    const matric = String(matricNo || "").trim().toUpperCase();
    const studentPassword = String(password || "");

    if (!matric || !studentPassword) {
        throw new Error("Enter your matriculation number and password.");
    }

    if (studentPassword.length < 8) {
        throw new Error("Your password must contain at least 8 characters.");
    }

    return await completeStudentLogin({
        matric_no: matric,
        password: studentPassword
    });
}


/* =========================================
   STUDENT LOGIN — EMAIL + PASSWORD

   Retained for compatibility with the
   existing login screen until it is updated.
========================================= */

export async function studentEmailLogin(email, password) {
    const normalizedEmail = String(email || "").trim().toLowerCase();

    if (!normalizedEmail || !password) {
        throw new Error("Enter your email address and password.");
    }

    const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password
    });

    if (error) {
        throw new Error(error.message || "Student login failed.");
    }

    const profile = await getCurrentProfile();

    if (
        !profile ||
        profile.role !== "student" ||
        profile.approval_status !== "approved"
    ) {
        await supabase.auth.signOut();

        throw new Error(
            "This account is not an approved student account."
        );
    }

    return profile;
}


/* =========================================
   ADMINISTRATOR LOGIN
========================================= */

export async function adminLogin(email, password) {
    const normalizedEmail = String(email || "").trim().toLowerCase();

    if (!normalizedEmail || !password) {
        throw new Error("Enter your email address and password.");
    }

    const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password
    });

    if (error) {
        throw new Error(error.message || "Administrator login failed.");
    }

    const profile = await getCurrentProfile();

    const allowedRoles = [
        "super_admin",
        "course_rep",
        "assistant_course_rep"
    ];

    if (
        !profile ||
        !allowedRoles.includes(profile.role) ||
        profile.approval_status !== "approved"
    ) {
        await supabase.auth.signOut();

        throw new Error(
            "You do not have permission to access the administrator portal."
        );
    }

    return profile;
}


/* =========================================
   REQUIRE STUDENT ACCESS
========================================= */

export async function requireStudent() {
    const profile = await getCurrentProfile();

    if (
        !profile ||
        profile.role !== "student" ||
        profile.approval_status !== "approved"
    ) {
        await supabase.auth.signOut();
        window.location.href = "login.html";
        return null;
    }

    // Re-check maintenance on every direct student-dashboard visit.
    const { data: maintenanceRows, error: maintenanceError } =
        await supabase.rpc("get_student_portal_maintenance_status");

    if (maintenanceError) {
        console.error("Could not verify portal maintenance status:", maintenanceError);
        throw new Error(
            "The portal could not verify its availability. Please reload the page."
        );
    }

    const maintenanceStatus = Array.isArray(maintenanceRows)
        ? maintenanceRows[0]
        : maintenanceRows;

    if (maintenanceStatus?.maintenance_mode === true) {
        await supabase.auth.signOut();
        window.location.replace("maintenance.html");
        return null;
    }

    return profile;
}


/* =========================================
   REQUIRE ADMINISTRATOR ACCESS
========================================= */

export async function requireAdmin() {
    const profile = await getCurrentProfile();

    const allowedRoles = [
        "super_admin",
        "course_rep",
        "assistant_course_rep"
    ];

    if (
        !profile ||
        !allowedRoles.includes(profile.role) ||
        profile.approval_status !== "approved"
    ) {
        await supabase.auth.signOut();
        window.location.href = "admin.html";
        return null;
    }

    return profile;
}


/* =========================================
   LOGOUT
========================================= */

export async function logout() {
    await supabase.auth.signOut();
    window.location.href = "index.html";
}
    
