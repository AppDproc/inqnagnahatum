// Տեղադրիր քո Google Apps Script Web App URL-ը՝ բոլոր սարքերից միաժամանակյա հավաքագրման համար
const SYNC_ENDPOINT_URL = "https://script.google.com/macros/s/AKfycbxuFT29sLwWfAFBPj3ftYPGRNjxIxM__9v-JTT-bIpVTwSQFzwfuTSfE5bv2-OlA8o/exec"; // օրինակ՝ "https://script.google.com/macros/s/.../exec"
const POLL_INTERVAL_MS = 10000;

const QUESTIONS = [
  { id: "knowledge", label: "Դասի գլխավոր գաղափարի ընկալում (Գիտելիք)", question: "Ես հասկացա դասի գլխավոր գաղափարը և կկարողանամ պատմել իմ բառերով։" },
  { id: "skill", label: "Գործնական կիրառում (Հմտություն)", question: "Ես կկարողացա սովորածս ինքնուրույն կիրառել գործնական աշխատանքում։" },
  { id: "attitude", label: "Հետաքրքրվածություն և ակտիվություն (Դիրքորոշում)", question: "Ես հետաքրքրությամբ լսում էի, փորձում էի և չվախեցա սխալվելուց։" },
  { id: "value", label: "Հարգանք և փոխօգնություն (Արժեք)", question: "Ես հարգում եմ ընկերներիս կարծիքը և պատրաստ եմ օգնել նրանց։" },
  { id: "comp_1", label: "Մտքերի հստակ արտահայտում (Լեզվական)", question: "Կարողացա պարզ ու գրագետ բացատրել իմ մտքերը։" },
  { id: "comp_2", label: "Սխալների ինքնուրույն ուղղում (Սովորել սովորելու)", question: "Ինքս նկատեցի սխալս և փորձեցի ուղղել առանց հուշման։" },
  { id: "comp_3", label: "Համագործակցություն և ինքնակառավարում", question: "Լավ համագործակցեցի ընկերներիս հետ և կառավարեցի հույզերս։" },
  { id: "comp_4", label: "Կանոնների պահպանում և արդարություն", question: "Պահպանեցի դասարանի կանոնները։" },
  { id: "comp_5", label: "Թվային գործիքների անվտանգ օգտագործում", question: "Ճիշտ և անվտանգ օգտագործեցի համակարգիչը, թվային նյութերը։" },
  { id: "comp_6", label: "Ստեղծագործական մոտեցում (Մշակութային)", question: "Գեղեցիկ ու ստեղծագործական մոտեցում ցուցաբերեցի աշխատանքին, ինձ շատ դուր եկավ այս աշխատանքը։" },
  { id: "comp_7", label: "Տրամաբանական վերլուծություն", question: "Տրամաբանորեն վերլուծեցի գործնական առաջադրանքի պահանջները և գտա այն կատարելու ճիշտ քայլերը։" },
  { id: "comp_8", label: "Ժամանակի և նյութերի արդյունավետ օգտագործում", question: "Արդյունավետ բաշխեցի ժամանակս։" }
];

const STORAGE_KEY = "mindbook_live_records_v1";
const CLIENT_ID_KEY = "mindbook_client_id_v1";
let remoteRecords = [];
let pollTimer = null;

document.addEventListener("DOMContentLoaded", () => {
  const dateInput = document.getElementById("lessonDate");
  const nameInput = document.getElementById("studentName");
  const filterSelect = document.getElementById("studentFilter");

  dateInput.valueAsDate = new Date();
  getOrCreateClientId();
  renderTrafficCards("questionsList", QUESTIONS);
  updateSyncBadge();

  nameInput.addEventListener("input", updateActiveStudentBanner);
  filterSelect.addEventListener("change", renderHistory);

  document.getElementById("analyzeBtn").addEventListener("click", handleAnalyze);
  document.getElementById("resetBtn").addEventListener("click", handleReset);
  document.getElementById("refreshBtn").addEventListener("click", fetchRemoteRecords);
  document.getElementById("clearHistoryBtn").addEventListener("click", handleClearHistory);

  refreshStudentFilter();
  renderHistory();

  if (SYNC_ENDPOINT_URL) {
    fetchRemoteRecords();
    pollTimer = setInterval(fetchRemoteRecords, POLL_INTERVAL_MS);
  }
});

function getOrCreateClientId() {
  let id = localStorage.getItem(CLIENT_ID_KEY);
  if (!id) {
    id = "dev_" + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(CLIENT_ID_KEY, id);
  }
  return id;
}

