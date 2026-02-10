/* J277 Revision — static keyword-based marking (no external APIs) */

const $ = (sel) => document.querySelector(sel);

const state = {
  data: null,
  sectionId: null,
  currentSet: [],
};

function escapeHtml(s){
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function normalise(s){
  return String(s ?? "")
    .toLowerCase()
    .replace(/\r/g, "")
    .replace(/[^a-z0-9\s\(\)\-']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pickRandom(arr, n){
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(n, copy.length));
}

function buildSectionOptions(){
  const sel = $("#sectionSelect");
  sel.innerHTML = "";
  for (const s of state.data.sections){
    const opt = document.createElement("option");
    opt.value = s.id;
    opt.textContent = s.title;
    sel.appendChild(opt);
  }
  sel.value = state.data.sections[0]?.id ?? "";
}

function updateSectionMeta(){
  const id = $("#sectionSelect").value;
  const count = (state.data.questions[id] ?? []).length;
  $("#sectionMeta").textContent = count
    ? `Question bank size for this section: ${count} item(s).`
    : "No questions found for this section.";
}

function renderQuestionSet(){
  const list = $("#questionList");
  list.innerHTML = "";

  state.currentSet.forEach((q, idx) => {
    const card = document.createElement("div");
    card.className = "card";

    const prompt = q.prompt?.trim()
      ? q.prompt.trim()
      : "(Question text could not be extracted reliably from the PDF for this item — use the mark scheme hints below after marking.)";

    card.innerHTML = `
      <div class="card__top">
        <div>
          <div class="badge">Q${idx + 1} • ${escapeHtml(q.id)} • ${q.marks} mark(s)</div>
        </div>
      </div>

      <div class="qtext">${escapeHtml(prompt)}</div>

      <label class="label" for="ans_${idx}">Your answer</label>
      <textarea id="ans_${idx}" placeholder="Type your answer here..."></textarea>

      <p class="small">Tip: Write in full sentences and use key terminology.</p>
    `;
    list.appendChild(card);
  });

  $("#quiz").classList.remove("hidden");
  $("#results").classList.add("hidden");
}

function markOne(q, studentText){
  const norm = normalise(studentText);

  const keywords = (q.keywords ?? []).map(k => normalise(k)).filter(Boolean);
  const unique = [...new Set(keywords)];

  let hits = 0;
  const hitWords = [];
  for (const k of unique){
    // simple contains check + support for variants (plural/suffix)
    const re = new RegExp(`\\b${k.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}(s|es|ed|ing)?\\b`, "i");
    if (re.test(norm)){
      hits++;
      hitWords.push(k);
    }
  }

  const m = Number(q.marks || 1);

  let awarded = 0;
  if (m === 1){
    awarded = hits >= 1 ? 1 : 0;
  } else {
    const denom = Math.max(3, unique.length);
    const ratio = hits / denom;
    // scale ratio slightly so students aren't punished for small keyword lists
    awarded = Math.round(Math.min(1, ratio * 1.35) * m);
    if (hits > 0 && awarded === 0) awarded = 1;
    if (awarded > m) awarded = m;
  }

  const missing = unique.filter(k => !hitWords.includes(k)).slice(0, 8);

  const feedback = [];
  if (!studentText.trim()){
    feedback.push("You left this blank. Try writing something even if you're unsure — you can often pick up marks for key terms.");
  } else if (awarded === m){
    feedback.push("Strong answer — you’ve hit the key ideas the mark scheme is looking for.");
  } else if (awarded === 0){
    feedback.push("Not quite there yet. Your answer is missing the key terminology/ideas expected for this question.");
  } else {
    feedback.push("Decent start. You’ve included some key ideas, but you can push this further for full marks.");
  }

  if (missing.length){
    feedback.push(`To improve, try mentioning: ${missing.join(", ")}.`);
  }

  if (q.guidance){
    feedback.push(`Examiner guidance: ${q.guidance}`);
  }

  return {
    awarded,
    max: m,
    hits,
    keywords: unique,
    missing,
    feedback,
  };
}

function renderResults(marked){
  const total = marked.reduce((a, x) => a + x.result.awarded, 0);
  const maxTotal = marked.reduce((a, x) => a + x.result.max, 0);

  const pct = maxTotal ? Math.round((total / maxTotal) * 100) : 0;

  let note = "Keep going — consistency is what wins GCSEs.";
  if (pct >= 85) note = "Excellent. Now focus on exam technique and precision.";
  else if (pct >= 65) note = "Solid. Your next step is to be more specific with key terms.";
  else if (pct >= 40) note = "You’re building. Revisit the topic notes, then try another set.";
  else note = "Start with definitions and core terms. Then practise again straight away.";

  $("#overall").innerHTML = `
    <div class="overall__score">Score: ${total} / ${maxTotal} (${pct}%)</div>
    <div class="overall__note">${escapeHtml(note)}</div>
  `;

  const list = $("#resultsList");
  list.innerHTML = "";

  marked.forEach((m, idx) => {
    const q = m.question;
    const r = m.result;

    const badgeClass = r.awarded === r.max ? "badge--good" : (r.awarded === 0 ? "badge--warn" : "");
    const prompt = q.prompt?.trim() ? q.prompt.trim() : "(Question text unavailable for this item.)";

    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div class="card__top">
        <div class="badge ${badgeClass}">Q${idx + 1} • ${escapeHtml(q.id)} • ${r.awarded}/${r.max}</div>
        <button class="btn btn--ghost" type="button" data-toggle="${idx}">Show mark scheme</button>
      </div>

      <div class="qtext">${escapeHtml(prompt)}</div>

      <div class="details">
        <div><strong>Your answer:</strong></div>
        <div class="qtext">${escapeHtml(m.answer || "(blank)")}</div>

        <div><strong>Feedback:</strong></div>
        <ul>
          ${r.feedback.map(f => `<li>${escapeHtml(f)}</li>`).join("")}
        </ul>

        <div class="markscheme hidden" id="ms_${idx}">
          <div class="small"><strong>Indicative content (from mark scheme):</strong></div>
          <div class="qtext">${escapeHtml(q.markscheme || "")}</div>
          ${q.keywords?.length ? `<div class="small"><strong>Key terms:</strong> ${escapeHtml(q.keywords.join(", "))}</div>` : ""}
        </div>
      </div>
    `;
    list.appendChild(card);
  });

  // toggle buttons
  list.querySelectorAll("[data-toggle]").forEach(btn => {
    btn.addEventListener("click", () => {
      const idx = btn.getAttribute("data-toggle");
      const el = document.getElementById(`ms_${idx}`);
      const hidden = el.classList.toggle("hidden");
      btn.textContent = hidden ? "Show mark scheme" : "Hide mark scheme";
    });
  });

  $("#results").classList.remove("hidden");
  $("#quiz").classList.add("hidden");
  window.scrollTo({ top: $("#results").offsetTop - 10, behavior: "smooth" });
}

async function init(){
  const res = await fetch("data/questions.json");
  state.data = await res.json();

  buildSectionOptions();
  updateSectionMeta();

  $("#sectionSelect").addEventListener("change", updateSectionMeta);

  $("#btnStart").addEventListener("click", () => {
    state.sectionId = $("#sectionSelect").value;
    const pool = state.data.questions[state.sectionId] ?? [];
    const n = Math.max(1, Math.min(5, Number($("#questionCount").value || 5)));
    state.currentSet = pickRandom(pool, n);
    renderQuestionSet();
    window.scrollTo({ top: $("#quiz").offsetTop - 10, behavior: "smooth" });
  });

  $("#btnNewSet").addEventListener("click", () => {
    if (!state.sectionId) return;
    const pool = state.data.questions[state.sectionId] ?? [];
    const n = Math.max(1, Math.min(5, Number($("#questionCount").value || 5)));
    state.currentSet = pickRandom(pool, n);
    renderQuestionSet();
  });

  $("#btnSubmit").addEventListener("click", () => {
    const marked = state.currentSet.map((q, idx) => {
      const ans = document.getElementById(`ans_${idx}`)?.value ?? "";
      const result = markOne(q, ans);
      return { question: q, answer: ans, result };
    });
    renderResults(marked);
  });

  $("#btnReset").addEventListener("click", () => {
    state.sectionId = null;
    state.currentSet = [];
    $("#quiz").classList.add("hidden");
    $("#results").classList.add("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  $("#btnPrint").addEventListener("click", () => window.print());

  const dlg = $("#helpDialog");
  $("#btnHelp").addEventListener("click", () => dlg.showModal());
}

init().catch(err => {
  console.error(err);
  alert("Failed to load question bank. Check that you are serving the site (GitHub Pages) and that data/questions.json exists.");
});
