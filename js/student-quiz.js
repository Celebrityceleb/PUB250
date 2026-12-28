import { supabase } from "./config.js";

let quizRoot = null;
let currentAttempt = null;
let timerHandle = null;
let secondsLeft = 0;
let activeProfile = null;
let answerSaveQueue = Promise.resolve();

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
})[c]);

function stopTimer() {
    if (timerHandle) clearInterval(timerHandle);
    timerHandle = null;
}

function showError(message) {
    quizRoot.innerHTML = `
        <div class="admin-panel">
            <h2>Quiz Centre</h2>
            <p class="quiz-admin-message error">${esc(message)}</p>
            <button type="button" class="quiz-secondary-button" id="studentQuizReload">Try Again</button>
        </div>`;
    quizRoot.querySelector("#studentQuizReload")?.addEventListener("click", loadQuizCentre);
}

export async function loadStudentQuiz(container, profile) {
    quizRoot = container;
    activeProfile = profile || null;
    stopTimer();
    await loadQuizCentre();
}

async function loadQuizCentre() {
    stopTimer();
    quizRoot.innerHTML = '<div class="admin-panel"><p>Loading published course tests...</p></div>';

    const [testsResult, attemptsResult] = await Promise.all([
        supabase.from("course_tests")
            .select("id, course_id, test_title, instructions, questions_per_attempt, duration_minutes, max_attempts, is_published, courses(course_code, course_title)")
            .eq("is_published", true)
            .order("created_at", { ascending: false }),
        supabase.from("test_attempts")
            .select("id, test_id, attempt_number, status, total_questions, correct_count, wrong_count, score, started_at, submitted_at")
            .eq("student_id", activeProfile?.id)
            .order("started_at", { ascending: false })
    ]);

    const error = testsResult.error || attemptsResult.error;
    if (error) return showError(error.message);

    const tests = testsResult.data || [];
    let attempts = attemptsResult.data || [];

    // Automatically finalize attempts whose server-side time limit has passed.
    for (const attempt of attempts.filter(item => item.status === "in_progress")) {
        const test = tests.find(item => item.id === attempt.test_id);
        if (!test?.duration_minutes || !attempt.started_at) continue;
        const deadline = new Date(attempt.started_at).getTime() + Number(test.duration_minutes) * 60000;
        if (Date.now() >= deadline) {
            const { error: finalizeError } = await supabase.rpc("resume_course_test", {
                p_attempt_id: attempt.id
            });
            if (finalizeError) console.error("Could not finalize expired attempt:", finalizeError.message);
        }
    }

    // Reload statuses and scores after any expired attempts have been finalized.
    const { data: refreshedAttempts, error: refreshError } = await supabase
        .from("test_attempts")
        .select("id, test_id, attempt_number, status, total_questions, correct_count, wrong_count, score, started_at, submitted_at")
        .eq("student_id", activeProfile?.id)
        .order("started_at", { ascending: false });
    if (refreshError) return showError(refreshError.message);
    attempts = refreshedAttempts || [];

    quizRoot.innerHTML = `
        <section class="quiz-admin-page">
            <div class="quiz-admin-heading">
                <div>
                    <span class="admin-section-eyebrow">ASSESSMENT AND REVISION</span>
                    <h2>Quiz Centre</h2>
                    <p>Choose a published course test to begin. Your score and answer review will be available after submission.</p>
                </div>
                <button type="button" class="quiz-secondary-button" id="refreshStudentQuiz">Refresh</button>
            </div>
            <div class="quiz-admin-list-heading">
                <div><h3>Available Course Tests</h3><p>Tests are available whenever you are ready to take them.</p></div>
            </div>
            <div class="quiz-admin-test-list">
                ${tests.length ? tests.map(test => {
                    const course = test.courses || {};
                    const used = attempts.filter(a => a.test_id === test.id).length;
                    const remaining = test.max_attempts == null ? "Unlimited attempts" : Math.max(0, test.max_attempts - used) + " attempt(s) remaining";
                    const latest = attempts.find(a => a.test_id === test.id);
                    return `
                        <article class="quiz-admin-course-card">
                            <div class="quiz-admin-course-info">
                                <span class="quiz-course-code">${esc(course.course_code || "COURSE")}</span>
                                <h3>${esc(test.test_title || course.course_title || "Course Test")}</h3>
                                <p>${esc(course.course_title || "")}</p>
                                <p>${test.questions_per_attempt} questions · ${test.duration_minutes ? test.duration_minutes + " minutes" : "No time limit"} · ${remaining}</p>
                                ${latest && latest.status !== "in_progress" ? `<span class="quiz-admin-status published">Latest score: ${Number(latest.score || 0).toFixed(2)}%</span>` : ""}
                            </div>
                            <div class="quiz-admin-course-actions">
                                ${latest?.status === "in_progress" ? `<button type="button" data-resume-attempt="${esc(latest.id)}">Resume Test</button>` : `<button type="button" data-start-test="${esc(test.id)}" ${test.max_attempts != null && used >= test.max_attempts ? "disabled" : ""}>Start Test</button>`}
                                ${latest && latest.status !== "in_progress" ? `<button type="button" data-review-attempt="${esc(latest.id)}">Review Latest Attempt</button>` : ""}
                            </div>
                        </article>`;
                }).join("") : '<div class="empty-state"><h3>No published tests yet</h3><p>Published course tests will appear here.</p></div>'}
            </div>
            <div class="quiz-admin-list-heading"><div><h3>My Test History</h3><p>Your previous attempts and scores.</p></div></div>
            <div class="quiz-question-list">
                ${attempts.length ? attempts.map(attempt => {
                    const test = tests.find(item => item.id === attempt.test_id);
                    const course = test?.courses || {};
                    return `
                        <article class="quiz-question-admin-card">
                            <div class="quiz-question-admin-top">
                                <strong>${esc(course.course_code || "Course Test")} · Attempt ${attempt.attempt_number}</strong>
                                <span class="quiz-admin-status ${attempt.status === "submitted" || attempt.status === "expired" ? "published" : "draft"}">${esc(attempt.status)}</span>
                            </div>
                            <p>${esc(test?.test_title || course.course_title || "Course Test")}</p>
                            <p>${attempt.status === "in_progress" ? "Not yet submitted" : `Score: ${Number(attempt.score || 0).toFixed(2)}% · ${attempt.correct_count || 0} correct · ${attempt.wrong_count || 0} wrong`}</p>
                            ${attempt.status === "in_progress" ? `<button type="button" data-resume-attempt="${esc(attempt.id)}">Resume Test</button>` : `<button type="button" data-review-attempt="${esc(attempt.id)}">Review Answers</button>`}
                        </article>`;
                }).join("") : '<div class="admin-panel"><p class="admin-placeholder">You have not taken any tests yet.</p></div>'}
            </div>
        </section>`;

    quizRoot.querySelector("#refreshStudentQuiz")?.addEventListener("click", loadQuizCentre);
    quizRoot.querySelectorAll("[data-start-test]").forEach(button =>
        button.addEventListener("click", () => startTest(button.dataset.startTest)));
    quizRoot.querySelectorAll("[data-resume-attempt]").forEach(button =>
        button.addEventListener("click", () => resumeTest(button.dataset.resumeAttempt)));
    quizRoot.querySelectorAll("[data-review-attempt]").forEach(button =>
        button.addEventListener("click", () => reviewAttempt(button.dataset.reviewAttempt)));
}