function updateSyncBadge(stateText) {
  const badge = document.getElementById("syncStatusBadge");
  if (stateText) {
    badge.textContent = stateText;
    return;
  }
  badge.textContent = SYNC_ENDPOINT_URL ? "🟢 Համաժամանակյա ռեժիմ" : "⏳ Տեղային ռեժիմ";
}

function normalizeStudentKey(name) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function getMergedRecords() {
  const local = getLocalRecords();
  const map = new Map();
  [...remoteRecords, ...local].forEach(r => {
    if (r && r.id) map.set(r.id, r);
  });
  return Array.from(map.values()).sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0));
}

function updateActiveStudentBanner() {
  const name = document.getElementById("studentName").value.trim();
  const banner = document.getElementById("activeStudentBanner");
  if (!name) {
    banner.classList.add("hidden");
    banner.textContent = "";
    return;
  }
  const count = getMergedRecords().filter(r => r.studentKey === normalizeStudentKey(name)).length;
  banner.classList.remove("hidden");
  banner.textContent = `Ակտիվ սովորող՝ ${name} • Առանձին գրառումներ՝ ${count}`;
}

function renderTrafficCards(containerId, items) {
  const container = document.getElementById(containerId);
  container.innerHTML = items
    .map(
      item => `
      <div class="game-card">
        <div class="card-q">${item.question}</div>
        <div class="choice-row" role="radiogroup" aria-label="${item.label}">
          <label class="choice-btn">
            <input type="radio" name="${item.id}" value="green" />
            <span class="choice-face">
              <span class="light-dot dot-green"></span>
              <span class="choice-title">Կանաչ</span>
              <span class="choice-sub">Լիովին հասկացա / Անկախ</span>
            </span>
          </label>
          <label class="choice-btn">
            <input type="radio" name="${item.id}" value="yellow" />
            <span class="choice-face">
              <span class="light-dot dot-yellow"></span>
              <span class="choice-title">Դեղին</span>
              <span class="choice-sub">Մասամբ / Հուշումով</span>
            </span>
          </label>
          <label class="choice-btn">
            <input type="radio" name="${item.id}" value="red" />
            <span class="choice-face">
              <span class="light-dot dot-red"></span>
              <span class="choice-title">Կարմիր</span>
              <span class="choice-sub">Դժվարացա</span>
            </span>
          </label>
        </div>
      </div>
    `
    )
    .join("");
}

async function handleAnalyze() {
  const rawName = document.getElementById("studentName").value.trim().replace(/\s+/g, " ");
  if (!rawName) {
    alert("Խնդրում եմ գրիր քո անուն ազգանունը։");
    document.getElementById("studentName").focus();
    return;
  }

  const date = document.getElementById("lessonDate").value || new Date().toISOString().split("T")[0];
  const sessionCode = document.getElementById("sessionCode").value.trim() || "Ընդհանուր";

  const answers = {};
  const results = [];
  QUESTIONS.forEach(item => {
    const checked = document.querySelector(`input[name="${item.id}"]:checked`);
    if (checked) {
      answers[item.id] = checked.value;
      results.push({ id: item.id, label: item.label, value: checked.value });
    }
  });

  if (results.length < 3) {
    alert("Խնդրում եմ նշել լուսացույցի գույները գոնե 3 հարցի դիմաց։");
    return;
  }

  const analysis = createTeacherAnalysis(rawName, results);
  displayFeedback(analysis);

  const record = {
    id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    clientId: getOrCreateClientId(),
    submittedAt: Date.now(),
    studentName: rawName,
    studentKey: normalizeStudentKey(rawName),
    sessionCode,
    date,
    answers,
    percent: analysis.percent,
    total: analysis.total,
    green: analysis.greenCount,
    yellow: analysis.yellowCount,
    red: analysis.redCount,
    scoreBadgeText: analysis.scoreBadgeText,
    badgeBg: analysis.badgeBg,
    badgeColor: analysis.badgeColor,
    honestyText: analysis.honestyText,
    intro: analysis.intro
  };

  const localRecords = getLocalRecords();
  localRecords.unshift(record);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(localRecords.slice(0, 300)));

  if (SYNC_ENDPOINT_URL) {
    await sendRecordToRemote(record);
    await fetchRemoteRecords();
  }

  refreshStudentFilter();
  document.getElementById("studentFilter").value = record.studentKey;
  updateActiveStudentBanner();
  renderHistory();
}

async function sendRecordToRemote(record) {
  try {
    updateSyncBadge("🔄 Ուղարկվում է...");
    await fetch(SYNC_ENDPOINT_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "submit", record })
    });
    updateSyncBadge("🟢 Համաժամանակյա ռեժիմ");
  } catch (err) {
    updateSyncBadge("⚠️ Սինք սխալ (տեղային պահված)");
  }
}

