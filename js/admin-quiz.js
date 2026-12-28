import { supabase } from "./config.js";

let quizCourses = [];
let quizTests = [];
let activeTest = null;
let quizContainer = null;

function qEscape(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;",
        '"': "&quot;", "'": "&#039;"
    })[char]);
}

function qMessage(message, type = "success") {
    const box = quizContainer?.querySelector("#quizAdminMessage");
    if (!box) return;
    box.className = "quiz-admin-message " + type;
    box.textContent = message;
    box.hidden = false;
}

function qLoading(message = "Loading quiz management...") {
    quizContainer.innerHTML = `<div class="admin-panel"><p>${qEscape(message)}</p></div>`;
}

function qError(message) {
    quizContainer.innerHTML = `
        <div class="admin-panel">
            <h2>Quiz Management</h2>
            <div class="quiz-admin-message error">${qEscape(message)}</div>
            <button type="button" data-quiz-action="reload">Try Again</button>
        </div>`;
}

function courseLabel(course) {
    return [course.course_code, course.course_title].filter(Boolean).join(" — ");
}

export async function loadAdminQuiz(container) {
    quizContainer = container;

    if (window.currentAdminProfile?.role !== "super_admin") {
        container.innerHTML = `
            <div class="admin-panel quiz-access-denied">
                <h2>Access Restricted</h2>
                <p>Only the Super Administrator can create or manage course tests.</p>
            </div>`;
        return;
    }

    await loadQuizData();
}

async function loadQuizData() {
    qLoading();

    const [coursesResult, testsResult] = await Promise.all([
        supabase.from("courses")
            .select("id, course_code, course_title, academic_level_id, semester_id, academic_session_id, is_active")
            .order("course_code"),
        supabase.from("course_tests")
            .select("*")
            .order("created_at", { ascending: false })
    ]);

    if (coursesResult.error || testsResult.error) {
        qError((coursesResult.error || testsResult.error).message);
        return;
    }

    quizCourses = coursesResult.data || [];
    quizTests = testsResult.data || [];
    renderQuizDashboard();
}

function renderQuizDashboard() {
    const activeCount = quizTests.filter(test => test.is_published).length;

    quizContainer.innerHTML = `
        <section class="quiz-admin-page">
            <div class="quiz-admin-heading">
                <div>
                    <span class="admin-section-eyebrow">ASSESSMENT CONTROL</span>
                    <h2>Quiz Management</h2>
                    <p>Create course tests, build question banks and monitor student performance.</p>
                </div>
                <button type="button" class="quiz-primary-button" data-quiz-action="create-test">+ Create Course Test</button>
            </div>

            <div id="quizAdminMessage" class="quiz-admin-message" hidden></div>

            <div class="quiz-admin-stats">
                <article><span>Courses</span><strong>${quizCourses.length}</strong></article>
                <article><span>Course Tests</span><strong>${quizTests.length}</strong></article>
                <article><span>Published Tests</span><strong>${activeCount}</strong></article>
            </div>

            <div class="quiz-admin-list-heading">
                <div><h3>Course Test Library</h3><p>Each course has one central test and its own question bank.</p></div>
                <button type="button" class="quiz-secondary-button" data-quiz-action="reload">Refresh</button>
            </div>

            <div class="quiz-admin-test-list">
                ${quizCourses.length ? quizCourses.map(course => {
                    const test = quizTests.find(item => item.course_id === course.id);
                    return `
                        <article class="quiz-admin-course-card">
                            <div class="quiz-admin-course-info">
                                <span class="quiz-course-code">${qEscape(course.course_code || "COURSE")}</span>
                                <h3>${qEscape(course.course_title)}</h3>
                                <p>${test ? `${test.questions_per_attempt} questions per attempt · ${test.max_attempts === null ? "Unlimited attempts" : test.max_attempts + " attempts"}` : "No test has been created for this course."}</p>
                                <span class="quiz-admin-status ${test?.is_published ? "published" : "draft"}">${test ? (test.is_published ? "Published" : "Draft") : "Not created"}</span>
                            </div>
                            <div class="quiz-admin-course-actions">
                                ${test ? `
                                    <button type="button" data-quiz-action="manage-test" data-id="${test.id}">Manage Questions</button>
                                    <button type="button" data-quiz-action="edit-test" data-id="${test.id}">Settings</button>
                                    <button type="button" data-quiz-action="toggle-test" data-id="${test.id}">${test.is_published ? "Unpublish" : "Publish"}</button>
                                    <button type="button" data-quiz-action="view-results" data-id="${test.id}">View Results</button>
                                ` : `
                                    <button type="button" data-quiz-action="create-for-course" data-id="${course.id}">Create Test</button>
                                `}
                            </div>
                        </article>`;
                }).join("") : `<div class="empty-state"><h3>No courses available</h3><p>Create courses first in Course Manager.</p></div>`}
            </div>
        </section>`;

    quizContainer.querySelectorAll("[data-quiz-action]").forEach(button => {
        button.addEventListener("click", () => handleQuizAction(button));
    });
}