async function startTest(testId) {
    if (!confirm("Start this course test now? Your attempt will begin immediately.")) return;
    quizRoot.innerHTML = '<div class="admin-panel"><p>Preparing your test...</p></div>';

    const { data, error } = await supabase.rpc("start_course_test", { p_test_id: testId });
    if (error) return showError(error.message);
    if (!data?.attempt_id || !Array.isArray(data.questions)) {
        return showError("The test could not be started because the server returned an unexpected response.");
    }

    const { data: resumed, error: resumeError } = await supabase.rpc("resume_course_test", { p_attempt_id: data.attempt_id });
    if (resumeError) return showError(resumeError.message);
    if (resumed?.expired) return renderResult(resumed, data.attempt_id, true);
    currentAttempt = resumed;
    renderAttempt();
}

async function resumeTest(attemptId) {
    quizRoot.innerHTML = '<div class="admin-panel"><p>Restoring your test...</p></div>';
    const { data, error } = await supabase.rpc("resume_course_test", { p_attempt_id: attemptId });
    if (error) return showError(error.message);
    if (data?.expired) return renderResult(data, attemptId, true);
    currentAttempt = data;
    renderAttempt();
}

function renderAttempt() {
    const attempt = currentAttempt;
    quizRoot.innerHTML = `
        <section class="quiz-admin-page">
            <div class="quiz-admin-heading">
                <div><span class="admin-section-eyebrow">TEST IN PROGRESS</span><h2>${esc(attempt.test_title)}</h2><p>Attempt ${attempt.attempt_number} · ${attempt.total_questions} questions</p></div>
                <div class="quiz-admin-status draft" id="studentQuizTimer">${attempt.duration_minutes ? "Timer starting..." : "No time limit"}</div>
            </div>
            <div class="quiz-question-list">
                ${attempt.questions.map((question, index) => `
                    <article class="quiz-question-admin-card student-quiz-question">
                        <strong>Question ${index + 1} of ${attempt.total_questions}</strong>
                        <p>${esc(question.question)}</p>
                        <div class="student-quiz-options">
                            ${(question.options || []).map(option => `
                                <label><input type="radio" name="question-${esc(question.id)}" value="${esc(option.key)}" ${question.selected_option === option.key ? "checked" : ""}>
                                    <span><strong>${esc(option.key)}.</strong> ${esc(option.text)}</span>
                                </label>`).join("")}
                        </div>
                    </article>`).join("")}
            </div>
            <div class="quiz-form-actions">
                <button type="button" class="quiz-secondary-button" id="cancelStudentTest">Exit Test</button>
                <button type="button" class="quiz-primary-button" id="submitStudentTest">Submit Test</button>
            </div>
        </section>`;

    quizRoot.querySelector("#cancelStudentTest").addEventListener("click", async () => {
        if (!confirm("Exit this test? Your current attempt will remain unsubmitted.")) return;
        stopTimer();
        currentAttempt = null;
        await loadQuizCentre();
    });
    quizRoot.querySelector("#submitStudentTest").addEventListener("click", () => submitAttempt(false));
    quizRoot.querySelectorAll('.student-quiz-options input[type="radio"]').forEach(input => {
        input.addEventListener("change", () => {
            const answers = collectCurrentAnswers();
            answerSaveQueue = answerSaveQueue.then(() => supabase.rpc("save_course_test_answers", {
                p_attempt_id: currentAttempt.attempt_id, p_answers: answers
            })).then(({ error }) => { if (error) console.error("Could not save quiz answer:", error.message); });
        });
    });

    if (attempt.duration_minutes) {
        const elapsed = Math.max(0, Math.floor((Date.now() - new Date(attempt.started_at).getTime()) / 1000));
        secondsLeft = Math.max(0, Number(attempt.duration_minutes) * 60 - elapsed);
        updateTimer();
        timerHandle = setInterval(() => {
            secondsLeft -= 1;
            updateTimer();
            if (secondsLeft <= 0) {
                stopTimer();
                submitAttempt(true);
            }
        }, 1000);
    }
}