async function fetchRemoteRecords() {
  if (!SYNC_ENDPOINT_URL) return;
  try {
    const res = await fetch(`${SYNC_ENDPOINT_URL}?action=list`, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.records)) {
      remoteRecords = data.records;
      updateSyncBadge("🟢 Համաժամանակյա ռեժիմ");
      refreshStudentFilter();
      updateActiveStudentBanner();
      renderHistory();
    }
  } catch (err) {
    updateSyncBadge("⚠️ Կապի սխալ");
  }
}

function createTeacherAnalysis(name, results) {
  const total = results.length;
  const greenCount = results.filter(r => r.value === "green").length;
  const yellowCount = results.filter(r => r.value === "yellow").length;
  const redCount = results.filter(r => r.value === "red").length;

  const earned = greenCount * 2 + yellowCount * 1;
  const percent = Math.round((earned / (total * 2)) * 100);

  const honestyText =
    redCount > 0 || yellowCount > 0
      ? "💎 Անկեղծ ինքնագնահատում (նկատված են դեղին/կարմիր գոտիներ)"
      : "🌟 Առավելագույն վստահություն (բոլոր նշվածները կանաչ են)";

  let scoreBadgeText = "";
  let badgeBg = "";
  let badgeColor = "";
  let intro = "";

  if (percent >= 80) {
    scoreBadgeText = `🟢 Գերազանց է (${percent}%)`;
    badgeBg = "#dcfce7";
    badgeColor = "#166534";
    intro = `Հիանալի՛ է, <strong>${name}</strong>։ Այս դասին քո գնահատականների մեծ մասը կանաչ գոտում է՝ ցույց տալով ինքնուրույնություն և վստահություն։`;
  } else if (percent >= 50) {
    scoreBadgeText = `🟡 Միջինից բարձր առաջընթաց (${percent}%)`;
    badgeBg = "#fef9c3";
    badgeColor = "#854d0e";
    intro = `Լավ աշխատանք է, <strong>${name}</strong>։ Դասի հիմնական մասը դու յուրացրել ես, իսկ դեղին և կարմիր նշումները հստակ ցույց են տալիս, թե որտեղ է պետք լրացուցիչ աջակցություն։`;
  } else {
    scoreBadgeText = `🔴 Աջակցության կարիք (${percent}%)`;
    badgeBg = "#fee2e2";
    badgeColor = "#991b1b";
    intro = `Շնորհակալություն անկեղծ գնահատման համար, <strong>${name}</strong>։ Կարմիր և դեղին նշումները ցույց են տալիս, թե որ հատվածներում է պետք կրկնել ու աջակցել։`;
  }

  return { percent, total, greenCount, yellowCount, redCount, scoreBadgeText, badgeBg, badgeColor, honestyText, intro };
}

function updateDonutChart(a) {
  const radius = 64;
  const circumference = 2 * Math.PI * radius;

  const gLen = (a.greenCount / Math.max(a.total, 1)) * circumference;
  const yLen = (a.yellowCount / Math.max(a.total, 1)) * circumference;
  const rLen = (a.redCount / Math.max(a.total, 1)) * circumference;

  const donutGreen = document.getElementById("donutGreen");
  const donutYellow = document.getElementById("donutYellow");
  const donutRed = document.getElementById("donutRed");

  donutGreen.setAttribute("stroke-dasharray", `${gLen} ${circumference}`);
  donutGreen.setAttribute("stroke-dashoffset", "0");

  donutYellow.setAttribute("stroke-dasharray", `${yLen} ${circumference}`);
  donutYellow.setAttribute("stroke-dashoffset", `${-gLen}`);

  donutRed.setAttribute("stroke-dasharray", `${rLen} ${circumference}`);
  donutRed.setAttribute("stroke-dashoffset", `${-(gLen + yLen)}`);

  document.getElementById("donutPercent").textContent = `${a.percent}%`;
}