async function handleQuizAction(button) {
    const action = button.dataset.quizAction;
    const id = button.dataset.id;

    if (action === "reload") return loadQuizData();
    if (action === "create-test") return renderTestForm();
    if (action === "create-for-course") return renderTestForm(null, id);
    if (action === "edit-test") {
        const test = quizTests.find(item => item.id === id);
        return renderTestForm(test);
    }
    if (action === "manage-test") return loadQuestionBank(id);
    if (action === "toggle-test") return toggleTest(id);
    if (action === "view-results") return loadTestResults(id);
}

function renderTestForm(test = null, selectedCourseId = "") {
    const courseId = test?.course_id || selectedCourseId;
    quizContainer.innerHTML = `
        <section class="quiz-admin-page">
            <div class="quiz-admin-heading">
                <div><span class="admin-section-eyebrow">TEST CONFIGURATION</span><h2>${test ? "Edit Course Test" : "Create Course Test"}</h2><p>Configure the assessment for one course.</p></div>
                <button type="button" class="quiz-secondary-button" id="backQuizLibrary">← Back to Quiz Library</button>
            </div>
            <form id="quizTestForm" class="quiz-admin-form">
                <label>Course
                    <select name="course_id" required ${test ? "disabled" : ""}>
                        <option value="">Select a course</option>
                        ${quizCourses.map(course => `<option value="${course.id}" ${courseId === course.id ? "selected" : ""}>${qEscape(courseLabel(course))}</option>`).join("")}
                    </select>
                </label>
                <label>Test title
                    <input name="test_title" required maxlength="160" value="${qEscape(test?.test_title || "Course Objective Test")}">
                </label>
                <label>Instructions
                    <textarea name="instructions" rows="3" placeholder="Instructions students will see before starting.">${qEscape(test?.instructions || "")}</textarea>
                </label>
                <div class="quiz-form-grid">
                    <label>Questions per attempt
                        <input name="questions_per_attempt" type="number" min="1" max="500" value="${test?.questions_per_attempt ?? 50}" required>
                    </label>
                    <label>Duration in minutes
                        <input name="duration_minutes" type="number" min="1" max="600" value="${test?.duration_minutes ?? ""}" placeholder="Leave blank for no timer">
                    </label>
                    <label>Maximum attempts
                        <input name="max_attempts" type="number" min="1" value="${test?.max_attempts ?? ""}" placeholder="Leave blank for unlimited">
                    </label>
                </div>
                <label class="quiz-check-row"><input name="shuffle_questions" type="checkbox" ${test?.shuffle_questions !== false ? "checked" : ""}> Shuffle questions for each attempt</label>
                <label class="quiz-check-row"><input name="shuffle_options" type="checkbox" ${test?.shuffle_options !== false ? "checked" : ""}> Shuffle answer options</label>
                <p class="quiz-form-note">Tests remain available at all times after publication. A test cannot be published until its question bank contains at least the required number of questions.</p>
                <div class="quiz-form-actions">
                    <button type="button" class="quiz-secondary-button" id="cancelQuizForm">Cancel</button>
                    <button type="submit" class="quiz-primary-button">${test ? "Save Test Settings" : "Create Test"}</button>
                </div>
                <p id="quizFormError" class="quiz-form-error" hidden></p>
            </form>
        </section>`;

    quizContainer.querySelector("#backQuizLibrary").addEventListener("click", renderQuizDashboard);
    quizContainer.querySelector("#cancelQuizForm").addEventListener("click", renderQuizDashboard);
    quizContainer.querySelector("#quizTestForm").addEventListener("submit", async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const payload = {
            course_id: test ? test.course_id : data.get("course_id"),
            test_title: String(data.get("test_title") || "").trim(),
            instructions: String(data.get("instructions") || "").trim() || null,
            questions_per_attempt: Number(data.get("questions_per_attempt")),
            duration_minutes: data.get("duration_minutes") ? Number(data.get("duration_minutes")) : null,
            max_attempts: data.get("max_attempts") ? Number(data.get("max_attempts")) : null,
            shuffle_questions: data.has("shuffle_questions"),
            shuffle_options: data.has("shuffle_options"),
            created_by: window.currentAdminProfile?.id
        };

        const errorBox = form.querySelector("#quizFormError");
        if (!payload.test_title || !payload.course_id || !Number.isInteger(payload.questions_per_attempt) || payload.questions_per_attempt < 1) {
            errorBox.textContent = "Enter a valid title, course and question count.";
            errorBox.hidden = false;
            return;
        }

        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        submit.textContent = "Saving...";
        const result = test
            ? await supabase.from("course_tests").update(payload).eq("id", test.id)
            : await supabase.from("course_tests").insert(payload);
        submit.disabled = false;
        submit.textContent = test ? "Save Test Settings" : "Create Test";

        if (result.error) {
            errorBox.textContent = result.error.message;
            errorBox.hidden = false;
            return;
        }
        await loadQuizData();
    });
}