function updateTimer() {
    const timer = quizRoot.querySelector("#studentQuizTimer");
    if (!timer) return;
    const minutes = Math.floor(Math.max(0, secondsLeft) / 60);
    const seconds = Math.max(0, secondsLeft) % 60;
    timer.textContent = "Time left: " + String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");
}

function collectCurrentAnswers() {
    return currentAttempt.questions.map(question => {
        const selected = quizRoot.querySelector(`input[name="question-${CSS.escape(question.id)}"]:checked`);
        return { question_id: question.id, selected_option: selected?.value || null };
    });
}

async function submitAttempt(autoSubmitted) {
    const button = quizRoot.querySelector("#submitStudentTest");
    if (!currentAttempt || button?.disabled) return;
    if (!autoSubmitted && !confirm("Submit your answers now? You cannot change them after submission.")) return;

    if (button) {
        button.disabled = true;
        button.textContent = "Submitting...";
    }
    stopTimer();

    await answerSaveQueue;
    const answers = collectCurrentAnswers();

    const { data, error } = await supabase.rpc("submit_course_test", {
        p_attempt_id: currentAttempt.attempt_id,
        p_answers: answers
    });

    if (error) {
        if (button) {
            button.disabled = false;
            button.textContent = "Submit Test";
        }
        return showError(error.message);
    }

    const result = data;
    const attemptId = currentAttempt.attempt_id;
    currentAttempt = null;
    renderResult(result, attemptId, autoSubmitted);
}