function displayFeedback(a) {
  const box = document.getElementById("teacherFeedbackBox");
  const scoreBadge = document.getElementById("overallScoreBadge");
  const honestyBadge = document.getElementById("honestyBadge");

  scoreBadge.textContent = a.scoreBadgeText;
  scoreBadge.style.backgroundColor = a.badgeBg;
  scoreBadge.style.color = a.badgeColor;
  honestyBadge.textContent = a.honestyText;

  document.getElementById("statGreen").textContent = `🟢 Կանաչ՝ ${a.greenCount}`;
  document.getElementById("statYellow").textContent = `🟡 Դեղին՝ ${a.yellowCount}`;
  document.getElementById("statRed").textContent = `🔴 Կարմիր՝ ${a.redCount}`;

  updateDonutChart(a);
  document.getElementById("feedbackSummary").innerHTML = a.intro;

  box.classList.remove("hidden");
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function handleReset() {
  document.querySelectorAll('input[type="radio"]').forEach(r => (r.checked = false));
  document.getElementById("teacherFeedbackBox").classList.add("hidden");
}

function handleClearHistory() {
  const filterVal = document.getElementById("studentFilter").value;
  const local = getLocalRecords();

  if (filterVal === "__ALL__") {
    if (!confirm("Ջնջե՞լ այս սարքի տեղային պահպանված գնահատումները։")) return;
    localStorage.removeItem(STORAGE_KEY);
  } else {
    if (!confirm("Ջնջե՞լ այս սարքից ընտրված սովորողի գնահատումները։")) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(local.filter(r => r.studentKey !== filterVal)));
  }

  refreshStudentFilter();
  document.getElementById("studentFilter").value = "__ALL__";
  updateActiveStudentBanner();
  renderHistory();
}

function getLocalRecords() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch (e) {
    return [];
  }
}

function refreshStudentFilter() {
  const select = document.getElementById("studentFilter");
  const current = select.value;
  const records = getMergedRecords();

  const uniqueMap = new Map();
  records.forEach(r => {
    if (r.studentKey && !uniqueMap.has(r.studentKey)) {
      uniqueMap.set(r.studentKey, r.studentName);
    }
  });

  select.innerHTML =
    '<option value="__ALL__">Բոլոր սովորողները</option>' +
    Array.from(uniqueMap.entries())
      .map(([key, name]) => `<option value="${key}">${name}</option>`)
      .join("");

  if (current && Array.from(select.options).some(o => o.value === current)) {
    select.value = current;
  }
}

function loadRecordIntoForm(recordId) {
  const rec = getMergedRecords().find(r => r.id === recordId);
  if (!rec) return;

  document.getElementById("studentName").value = rec.studentName;
  document.getElementById("lessonDate").value = rec.date;
  if (rec.sessionCode) document.getElementById("sessionCode").value = rec.sessionCode;

  document.querySelectorAll('input[type="radio"]').forEach(r => (r.checked = false));
  Object.entries(rec.answers || {}).forEach(([qId, val]) => {
    const radio = document.querySelector(`input[name="${qId}"][value="${val}"]`);
    if (radio) radio.checked = true;
  });

  displayFeedback({
    percent: rec.percent,
    total: rec.total || (rec.green + rec.yellow + rec.red),
    greenCount: rec.green,
    yellowCount: rec.yellow,
    redCount: rec.red,
    scoreBadgeText: rec.scoreBadgeText,
    badgeBg: rec.badgeBg,
    badgeColor: rec.badgeColor,
    honestyText: rec.honestyText,
    intro: rec.intro
  });
  updateActiveStudentBanner();
}

function renderHistory() {
  const container = document.getElementById("historyList");
  const filterKey = document.getElementById("studentFilter").value;
  const allRecords = getMergedRecords();
  const filtered = allRecords.filter(r => filterKey === "__ALL__" || r.studentKey === filterKey);

  const uniqueStudents = new Set(allRecords.map(r => r.studentKey)).size;
  document.getElementById("liveStatsText").textContent =
    `Ստացված պատասխաններ՝ ${allRecords.length} • Առանձին սովորողներ՝ ${uniqueStudents}`;

  if (filtered.length === 0) {
    container.innerHTML = '<p class="empty-msg">Դեռ պահպանված գրառումներ չկան։</p>';
    return;
  }

  container.innerHTML = filtered
    .map(
      h => `
      <div class="history-item">
        <div class="history-top">
          <span>👤 ${h.studentName} • 🏷️ ${h.sessionCode || "Ընդհանուր"} • 📅 ${h.date}</span>
          <span>Արդյունք՝ ${h.percent}%</span>
        </div>
        <div style="font-size: 0.9rem; color: #475569;">
          🟢 Կանաչ՝ ${h.green} • 🟡 Դեղին՝ ${h.yellow} • 🔴 Կարմիր՝ ${h.red}
        </div>
        <div class="history-actions">
          <button type="button" class="btn-mini" onclick="loadRecordIntoForm('${h.id}')">Դիտել այս գրառումը</button>
        </div>
      </div>
    `
    )
    .join("");
}