async function toggleTest(testId) {
    const test = quizTests.find(item => item.id === testId);
    if (!test) return;
    if (!test.is_published) {
        const { count, error } = await supabase.from("test_questions")
            .select("id", { count: "exact", head: true }).eq("test_id", testId);
        if (error) return alert(error.message);
        if ((count || 0) < test.questions_per_attempt) {
            return alert(`Add at least ${test.questions_per_attempt} questions before publishing this test.`);
        }
    }
    const { error } = await supabase.from("course_tests")
        .update({ is_published: !test.is_published }).eq("id", testId);
    if (error) return alert(error.message);
    await loadQuizData();
}

async function loadQuestionBank(testId) {
    const test = quizTests.find(item => item.id === testId);
    if (!test) return;
    activeTest = test;
    qLoading("Loading question bank...");
    const [{ data: questions, error }, course] = await Promise.all([
        supabase.from("test_questions").select("*").eq("test_id", testId).order("question_order"),
        Promise.resolve(quizCourses.find(item => item.id === test.course_id))
    ]);
    if (error) return qError(error.message);

    quizContainer.innerHTML = `
        <section class="quiz-admin-page">
            <div class="quiz-admin-heading">
                <div><span class="admin-section-eyebrow">QUESTION BANK</span><h2>${qEscape(courseLabel(course || {}))}</h2><p>${questions.length} questions added · ${test.questions_per_attempt} selected per attempt</p></div>
                <button type="button" class="quiz-secondary-button" id="backQuizLibrary">← Back to Quiz Library</button>
            </div>
            <div class="quiz-question-bank-toolbar">
                <div><strong>${questions.length} / ${test.questions_per_attempt} minimum</strong><p>${questions.length >= test.questions_per_attempt ? "Enough questions to publish." : "Add more questions before publishing."}</p></div>
                <button type="button" class="quiz-primary-button" id="addQuizQuestion">+ Add Question</button>
            </div>
            <div class="quiz-question-list">
                ${questions.length ? questions.map((question, index) => `
                    <article class="quiz-question-admin-card">
                        <div class="quiz-question-admin-top"><strong>Question ${index + 1}</strong><div><button type="button" data-question-edit="${question.id}">Edit</button><button type="button" class="danger" data-question-delete="${question.id}">Delete</button></div></div>
                        <p>${qEscape(question.question_text)}</p>
                        <ol type="A">
                            ${["option_a","option_b","option_c","option_d"].map((key, i) => `<li class="${question.correct_option === String.fromCharCode(65+i) ? "correct" : ""}">${qEscape(question[key])} ${question.correct_option === String.fromCharCode(65+i) ? "✓ Correct answer" : ""}</li>`).join("")}
                        </ol>
                    </article>`).join("") : `<div class="empty-state"><h3>No questions added yet</h3><p>Start building this course's question bank.</p></div>`}
            </div>
        </section>`;

    quizContainer.querySelector("#backQuizLibrary").addEventListener("click", renderQuizDashboard);
    quizContainer.querySelector("#addQuizQuestion").addEventListener("click", () => renderQuestionForm());
    quizContainer.querySelectorAll("[data-question-edit]").forEach(button => button.addEventListener("click", () => {
        const question = questions.find(item => item.id === button.dataset.questionEdit);
        renderQuestionForm(question);
    }));
    quizContainer.querySelectorAll("[data-question-delete]").forEach(button => button.addEventListener("click", async () => {
        if (!confirm("Delete this question? Existing submitted attempts will retain their saved review copy.")) return;
        const { error } = await supabase.from("test_questions").delete().eq("id", button.dataset.questionDelete);
        if (error) return alert(error.message);
        loadQuestionBank(testId);
    }));
}

function renderQuestionForm(question = null) {
    quizContainer.innerHTML = `
        <section class="quiz-admin-page">
            <div class="quiz-admin-heading"><div><span class="admin-section-eyebrow">QUESTION EDITOR</span><h2>${question ? "Edit Question" : "Add Question"}</h2><p>Four-option objective question.</p></div></div>
            <form id="quizQuestionForm" class="quiz-admin-form">
                <label>Question
                    <textarea name="question_text" rows="4" required>${qEscape(question?.question_text || "")}</textarea>
                </label>
                ${["A","B","C","D"].map(letter => `
                    <label>Option ${letter}
                        <input name="option_${letter.toLowerCase()}" required value="${qEscape(question?.["option_"+letter.toLowerCase()] || "")}">
                    </label>`).join("")}
                <label>Correct answer
                    <select name="correct_option" required>
                        ${["A","B","C","D"].map(letter => `<option value="${letter}" ${(question?.correct_option || "A") === letter ? "selected" : ""}>${letter}</option>`).join("")}
                    </select>
                </label>
                <div class="quiz-form-actions"><button type="button" class="quiz-secondary-button" id="cancelQuestion">Cancel</button><button type="submit" class="quiz-primary-button">Save Question</button></div>
                <p id="questionFormError" class="quiz-form-error" hidden></p>
            </form>
        </section>`;
    quizContainer.querySelector("#cancelQuestion").addEventListener("click", () => loadQuestionBank(activeTest.id));
    quizContainer.querySelector("#quizQuestionForm").addEventListener("submit", async event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const payload = {
            test_id: activeTest.id,
            question_text: String(data.get("question_text") || "").trim(),
            option_a: String(data.get("option_a") || "").trim(),
            option_b: String(data.get("option_b") || "").trim(),
            option_c: String(data.get("option_c") || "").trim(),
            option_d: String(data.get("option_d") || "").trim(),
            correct_option: data.get("correct_option")
        };
        const button = event.currentTarget.querySelector('button[type="submit"]');
        button.disabled = true;
        const result = question
            ? await supabase.from("test_questions").update(payload).eq("id", question.id)
            : await supabase.from("test_questions").insert(payload);
        button.disabled = false;
        if (result.error) {
            const box = event.currentTarget.querySelector("#questionFormError");
            box.textContent = result.error.message;
            box.hidden = false;
            return;
        }
        await loadQuestionBank(activeTest.id);
    });
}

async function loadTestResults(testId) {
    const test = quizTests.find(item => item.id === testId);
    qLoading("Loading student results...");
    const { data, error } = await supabase.from("test_attempts")
        .select("id, student_id, attempt_number, status, total_questions, correct_count, wrong_count, score, started_at, submitted_at, profiles:student_id(full_name, matric_no)")
        .eq("test_id", testId)
        .order("submitted_at", { ascending: false });
    if (error) return qError(error.message);

    quizContainer.innerHTML = `
        <section class="quiz-admin-page">
            <div class="quiz-admin-heading"><div><span class="admin-section-eyebrow">ASSESSMENT RESULTS</span><h2>${qEscape(test?.test_title || "Course Test")} — Results</h2><p>${data.length} recorded attempts.</p></div><button type="button" class="quiz-secondary-button" id="backQuizLibrary">← Back</button></div>
            <div class="quiz-results-table-wrap">
                <table class="quiz-results-table"><thead><tr><th>Student</th><th>Matric Number</th><th>Attempt</th><th>Score</th><th>Status</th><th>Submitted</th></tr></thead><tbody>
                ${data.length ? data.map(row => `<tr><td>${qEscape(row.profiles?.full_name || "Student")}</td><td>${qEscape(row.profiles?.matric_no || "—")}</td><td>${row.attempt_number}</td><td><strong>${Number(row.score).toFixed(2)}%</strong> (${row.correct_count}/${row.total_questions})</td><td>${qEscape(row.status)}</td><td>${row.submitted_at ? new Date(row.submitted_at).toLocaleString() : "In progress"}</td></tr>`).join("") : `<tr><td colspan="6">No attempts recorded yet.</td></tr>`}
                </tbody></table>
            </div>
        </section>`;
    quizContainer.querySelector("#backQuizLibrary").addEventListener("click", renderQuizDashboard);
}