function renderResult(result, attemptId, autoSubmitted) {
    quizRoot.innerHTML = `
        <section class="quiz-admin-page">
            <div class="quiz-admin-heading"><div><span class="admin-section-eyebrow">ASSESSMENT RESULT</span><h2>Test Submitted</h2><p>${autoSubmitted ? "Your time expired and your answers were submitted automatically." : "Your answers have been submitted and marked."}</p></div></div>
            <div class="quiz-admin-stats">
                <article><span>Your Score</span><strong>${Number(result.score || 0).toFixed(2)}%</strong></article>
                <article><span>Correct Answers</span><strong>${result.correct_count || 0}</strong></article>
                <article><span>Wrong / Unanswered</span><strong>${result.wrong_count || 0}</strong></article>
            </div>
            <div class="quiz-form-actions">
                <button type="button" class="quiz-primary-button" id="reviewSubmittedAttempt">Review Answers</button>
                <button type="button" class="quiz-secondary-button" id="backToStudentQuiz">Back to Quiz Centre</button>
            </div>
        </section>`;
    quizRoot.querySelector("#reviewSubmittedAttempt").addEventListener("click", () => reviewAttempt(attemptId));
    quizRoot.querySelector("#backToStudentQuiz").addEventListener("click", loadQuizCentre);
}

async function reviewAttempt(attemptId) {
    quizRoot.innerHTML = '<div class="admin-panel"><p>Loading your answer review...</p></div>';
    const { data: answers, error } = await supabase.from("test_attempt_answers")
        .select("question_text_snapshot, presented_options, correct_option_snapshot, selected_option, is_correct")
        .eq("attempt_id", attemptId)
        .order("created_at", { ascending: true });
    if (error) return showError(error.message);

    quizRoot.innerHTML = `
        <section class="quiz-admin-page">
            <div class="quiz-admin-heading"><div><span class="admin-section-eyebrow">ANSWER REVIEW</span><h2>Review Your Answers</h2><p>Correct options are shown for revision. No explanatory answers are provided.</p></div><button type="button" class="quiz-secondary-button" id="backFromReview">← Quiz Centre</button></div>
            <div class="quiz-question-list">
                ${(answers || []).map((answer, index) => `
                    <article class="quiz-question-admin-card">
                        <strong>Question ${index + 1}</strong>
                        <p>${esc(answer.question_text_snapshot)}</p>
                        <ol type="A">
                            ${(answer.presented_options || []).map(option => `
                                <li class="${option.key === answer.correct_option_snapshot ? "correct" : ""}">
                                    ${esc(option.text)}
                                    ${option.key === answer.correct_option_snapshot ? " — Correct answer" : ""}
                                    ${option.key === answer.selected_option && !answer.is_correct ? " — Your answer" : ""}
                                </li>`).join("")}
                        </ol>
                        <span class="quiz-admin-status ${answer.is_correct ? "published" : "draft"}">${answer.is_correct ? "Correct" : "Incorrect / Unanswered"}</span>
                    </article>`).join("")}
            </div>
        </section>`;
    quizRoot.querySelector("#backFromReview").addEventListener("click", loadQuizCentre);
}
