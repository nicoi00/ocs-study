(() => {
const $ = (s, el = document) => el.querySelector(s);
const app = $("#app");
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = a => a[Math.floor(Math.random() * a.length)];
const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
const DAY = 864e5;
const isoDay = (d = new Date()) => { const x = new Date(d); x.setHours(12, 0, 0, 0); return x.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00") - new Date(a + "T12:00")) / DAY);
const today = () => isoDay();

// ---------- saved progress ----------
// Course state: all of this is filled in by initCourse() once a pack loads.
let OCS = null, KEY = "", S = {}, ITEMS = [], PLAN = [], ALL = [], CATS = [], REQ = "";
const fresh = () => { S.box ??= {}; S.rec ??= {}; S.seq ??= {}; S.drillBest ??= 0; S.last ??= {}; S.board ??= {}; S.idv ??= 0;
  S.drive ??= {}; S.drive.mode ??= "board"; S.drive.pace ??= "normal";
  S.drive.set ??= "started"; S.drive.rate ??= 1; S.drive.loop ??= true; S.drive.voiceName ??= ""; S.drive.voice ??= true; S.drive.carbtn ??= false; };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

// ---------- the memorization items (everything you recite) ----------
const item = id => ITEMS.find(x => x.id === id);
const wc = it => it.lines.join(" ").split(/\s+/).length;
function status(id) {
  const b = S.board[id], r = S.rec[id] || 0;
  if ((b && b.r === "perfect") || r >= 95) return (b && b.r !== "perfect") ? "learning" : "solid";
  return (S.last[id] || r) ? "learning" : "new";
}
const touch = id => { S.last[id] = today(); save(); };

// 9-day plan: hardest/longest items get their own days, then full mock boards.
// the course's own plan arrives with its pack (see initCourse)

// ---------- routing ----------
let cleanup = null;
function go(v, ...args) {
  if (cleanup) { cleanup(); cleanup = null; }
  document.querySelectorAll("#nav button").forEach(b => b.classList.toggle("on", b.dataset.v === v));
  ({ plan, recite, board, cards, order, drill, drive, kit })[v](...args);
  window.scrollTo(0, 0);
}
$("#nav").onclick = e => { if (e.target.dataset.v) go(e.target.dataset.v); };
const rk = ref => `<span class="tag rk">★ ${esc(ref)}</span>`;
const itemBtn = (it, extra = "") => `<button class="item" data-learn="${it.id}"><span class="dot ${status(it.id)}"></span><span class="grow">${esc(it.title)} <small>· ${wc(it)} words</small></span>${extra}<span class="tag">${esc(it.ref)}</span></button>`;
const wireItems = root => root.querySelectorAll("[data-learn]").forEach(b => b.onclick = () => go("recite", b.dataset.learn));

// ---------- PLAN (home) ----------
// A course pack may carry a `track` (stages of preparation) or a `plan` (a
// countdown of days). Board prep wants days; getting ready to attend a course
// wants stages, because nothing about it is due on one date.
function plan() {
  return OCS.track ? planTrack() : planDays();
}

// A fact counts as known once it has been answered right twice running in
// cards (Leitner box 2), an item once it is board-ready, a checklist row once
// it is ticked. Different kinds of ready, one bar.
const KNOWN_BOX = 2;
function stageParts(st) {
  const cats = st.cats || [];
  const facts = cats.length ? ALL.filter(c => cats.includes(c.cat)) : [];
  const lists = (st.lists || []).map(id => (OCS.checklists || []).find(l => l.id === id)).filter(Boolean);
  const items = st.items === "*" ? ITEMS : (st.items || []).map(item).filter(Boolean);
  return { facts, lists, items };
}
function stageCount(st) {
  const { facts, lists, items } = stageParts(st);
  let done = 0, total = 0;
  facts.forEach(f => { total++; if (box(f.id) >= KNOWN_BOX) done++; });
  items.forEach(it => { total++; if (status(it.id) === "solid") done++; });
  lists.forEach(l => { const [d, n] = ckCount(l); done += d; total += n; });
  return [done, total];
}

function planTrack() {
  const T = OCS.track, stages = T.stages || [];
  const counts = stages.map(stageCount);
  // A checklist may belong to more than one stage (the room list is both an
  // arrival task and a daily standard). Stages may each count it, but the
  // headline is distinct things to do, so count every unit once.
  const seen = new Map();
  stages.forEach(st => {
    const { facts, lists, items } = stageParts(st);
    facts.forEach(f => seen.set("f:" + f.id, box(f.id) >= KNOWN_BOX));
    items.forEach(it => seen.set("i:" + it.id, status(it.id) === "solid"));
    lists.forEach(l => l.groups.forEach(g => g.items.forEach(i =>
      seen.set("c:" + ckKey(l.id, i.t), ckOn(l.id, i.t)))));
  });
  const total = seen.size;
  const done = [...seen.values()].filter(Boolean).length;
  const open = S.stageOpen || stages.find((s, i) => counts[i][0] < counts[i][1])?.id || stages[0].id;

  app.innerHTML = `
    <div class="hero">
      <h2 style="margin:0">${esc(T.title || "Getting ready")}</h2>
      <p class="sub" style="margin:6px 0 10px">${esc(T.sub || "")}</p>
      <div class="stat"><span>${done} of ${total} done</span><span>${pct(done, total)}%</span></div>
      <div class="bar"><i style="width:${pct(done, total)}%"></i></div>
    </div>

    ${stages.map((st, i) => {
      const [d, n] = counts[i];
      const { facts, lists, items } = stageParts(st);
      const isOpen = st.id === open;
      return `<details class="day ${d === n && n ? "done" : ""}" ${isOpen ? "open" : ""} data-stage="${esc(st.id)}">
        <summary>
          <span class="dot ${n && d === n ? "solid" : d ? "learning" : ""}"></span>
          <span class="grow">${i + 1}. ${esc(st.t)}</span>
          <span class="muted" style="font-weight:400;font-size:13px">${d}/${n}</span>
        </summary>
        <p class="sub" style="margin:8px 0 10px">${esc(st.why || "")}</p>
        ${lists.length ? `<div class="srow"><span class="slab">Checklists</span><div class="schips">${
          lists.map(l => { const [ld, ln] = ckCount(l);
            return `<button class="chip${ld === ln ? " on" : ""}" data-list="${esc(l.id)}">${esc(l.title)} <small>${ld}/${ln}</small></button>`;
          }).join("")}</div></div>` : ""}
        ${(st.cats || []).length ? `<div class="srow"><span class="slab">Cards</span><div class="schips">${
          (st.cats || []).map(c => {
            const pool = ALL.filter(x => x.cat === c);
            const k = pool.filter(x => box(x.id) >= KNOWN_BOX).length;
            return `<button class="chip${k === pool.length ? " on" : ""}" data-cat="${esc(c)}">${esc(c)} <small>${k}/${pool.length}</small></button>`;
          }).join("")}</div></div>` : ""}
        ${items.length ? `<div class="srow"><span class="slab">Recite</span><div class="schips">
            <button class="chip" data-mock="1">Mock board (${items.length} items)</button>
          </div></div>
          <div class="items">${items.filter(it => status(it.id) !== "solid").slice(0, 8).map(it => itemBtn(it)).join("")}</div>
          ${items.every(it => status(it.id) === "solid") ? `<p class="muted" style="margin:6px 0 0">All ${items.length} are board-ready. Keep them warm.</p>` : ""}` : ""}
      </details>`;
    }).join("")}

    <div class="card" style="margin-top:18px">
      <h3>Making it stick</h3>
      <ol class="tips">
        <li><b>Say it out loud.</b> You will be asked for this standing up, not on paper. Speaking and hearing yourself trains the delivery as well as the words.</li>
        <li><b>Test, don't reread.</b> Rereading feels productive and barely sticks. Pulling it from memory, even when you fail, is what builds it.</li>
        <li><b>Space it out.</b> Two or three short sessions a day beat one long one. Review before sleep.</li>
        <li><b>Walk the room.</b> For the locker and packing lists, stand in front of the real thing with the checklist open. Reading it on the couch proves nothing.</li>
        <li><b>Learn where the lines are.</b> For honor and dismissal, you are not memorizing trivia \u2014 you are learning what ends a career before it starts.</li>
      </ol>
      <p class="muted" style="font-size:14px;margin:0">A card counts once you have answered it right twice running. An item counts once it is board-ready.</p>
    </div>
    <div class="row"><button class="btn ghost sm" id="reset">Reset all progress</button></div>`;

  wireItems(app);
  app.querySelectorAll("details[data-stage]").forEach(d => d.addEventListener("toggle", () => {
    if (d.open) { S.stageOpen = d.dataset.stage; save(); }
  }));
  app.querySelectorAll("[data-list]").forEach(b => b.onclick = e => { e.preventDefault(); go("kit", b.dataset.list); });
  app.querySelectorAll("[data-cat]").forEach(b => b.onclick = e => { e.preventDefault(); go("cards", b.dataset.cat); });
  app.querySelectorAll("[data-mock]").forEach(b => b.onclick = e => { e.preventDefault(); go("board", "started"); });
  $("#reset").onclick = () => { if (confirm("Reset ALL saved progress?")) { S = {}; fresh(); save(); plan(); } };
}

function planDays() {
  if (!S.planStart) { S.planStart = today(); S.boardDate = isoDay(Date.now() + 9 * DAY); save(); }
  const dayN = Math.min(PLAN.length, Math.max(1, daysBetween(S.planStart, today()) + 1));
  const left = daysBetween(today(), S.boardDate);
  const learnedIds = [...new Set(PLAN.slice(0, dayN - 1).flatMap(d => d.ids))];
  const todayIds = PLAN[dayN - 1].ids;
  const review = learnedIds.filter(id => !todayIds.includes(id))
    .filter(id => status(id) !== "solid" || S.last[id] !== today() && daysBetween(S.last[id] || S.planStart, today()) >= 2)
    .sort((a, b) => ({ new: 0, learning: 1, solid: 2 }[status(a)] - { new: 0, learning: 1, solid: 2 }[status(b)]));
  const solid = ITEMS.filter(it => status(it.id) === "solid").length;
  const learning = ITEMS.filter(it => status(it.id) === "learning").length;
  const totalWords = ITEMS.reduce((n, it) => n + wc(it), 0);

  app.innerHTML = `
    <div class="hero">
      <div class="row" style="justify-content:space-between">
        <span class="tag rk">★ ${esc(OCS.reqLabel || "Required Knowledge")}</span>
        <span class="muted" style="font-size:14px">Board date <input type="date" id="bd" value="${S.boardDate}"></span>
      </div>
      <h2 style="margin-top:10px">Day ${dayN} of ${PLAN.length}: ${esc(PLAN[dayN - 1].t)}</h2>
      <p class="sub" style="margin:0 0 10px">${left > 0 ? `${left} day${left > 1 ? "s" : ""} to your board.` : left === 0 ? "Board day. You've got this." : "Board date has passed. Set a new one."} ${ITEMS.length} items, about ${totalWords} words.</p>
      <div class="stat"><span><span class="dot solid"></span>Board-ready ${solid} · <span class="dot learning"></span>Learning ${learning}</span><span>${pct(solid, ITEMS.length)}%</span></div>
      <div class="bar"><i style="width:${pct(solid, ITEMS.length)}%"></i></div>
    </div>

    <div class="card req">
      <h3>1. Learn today's new items</h3>
      ${PLAN[dayN - 1].note ? `<p class="sub" style="margin:0 0 6px">${esc(PLAN[dayN - 1].note)}</p>` : ""}
      ${todayIds.length ? `<div class="items">${todayIds.map(id => itemBtn(item(id))).join("")}</div>` : `<p class="muted">No new items. Today is all about mock boards.</p>`}
    </div>
    <div class="card">
      <h3>2. Review earlier items out loud</h3>
      ${review.length ? `<div class="items">${review.map(id => itemBtn(item(id))).join("")}</div>
        <div class="row" style="margin-top:10px"><button class="btn" id="revBoard">Mock board on these (${review.length})</button></div>`
        : `<p class="muted" style="margin:0">${dayN === 1 ? "Nothing to review yet on day 1." : "Nothing due. Everything earlier is board-ready."}</p>`}
    </div>
    <div class="card">
      <h3>3. Finish with a mock board</h3>
      <p class="sub" style="margin:0 0 10px">Random calls, out loud, from everything you've started. Do one at night before bed.</p>
      <button class="btn" id="mock">Start mock board</button>
    </div>

    <h3 style="margin-top:22px">Full plan</h3>
    ${PLAN.map((d, i) => `<details class="day ${i + 1 === dayN ? "today" : ""}" ${i + 1 === dayN ? "open" : ""}>
      <summary>Day ${i + 1} · ${esc(d.t)} ${d.ids.length ? `<span class="muted" style="font-weight:400;font-size:13px">${d.ids.filter(id => status(id) === "solid").length}/${d.ids.length} ready</span>` : ""}</summary>
      ${d.note ? `<p class="sub" style="margin:6px 0">${esc(d.note)}</p>` : ""}
      ${d.ids.length ? `<div class="items">${d.ids.map(id => itemBtn(item(id))).join("")}</div>` : ""}
    </details>`).join("")}

    <div class="card" style="margin-top:18px">
      <h3>How to memorize for a board</h3>
      <ol class="tips">
        <li><b>Say it out loud, every rep.</b> The board is oral. Speaking and hearing yourself beats silent reading, and it trains your voice under pressure.</li>
        <li><b>Test, don't reread.</b> Rereading feels productive but barely sticks. Every attempt to pull it from memory, even a failed one, strengthens it. That's what the Learn and Board modes make you do.</li>
        <li><b>Chain it line by line.</b> Learn line 1, then say 1–2, then 1–3, and so on. Long items like Schofield and the Code of Conduct become a string of small wins. Use <i>Build up</i>.</li>
        <li><b>Use first-letter cues, then fade them.</b> "I a a A S." is enough of a hint to pull the whole line, and it forces recall instead of reading.</li>
        <li><b>Space it out.</b> 2–3 short sessions a day (morning, midday, night) beat one long cram. Review right before sleep; sleep consolidates memory.</li>
        <li><b>Know what it means.</b> If you understand the logic (Code of Conduct as a story, Schofield as an argument), a blank is easier to recover from.</li>
        <li><b>Simulate the board.</b> Stand at attention, have someone (or this app) call a random item, and start cold. Practice recovering from a stumble: pause, restart the line, keep your bearing.</li>
      </ol>
      <p class="muted" style="font-size:14px;margin:0">Status: <span class="dot"></span>new <span class="dot learning" style="margin-left:10px"></span>learning <span class="dot solid" style="margin-left:10px"></span>board-ready (nailed in a mock board, or 95%+ from memory).</p>
    </div>
    <div class="row"><button class="btn ghost sm" id="restart">Restart the 9-day plan today</button><button class="btn ghost sm" id="reset">Reset all progress</button></div>`;

  wireItems(app);
  $("#bd").onchange = e => { S.boardDate = e.target.value; save(); planDays(); };
  $("#revBoard") && ($("#revBoard").onclick = () => go("board", review));
  $("#mock").onclick = () => go("board", "started");
  $("#restart").onclick = () => { if (confirm("Restart the plan at Day 1 today? (Your progress stays.)")) { S.planStart = today(); save(); planDays(); } };
  $("#reset").onclick = () => { if (confirm("Reset ALL saved progress?")) { S = {}; fresh(); save(); planDays(); } };
}

// ---------- LEARN (recite) ----------
const norm = w => w.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9']/g, "").replace(/^'+|'+$/g, "");
const NUM = /^((\d+)|([IVX]+))\.\s+/;
const stripNum = l => l.replace(NUM, "");
const prefix = l => (l.match(NUM) || [""])[0];
const words = s => s.split(/\s+/).filter(w => norm(w));
const cue = w => w.replace(/[A-Za-z0-9]+/, m => m[0]).replace(/^([^A-Za-z0-9]*[A-Za-z0-9])[A-Za-z0-9']*/, "$1");
const cleanTyped = s => s.replace(/(^|\s)((\d+)|([IVX]+))\.(?=\s)/g, " ");

function diff(a, b) {
  const A = a.map(norm), B = b.map(norm), n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  let i = 0, j = 0, out = [], match = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { out.push(`<span class="ok">${esc(a[i])}</span>`); match++; i++; j++; }
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { out.push(`<span class="extra">${esc(b[j])}</span>`); j++; }
    else { out.push(`<span class="miss">${esc(a[i])}</span>`); i++; }
  }
  return { out: out.join(" "), match, p: n ? Math.round(100 * match / n) : 0 };
}
const legend = `<p class="muted" style="font-size:13px"><span style="color:var(--good)">green</span> correct · <span style="color:var(--bad)">red strike</span> missed · <span style="color:var(--warn)">orange</span> extra/wrong</p>`;

const LEVELS = ["Read aloud", "First letters", "50% blank", "Build up", "From memory"];
function recite(id = (PLAN[0] && PLAN[0].ids[0]) || (ITEMS[0] && ITEMS[0].id), level, upto = 1) {
  const it = item(id);
  if (level == null) level = status(id) === "new" ? 0 : status(id) === "learning" ? 3 : 4;
  app.innerHTML = `
    <h2>Learn</h2>
    <p class="sub">Work left to right. Say every line out loud, even while typing.</p>
    <div class="row" style="margin-bottom:10px">
      <select id="item">${[["Recitals", "recital"], ["Lists", "list"]].map(([g, k]) => `<optgroup label="${g}">${ITEMS.filter(x => x.kind === k).map(x => `<option value="${x.id}" ${x.id === id ? "selected" : ""}>${{ new: "○", learning: "◐", solid: "●" }[status(x.id)]} ${esc(x.title)}${S.rec[x.id] != null ? " · best " + S.rec[x.id] + "%" : ""}</option>`).join("")}</optgroup>`).join("")}</select>
    </div>
    <div class="steps">${LEVELS.map((l, i) => `<button data-l="${i}" class="${i === level ? "on" : ""}">${i + 1}. ${l}</button>`).join("")}</div>
    <div class="card req"><div style="margin-bottom:8px">${rk(it.ref)} <b>${esc(it.title)}</b> <span class="muted" style="font-size:13px">· ${wc(it)} words</span></div><div id="body"></div></div>
    <div class="row" id="acts"></div>`;
  $("#item").onchange = e => recite(e.target.value);
  app.querySelectorAll(".steps button").forEach(b => b.onclick = () => recite(id, +b.dataset.l));
  const body = $("#body"), acts = $("#acts");
  const nextBtn = (label = `Next: ${LEVELS[level + 1]}`) => level < 4 ? `<button class="btn" id="nx">${label}</button>` : "";
  const wireNext = () => $("#nx") && ($("#nx").onclick = () => recite(id, level + 1));

  // 0: read aloud
  if (level === 0) {
    body.innerHTML = `<p class="muted" style="margin-top:0;font-size:14px">Read it out loud 3 times. Then cover the screen and try line 1.</p><div class="passage">${it.lines.map(l => `<span class="ln">${esc(l)}</span>`).join("")}</div>`;
    acts.innerHTML = nextBtn(); wireNext(); touch(id); return;
  }

  // 1: first-letter cues, type the full text
  if (level === 1) {
    body.innerHTML = `<p class="muted" style="margin-top:0;font-size:14px">Each word is shown as its first letter. Say it, then type it.</p>
      <div class="cues">${it.lines.map(l => `<div>${esc(prefix(l))}${words(stripNum(l)).map(cue).map(esc).join(" ")}</div>`).join("")}</div>
      <textarea id="ta" placeholder="Type the full text using the cues…" spellcheck="false"></textarea>`;
    acts.innerHTML = `<button class="btn" id="chk">Check</button>`;
    $("#ta").focus();
    $("#chk").onclick = () => {
      const res = diff(words(it.lines.map(stripNum).join(" ")), words(cleanTyped($("#ta").value)));
      touch(id);
      body.insertAdjacentHTML("beforeend", `<div class="diff passage" style="margin-top:10px">${res.out}</div>${legend}`);
      $("#chk").remove();
      acts.innerHTML = `<span class="score">${res.p}%</span><button class="btn ghost" id="redo">Again</button>${nextBtn()}`;
      $("#redo").onclick = () => recite(id, 1); wireNext();
    };
    return;
  }

  // 2: 50% blanks
  if (level === 2) {
    const all = []; it.lines.forEach((l, li) => words(stripNum(l)).forEach((w, wi) => all.push([li, wi])));
    const hide = new Set(shuffle(all).slice(0, Math.max(1, Math.round(all.length * .5))).map(([a, b]) => a + ":" + b));
    body.innerHTML = `<div class="passage">${it.lines.map((l, li) =>
      `<span class="ln">${esc(prefix(l))}${words(stripNum(l)).map((w, wi) => hide.has(li + ":" + wi)
        ? `<input class="blank" data-w="${esc(w)}" size="${Math.max(3, norm(w).length)}" autocomplete="off" autocapitalize="off" spellcheck="false">`
        : esc(w)).join(" ")}</span>`).join("")}</div>`;
    acts.innerHTML = `<button class="btn" id="chk">Check</button><button class="btn ghost" id="redo">New blanks</button>`;
    const inputs = [...body.querySelectorAll(".blank")];
    inputs.forEach((inp, i) => inp.onkeydown = e => {
      if (e.key === "Enter" || (e.key === " " && inp.value.trim())) { e.preventDefault(); (inputs[i + 1] || $("#chk")).focus(); }
    });
    inputs[0]?.focus();
    $("#redo").onclick = () => recite(id, 2);
    $("#chk").onclick = () => {
      let ok = 0;
      inputs.forEach(inp => {
        const good = norm(inp.value) === norm(inp.dataset.w);
        inp.classList.toggle("ok", good); inp.classList.toggle("no", !good);
        if (inp.nextElementSibling?.classList.contains("fix")) inp.nextElementSibling.remove();
        if (good) ok++; else inp.insertAdjacentHTML("afterend", `<span class="fix">${esc(inp.dataset.w)}</span>`);
      });
      touch(id);
      const p = pct(ok, inputs.length);
      acts.innerHTML = `<span class="score">${p}%</span><button class="btn ghost" id="redo">New blanks</button>${nextBtn()}`;
      $("#redo").onclick = () => recite(id, 2); wireNext();
    };
    return;
  }

  // 3: build up (cumulative chaining): lines 1..upto from memory
  if (level === 3) {
    const n = it.lines.length;
    upto = Math.min(upto, n);
    body.innerHTML = `<p class="muted" style="margin-top:0;font-size:14px">Line by line: say and type ${upto === 1 ? "<b>line 1</b>" : `lines <b>1–${upto}</b>`} of ${n} from memory. Hit 95% to add the next line.</p>
      <div class="bar" style="margin-bottom:10px"><i style="width:${pct(upto - 1, n)}%"></i></div>
      ${upto > 1 ? "" : `<details style="margin-bottom:8px"><summary class="muted" style="cursor:pointer;font-size:14px">Peek at line 1</summary><div class="passage">${esc(it.lines[0])}</div></details>`}
      <details style="margin-bottom:8px"><summary class="muted" style="cursor:pointer;font-size:14px">Peek at the new line (${upto})</summary><div class="passage">${esc(it.lines[upto - 1])}</div></details>
      <textarea id="ta" placeholder="Lines 1–${upto} from memory…" spellcheck="false"></textarea>`;
    acts.innerHTML = `<button class="btn" id="chk">Check</button>`;
    $("#ta").focus();
    $("#chk").onclick = () => {
      const res = diff(words(it.lines.slice(0, upto).map(stripNum).join(" ")), words(cleanTyped($("#ta").value)));
      touch(id);
      body.insertAdjacentHTML("beforeend", `<div class="diff passage" style="margin-top:10px">${res.out}</div>${legend}`);
      $("#chk").remove();
      const pass = res.p >= 95;
      acts.innerHTML = `<span class="score">${res.p}%</span>` + (pass
        ? (upto < n ? `<button class="btn" id="more">Add line ${upto + 1}</button>` : `<span class="muted">All ${n} lines chained!</span>${nextBtn()}`)
        : `<button class="btn" id="again">Try lines 1–${upto} again</button>`);
      $("#more") && ($("#more").onclick = () => recite(id, 3, upto + 1));
      $("#again") && ($("#again").onclick = () => recite(id, 3, upto));
      wireNext();
    };
    return;
  }

  // 4: from memory, whole thing
  body.innerHTML = `<textarea id="ta" placeholder="Say it out loud and type the full ${esc(it.title)} from memory. Numbers, punctuation and capitals don't count." spellcheck="false"></textarea>`;
  acts.innerHTML = `<button class="btn" id="chk">Grade it</button>`;
  $("#ta").focus();
  $("#chk").onclick = () => {
    const res = diff(words(it.lines.map(stripNum).join(" ")), words(cleanTyped($("#ta").value)));
    if (res.p > (S.rec[id] || 0)) S.rec[id] = res.p;
    touch(id);
    body.innerHTML = `<div class="diff passage">${res.out}</div>${legend}`;
    acts.innerHTML = `<span class="score">${res.p}%</span><button class="btn" id="redo">Again</button><button class="btn ghost" id="bu">Back to Build up</button><button class="btn ghost" id="bd">Board this item</button>`;
    $("#redo").onclick = () => recite(id, 4);
    $("#bu").onclick = () => recite(id, 3);
    $("#bd").onclick = () => go("board", [id]);
  };
}

// ---------- BOARD (mock board, out loud) ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const ROMAN = ["I", "II", "III", "IV", "V", "VI"];
const WORDS = ["one", "two", "three", "four", "five", "six"];
const fillN = (tpl, k) => String(tpl)
  .replace("{n}", k + 1).replace("{roman}", ROMAN[k] || k + 1).replace("{word}", WORDS[k] || k + 1);
function makeCall(id, whole) {
  const it = item(id), part = !whole && Math.random() < .5;
  // A pack can mark an item as callable one line at a time -- a single General
  // Order, one article of the Code of Conduct -- instead of always whole.
  if (part && it.partial && it.lines.length > 1) {
    const k = Math.floor(Math.random() * it.lines.length);
    return { id, text: fillN(it.partial, k), lines: [it.lines[k]] };
  }
  const name = it.title.replace(/\s*\(.*\)$/, "");
  const the = it.noArticle ? "" : "the ";
  return { id, text: it.kind === "list" ? `${the}${name}, in order.` : `${the}${name}.`, lines: it.lines };
}

// Microphone: ask once up front so the browser shows its permission prompt.
let micOK = null;
async function askMic() {
  if (!window.isSecureContext && location.protocol !== "file:") return "insecure";
  if (!navigator.mediaDevices?.getUserMedia) return "unsupported";
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: true });
    st.getTracks().forEach(t => t.stop());
    micOK = true; return "ok";
  } catch (e) { micOK = false; return e.name === "NotAllowedError" ? "denied" : "error"; }
}
function micBox() {
  const box = $("#micbox"); if (!box) return;
  const msg = {
    null: `🎙 Recite out loud and the app transcribes and grades you. Click <b>Allow microphone</b>, then choose Allow in the browser prompt.`,
    true: `<span style="color:var(--good)">🎙 Microphone on.</span> Your recitations will be transcribed and graded.`,
    false: `<span style="color:var(--bad)">Microphone blocked.</span> Click the lock/site icon left of the address bar → Microphone → Allow, then reload. You can still board and grade yourself.`
  }[String(micOK)];
  box.innerHTML = !SR
    ? `<p class="muted" style="font-size:14px;margin:0">This browser can't transcribe speech. Open the app in <b>Chrome</b> or <b>Safari</b> for voice grading. You can still recite out loud and grade yourself.</p>`
    : `<p class="muted" style="font-size:14px;margin:0 0 8px">${msg}</p>${micOK ? "" : `<button class="btn ghost sm" id="mic">Allow microphone</button>`}`;
  $("#mic") && ($("#mic").onclick = async () => {
    const r = await askMic();
    if (r === "insecure") box.innerHTML = `<p style="color:var(--bad);font-size:14px;margin:0">The browser only allows the mic on a secure page. Open the app at http://localhost:8000.</p>`;
    else micBox();
  });
}
if (navigator.permissions?.query) navigator.permissions.query({ name: "microphone" }).then(p => {
  micOK = p.state === "granted" ? true : p.state === "denied" ? false : null; micBox();
  p.onchange = () => { micOK = p.state === "granted" ? true : p.state === "denied" ? false : null; micBox(); };
}).catch(() => {});

function board(pool) {
  const started = ITEMS.filter(it => S.last[it.id] || S.rec[it.id] || S.board[it.id]).map(it => it.id);
  const sets = [
    ["started", `Everything I've started (${started.length})`, started],
    ["all", `All Required Knowledge (${ITEMS.length})`, ITEMS.map(it => it.id)],
    ["weak", "Only items not yet board-ready", ITEMS.filter(it => status(it.id) !== "solid" && (S.last[it.id] || S.rec[it.id])).map(it => it.id)],
    ["recitals", "Recitals only", ITEMS.filter(it => it.kind === "recital").map(it => it.id)]
  ];
  if (Array.isArray(pool)) return runBoard(pool, Math.min(10, Math.max(pool.length, 1)));
  const def = pool || (started.length >= 3 ? "started" : "all");
  app.innerHTML = `
    <h2>Mock board</h2>
    <p class="sub">The board calls a random item. Stand at attention, start cold, and recite <b>out loud</b>. Then check yourself honestly.</p>
    <div class="card req">
      <div class="row" style="margin-bottom:12px">
        <select id="pool">${sets.map(([k, l]) => `<option value="${k}" ${k === def ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
        <select id="n">${[5, 10, 15].map(n => `<option ${n === 10 ? "selected" : ""}>${n}</option>`).join("")}</select><span class="muted">calls</span>
      </div>
      <div id="micbox" style="margin:0 0 14px"></div>
      <button class="btn" id="go">Report to the board</button>
    </div>`;
  micBox();
  $("#go").onclick = () => {
    const ids = sets.find(s => s[0] === $("#pool").value)[2];
    if (!ids.length) { alert("Nothing in that set yet. Learn a few items first."); return; }
    runBoard(ids, +$("#n").value);
  };
}

function runBoard(ids, n) {
  // weight toward weaker items, avoid repeats where possible
  const weight = id => ({ new: 3, learning: 3, solid: 1 }[status(id)]);
  const deck = []; let bag = [];
  while (deck.length < n) {
    if (!bag.length) bag = shuffle(ids.flatMap(id => Array(weight(id)).fill(id)));
    const id = bag.shift();
    if (deck.length && deck[deck.length - 1].id === id && ids.length > 1) continue;
    deck.push(makeCall(id));
  }
  let k = 0, results = [], rec = null, tick = null, listening = false;
  const stop = () => { listening = false; clearInterval(tick); try { rec && rec.stop(); } catch {} };
  cleanup = stop;

  function show() {
    if (k >= deck.length) return summary();
    const c = deck[k], it = item(c.id);
    app.innerHTML = `
      <div class="row" style="justify-content:space-between;margin-bottom:8px"><span class="muted">Call ${k + 1} of ${deck.length}</span><span class="clock" id="clk">0:00</span></div>
      <div class="card req">
        <div>${rk(it.ref)}</div>
        <div class="call">"Officer Candidate, recite ${esc(c.text)}"</div>
        <div id="live"></div>
        <div class="row" id="acts"><button class="btn" id="start">${SR ? "🎙 Start reciting" : "Start reciting"}</button><button class="btn ghost" id="skip">I can't. Show me</button></div>
      </div>`;
    $("#start").onclick = begin;
    $("#skip").onclick = () => reveal("", true);
  }

  function begin() {
    const t0 = Date.now(); let finalText = "";
    tick = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); $("#clk") && ($("#clk").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`); }, 250);
    $("#live").innerHTML = SR ? `<div class="transcript" id="tr"><span class="mic"></span>Listening… speak clearly.</div>` : `<p class="muted">Recite it out loud now. Tap Done when finished.</p>`;
    $("#acts").innerHTML = `<button class="btn" id="done">Done</button>`;
    $("#done").onclick = () => { stop(); reveal(finalText); };
    if (SR) {
      try {
        rec = new SR(); rec.continuous = true; rec.interimResults = true; rec.lang = "en-US"; listening = true;
        rec.onresult = e => {
          let interim = "";
          for (let i = e.resultIndex; i < e.results.length; i++) {
            if (e.results[i].isFinal) finalText += e.results[i][0].transcript + " "; else interim += e.results[i][0].transcript;
          }
          $("#tr") && ($("#tr").innerHTML = `<span class="mic"></span>${esc(finalText + interim)}`);
          rec._interim = interim;
        };
        rec.onerror = e => {
          const m = { "not-allowed": "Microphone blocked. Allow it via the site icon left of the address bar, then reload.", "service-not-allowed": "Speech service blocked by the browser.", "network": "Speech transcription needs an internet connection.", "audio-capture": "No microphone found." }[e.error];
          if (m) { listening = false; $("#tr") && ($("#tr").textContent = m + " Recite out loud anyway, then grade yourself."); }
        };
        rec.onend = () => { if (listening) try { rec.start(); } catch {} };
        rec.start();
      } catch { $("#tr") && ($("#tr").textContent = "Microphone unavailable. Recite out loud, then grade yourself."); }
    }
    const done = () => finalText + (rec && rec._interim ? rec._interim : "");
    $("#done").onclick = () => { const t = done(); stop(); reveal(t); };
  }

  function reveal(spoken, gaveUp) {
    stop();
    const c = deck[k];
    const target = words(c.lines.map(stripNum).join(" "));
    let auto = null, body;
    if (spoken && spoken.trim()) {
      const res = diff(target, words(spoken)); auto = res.p;
      body = `<div class="muted" style="font-size:13px;margin:8px 0 4px">What I heard vs the SOP (speech-to-text isn't perfect, so you make the final call):</div><div class="diff passage">${res.out}</div>${legend}`;
    } else {
      body = `<div class="muted" style="font-size:13px;margin:8px 0 4px">The SOP text. Compare honestly:</div><div class="passage">${c.lines.map(l => `<span class="ln">${esc(l)}</span>`).join("")}</div>`;
    }
    const suggest = gaveUp ? "miss" : auto == null ? null : auto >= 95 ? "perfect" : auto >= 75 ? "slip" : "miss";
    $("#acts").outerHTML = "";
    $("#live").innerHTML = `${auto != null ? `<div class="score">${auto}%</div>` : ""}${body}
      <div class="row" style="margin-top:12px">
        <button class="btn good" data-r="perfect">${suggest === "perfect" ? "✓ " : ""}Nailed it, word for word</button>
        <button class="btn warn" data-r="slip">${suggest === "slip" ? "✓ " : ""}Small slips</button>
        <button class="btn bad" data-r="miss">${suggest === "miss" ? "✓ " : ""}Blanked / big misses</button>
      </div>`;
    $("#live").querySelectorAll("[data-r]").forEach(b => b.onclick = () => {
      const r = b.dataset.r;
      results.push({ c, r, auto });
      S.board[c.id] = { r, d: today() }; touch(c.id);
      k++; show();
    });
  }

  function summary() {
    stop(); cleanup = null;
    const n = results.length, perfect = results.filter(x => x.r === "perfect").length;
    const weak = [...new Set(results.filter(x => x.r !== "perfect").map(x => x.c.id))];
    app.innerHTML = `
      <h2>Board complete</h2>
      <div class="card req" style="text-align:center"><div class="score">${perfect}/${n}</div><div class="muted">word-for-word</div></div>
      <div class="card"><h3>Results</h3>${results.map(x => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="dot ${x.r === "perfect" ? "solid" : x.r === "slip" ? "learning" : ""}" style="${x.r === "miss" ? "background:var(--bad)" : ""}"></span><span style="flex:1">${esc(x.c.text)}</span>${x.auto != null ? `<span class="muted">${x.auto}%</span>` : ""}</div>`).join("")}</div>
      ${weak.length ? `<div class="card"><h3>Re-learn these now</h3><p class="sub" style="margin:0">Fix them while the mistakes are fresh.</p><div class="items">${weak.map(id => itemBtn(item(id))).join("")}</div></div>` : ""}
      <div class="row"><button class="btn" id="again">Another board</button><button class="btn ghost" id="home">Back to plan</button></div>`;
    wireItems(app);
    $("#again").onclick = () => go("board");
    $("#home").onclick = () => go("plan");
  }
  show();
}

// ---------- flashcards / order / drill ----------
const box = id => S.box[id] || 0;
const mark = (id, ok) => { S.box[id] = ok ? Math.min(box(id) + 1, 5) : 0; save(); };

function cards(cat = REQ) {
  const pool = ALL.filter(c => cat === "All" || (cat === REQ ? c.req : c.cat === cat));
  let queue = shuffle(pool).sort((a, b) => box(a.id) - box(b.id));
  let cur, flipped, done = 0, right = 0;
  app.innerHTML = `
    <h2>Flashcards</h2>
    <p class="sub">Facts around the required knowledge, for follow-up questions. Keys: <span class="kbd">space</span> flip · <span class="kbd">1</span> missed · <span class="kbd">2</span> got it</p>
    <div class="row" style="margin-bottom:12px">
      <select id="cat">${[REQ, "All", ...CATS].map(c => `<option ${c === cat ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
      <span class="muted" id="cnt"></span>
    </div>
    <div class="card flash" id="fc"></div>
    <div class="row" id="grade" style="justify-content:center;visibility:hidden">
      <button class="btn bad" id="miss">Missed it</button>
      <button class="btn good" id="got">Got it</button>
    </div>`;
  $("#cat").onchange = e => cards(e.target.value);
  const fc = $("#fc");
  function next() {
    if (!queue.length) {
      fc.innerHTML = `<div><div class="score">${right}/${done}</div><div class="muted">Deck complete</div><br><button class="btn" id="again">Go again</button></div>`;
      $("#again").onclick = () => cards(cat); $("#grade").style.visibility = "hidden"; return;
    }
    cur = queue.shift(); flipped = false;
    fc.classList.toggle("req", !!cur.req);
    fc.innerHTML = `<div class="row" style="justify-content:center">${cur.req ? rk("Required · " + cur.req) : ""}<span class="tag">${esc(cur.cat)}</span>${cur.src ? `<span class="tag">§ ${esc(cur.src)}</span>` : ""}</div><div style="margin-top:12px">${esc(cur.q)}</div>`;
    $("#grade").style.visibility = "hidden";
    $("#cnt").textContent = `${queue.length + 1} left · box ${box(cur.id)}/5`;
  }
  function flip() {
    if (!cur || flipped) return; flipped = true;
    fc.insertAdjacentHTML("beforeend", `<div class="ans ${cur.long ? "long" : ""}">${esc(cur.a)}</div>`);
    $("#grade").style.visibility = "visible";
  }
  function grade(ok) {
    if (!flipped) return;
    mark(cur.id, ok); done++; if (ok) right++;
    if (!ok) queue.splice(Math.min(3, queue.length), 0, cur);
    next();
  }
  fc.onclick = flip; $("#miss").onclick = () => grade(false); $("#got").onclick = () => grade(true);
  const key = e => {
    if (e.target.tagName === "SELECT") return;
    if (e.key === " ") { e.preventDefault(); flip(); }
    if (e.key === "1") grade(false);
    if (e.key === "2") grade(true);
  };
  document.addEventListener("keydown", key);
  cleanup = () => document.removeEventListener("keydown", key);
  next();
}

function order(id = OCS.sequences[0].id) {
  const s = OCS.sequences.find(x => x.id === id);
  let pos = 0, errs = 0, t0 = Date.now();
  app.innerHTML = `
    <h2>Put in order</h2>
    <p class="sub">Tap the items in the correct order. A quick warm-up before reciting a list out loud.</p>
    <div class="row" style="margin-bottom:12px">
      <select id="item">${OCS.sequences.map(x => `<option value="${x.id}" ${x.id === id ? "selected" : ""}>${S.seq[x.id] ? "✓ " : ""}${esc(x.title)}</option>`).join("")}</select>
    </div>
    <div class="card req"><div style="margin-bottom:8px">${rk(s.ref)} <span class="muted" style="font-size:13px">${esc(s.title)} · <span id="errs">0 mistakes</span></span></div>
      <div id="placed"></div><div class="chips" id="chips"></div></div>
    <div class="row" id="acts"></div>`;
  $("#item").onchange = e => order(e.target.value);
  const chips = $("#chips");
  shuffle(s.steps.map((x, i) => [x, i])).forEach(([x, i]) => {
    const b = document.createElement("button");
    b.className = "chip"; b.textContent = x;
    b.onclick = () => {
      if (i === pos) {
        $("#placed").insertAdjacentHTML("beforeend", `<div class="placed"><b>${pos + 1}</b><span>${esc(x)}</span></div>`);
        b.remove(); pos++;
        if (pos === s.steps.length) {
          const sec = Math.round((Date.now() - t0) / 1000);
          if (!errs) { S.seq[id] = true; save(); }
          $("#acts").innerHTML = `<span class="score">${errs ? errs + " mistake" + (errs > 1 ? "s" : "") : "Perfect"}</span><span class="muted">${sec}s</span><button class="btn" id="again">Again</button><button class="btn ghost" id="nx">Next list</button><button class="btn ghost" id="say">Now recite it</button>`;
          $("#again").onclick = () => order(id);
          $("#nx").onclick = () => { const k = OCS.sequences.indexOf(s); order(OCS.sequences[(k + 1) % OCS.sequences.length].id); };
          $("#say").onclick = () => go("recite", "L-" + id);
        }
      } else {
        errs++; $("#errs").textContent = errs + " mistake" + (errs > 1 ? "s" : "");
        b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake");
      }
    };
    chips.appendChild(b);
  });
}

function makeQ(reqOnly) {
  const r = Math.random();
  if (r < 0.55) {
    const pool = reqOnly ? OCS.facts.filter(f => f.req) : OCS.facts;
    const w = pool.map(f => (6 - box(f.id)) * (f.req ? 2 : 1)), tot = w.reduce((a, b) => a + b);
    let x = Math.random() * tot, f = pool[0];
    for (let i = 0; i < w.length; i++) { x -= w[i]; if (x <= 0) { f = pool[i]; break; } }
    return { q: f.q, a: f.a, opts: shuffle([f.a, ...f.w]), id: f.id, cat: f.cat, req: f.req };
  }
  if (r < 0.8) {
    const s = pick(OCS.sequences.filter(x => x.steps.length >= 4));
    const k = Math.floor(Math.random() * s.steps.length);
    const others = shuffle(s.steps.filter((_, i) => i !== k)).slice(0, 3);
    const after = k > 0 && Math.random() < .5;
    return { q: after ? `${s.title}: what comes after "${s.steps[k - 1]}"?` : `${s.title}: what is #${k + 1}?`, a: s.steps[k], opts: shuffle([s.steps[k], ...others]), cat: "List", req: s.ref };
  }
  const rc = pick(OCS.recitals.filter(x => x.lines.length >= 4));
  const k = 1 + Math.floor(Math.random() * (rc.lines.length - 1));
  const prev = rc.lines[k - 1], ans = rc.lines[k];
  const cut = l => l.length > 90 ? l.slice(0, 88) + "…" : l;
  const others = shuffle([...new Set(rc.lines.filter(l => l !== ans && l !== prev).map(cut))]).filter(l => l !== cut(ans)).slice(0, 3);
  return { q: `${rc.title}: what comes after "${cut(prev)}"?`, a: cut(ans), opts: shuffle([cut(ans), ...others]), cat: "Recital", req: rc.ref };
}

function drill(mode) {
  app.innerHTML = `
    <h2>On-the-spot drill</h2>
    <p class="sub">60 seconds of rapid-fire multiple choice. Good for follow-up questions and "what comes next". Keys 1–4 answer.</p>
    <div class="card req" style="text-align:center;padding:24px">
      <div class="muted">Required Knowledge · Best</div><div class="score">${S.drillBestReq || 0}</div><br>
      <button class="btn" id="startReq">Start Required Knowledge drill</button>
    </div>
    <div class="card" style="text-align:center;padding:24px">
      <div class="muted">Everything in the SOP · Best</div><div class="score">${S.drillBest}</div><br>
      <button class="btn ghost" id="start">Start full drill</button>
    </div>`;
  $("#startReq").onclick = () => run(true);
  $("#start").onclick = () => run(false);
  if (mode === "req") run(true);
}

function run(reqOnly) {
  const DUR = 60; let score = 0, streak = 0, end = Date.now() + DUR * 1000, q, locked = false, missed = [], over = false;
  app.innerHTML = `
    <div class="hud"><span>Score <span id="sc">0</span></span><span id="st" class="muted"></span><span id="tm">${DUR}s</span></div>
    <div class="timer"><i id="tb" style="width:100%"></i></div>
    <div class="card"><div class="muted" style="font-size:12px" id="qc"></div><div class="q" id="qq"></div><div class="opts" id="qo"></div></div>`;
  const tick = setInterval(() => {
    const left = Math.max(0, end - Date.now());
    $("#tm").textContent = Math.ceil(left / 1000) + "s";
    $("#tb").style.width = (100 * left / (DUR * 1000)) + "%";
    if (!left) finish();
  }, 200);
  function show() {
    q = makeQ(reqOnly); locked = false;
    $("#qc").innerHTML = (q.req ? rk(q.req) + " " : "") + esc(q.cat) + (q.src ? ` <span class="tag">§ ${esc(q.src)}</span>` : ""); $("#qq").textContent = q.q;
    $("#qo").innerHTML = q.opts.map((o, i) => `<button class="opt" data-i="${i}"><span class="kbd">${i + 1}</span> ${esc(o)}</button>`).join("");
    $("#qo").querySelectorAll(".opt").forEach(b => b.onclick = () => answer(+b.dataset.i));
  }
  function answer(i) {
    if (locked || !q.opts[i]) return; locked = true;
    const ok = q.opts[i] === q.a, btns = $("#qo").querySelectorAll(".opt");
    btns.forEach((b, j) => { if (q.opts[j] === q.a) b.classList.add("ok"); });
    if (ok) { streak++; score += streak >= 5 ? 2 : 1; } else { btns[i].classList.add("no"); streak = 0; missed.push(q); }
    if (q.id) mark(q.id, ok);
    $("#sc").textContent = score;
    $("#st").textContent = streak >= 5 ? `🔥 ${streak} streak · x2` : streak ? `${streak} streak` : "";
    setTimeout(() => { if (!over && Date.now() < end) show(); }, ok ? 350 : 1400);
  }
  const key = e => { if (/^[1-4]$/.test(e.key)) answer(+e.key - 1); };
  document.addEventListener("keydown", key);
  function finish() {
    if (over) return; over = true; clearInterval(tick); document.removeEventListener("keydown", key);
    const bk = reqOnly ? "drillBestReq" : "drillBest";
    const best = score > (S[bk] || 0); if (best) { S[bk] = score; save(); }
    app.innerHTML = `
      <h2>Time</h2>
      <div class="card" style="text-align:center"><div class="score">${score}</div><div class="muted">${best ? "New best!" : "Best: " + S[bk]}</div><br>
      <button class="btn" id="again">Again</button></div>
      ${missed.length ? `<div class="card"><b>Review what you missed</b>${missed.map(m => `<div style="margin-top:10px"><div class="muted" style="font-size:14px">${esc(m.q)}</div><div style="color:var(--accent);font-weight:600">${esc(m.a)}</div></div>`).join("")}</div>` : ""}`;
    $("#again").onclick = () => run(reqOnly);
  }
  cleanup = () => { over = true; clearInterval(tick); document.removeEventListener("keydown", key); };
  show();
}

// ---------- DRIVE (hands-free audio drill) ----------
// Everything here is audio-only: the board calls an item, leaves you silence to
// recite into, then reads the answer back. Set up parked, then don't look at it.
const TTS = window.speechSynthesis;
const STOP = { stop: true }, SKIP = { skip: true };
const sleep = ms => new Promise(r => setTimeout(r, ms));

let VOICES = [];
const loadVoices = () => { try { VOICES = (TTS.getVoices() || []).filter(v => /^en/i.test(v.lang)); } catch {} };
if (TTS) { loadVoices(); TTS.onvoiceschanged = loadVoices; }

// Acronyms the synthesizer mangles. Everything else it spells out correctly.
const SAY_AS = [
  [/\bMETT-TC\b/g, "M E T T, T C"], [/\bOAKOC\b/g, "O A K O C"], [/\bOACOK\b/g, "O A C O K"],
  [/\bPMESII-PT\b/g, "P M E S I I, P T"], [/\bMEDEVAC\b/gi, "MED evac"], [/\bOPORD\b/g, "OP ORD"],
  [/\bWARNO\b/g, "WARN O"], [/\bFRAGO\b/g, "FRAG O"], [/\bAPFT\b/g, "A P F T"], [/\bNGB\b/g, "N G B"]
];
// Make a stored line read naturally out loud.
function spoken(line, it) {
  let s = String(line);
  // linePrefix lets a pack say how a numbered line should be read out loud:
  // "1." becomes "General Order 1.", "III." becomes "Article three."
  if (it && it.linePrefix) {
    s = s.replace(NUM, (m, all, num, rom) =>
      fillN(it.linePrefix, num ? +num - 1 : Math.max(0, ROMAN.indexOf(rom))));
  }
  SAY_AS.forEach(([re, to]) => s = s.replace(re, to));
  return s;
}

// Long utterances get truncated by some engines; feed them in clauses.
function chunks(text, max = 170) {
  const out = []; let s = String(text).trim();
  while (s.length > max) {
    let cut = Math.max(s.lastIndexOf(", ", max), s.lastIndexOf("; ", max), s.lastIndexOf(". ", max));
    if (cut < max * 0.4) cut = s.lastIndexOf(" ", max);
    if (cut < 1) cut = max;
    out.push(s.slice(0, cut + 1).trim()); s = s.slice(cut + 1).trim();
  }
  if (s) out.push(s);
  return out;
}

let lastTtsAt = 0, ttsLive = false;
function speakOne(text, cfg) {
  return new Promise(res => {
    if (!TTS) return res();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = cfg.rate; u.pitch = 1;
    const v = VOICES.find(x => x.name === cfg.voiceName); if (v) u.voice = v;
    let done = false;
    const fin = () => { if (!done) { done = true; lastTtsAt = Date.now(); res(); } };
    u.onstart = () => { ttsLive = true; };
    u.onend = fin; u.onerror = fin;
    // onend is unreliable on some engines; never let the drill hang on it.
    setTimeout(fin, 3000 + (text.split(/\s+/).length / (2.4 * cfg.rate)) * 1000);
    TTS.speak(u);
  });
}

// ---- the controller: pause / skip / back / stop, all interruptible ----
function controller() {
  return {
    stop: false, paused: false, jump: 0, again: false, nudge: false, hintReq: false,
    talk: null, quiet: null,
    get broke() { return this.stop || this.jump || this.again; },
    check() { if (this.stop) throw STOP; if (this.jump || this.again) { try { TTS.cancel(); } catch {} throw SKIP; } },
    // Measured against the clock, not tick counts: a phone that throttles timers
    // (screen dimming, browser briefly backgrounded) must not stretch the gaps.
    async wait(ms) {
      // Only the real recite gaps are worth opening the mic for, not the
      // quarter-second beats between answer lines.
      if (ms >= 1500 && this.quiet) this.quiet();
      let left = ms, t = Date.now();
      while (left > 0) {
        this.check();
        if (this.nudge) { this.nudge = false; return "nudge"; }
        if (this.hintReq) { this.hintReq = false; return "hint"; }
        await sleep(Math.min(120, left));
        const now = Date.now();
        if (!this.paused) left -= now - t;
        t = now;
      }
      this.check();
      return "done";
    },
    async say(text, cfg) {
      if (this.talk) this.talk();
      for (const part of chunks(text)) {
        this.check();
        while (this.paused && !this.broke) await sleep(120);
        this.check();
        await speakOne(part, cfg);
      }
    }
  };
}

// ---- keeping the audio alive in the car ----
const KEEP = { el: null, lock: null };
// A near-silent looping tone. Its only job is to own the media session so the
// car's steering-wheel and lock-screen buttons reach this page.
function toneWav(secs = 2, amp = 0.0009, freq = 70, rate = 8000) {
  const n = secs * rate, len = 44 + n * 2, b = new ArrayBuffer(len), d = new DataView(b);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); d.setUint32(4, len - 8, true); str(8, "WAVEfmt ");
  d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, rate, true); d.setUint32(28, rate * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
  str(36, "data"); d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) d.setInt16(44 + i * 2, Math.round(Math.sin(2 * Math.PI * freq * i / rate) * amp * 32767), true);
  let s = ""; const u8 = new Uint8Array(b);
  for (let i = 0; i < u8.length; i += 4096) s += String.fromCharCode.apply(null, u8.subarray(i, i + 4096));
  return "data:audio/wav;base64," + btoa(s);
}
function keepStop() {
  try { KEEP.el && KEEP.el.pause(); KEEP.el && KEEP.el.remove(); } catch {}
  KEEP.el = null;
  try { KEEP.lock && KEEP.lock.release(); } catch {}
  KEEP.lock = null;
}
// Must run inside the tap: no await before the play() or the speak().
function keepStart(carButtons) {
  screenLock();
  // Opt-in: this is what puts the drill on the lock screen and the steering
  // wheel, but on an iPhone it can mute the speech it is supposed to carry.
  if (!carButtons) return;
  try {
    const el = KEEP.el = new Audio(toneWav());
    el.loop = true; el.volume = 0.02; el.style.display = "none";
    el.setAttribute("aria-hidden", "true"); document.body.appendChild(el);
    const pr = el.play(); pr && pr.catch && pr.catch(() => {});
  } catch {}
}
function releaseMedia() {
  if (!("mediaSession" in navigator)) return;
  ["play", "pause", "nexttrack", "previoustrack", "seekforward", "seekbackward", "stop"]
    .forEach(k => { try { navigator.mediaSession.setActionHandler(k, null); } catch {} });
  try { navigator.mediaSession.metadata = null; } catch {}
  navigator.mediaSession.playbackState = "none";
}
async function screenLock() {
  try { if ("wakeLock" in navigator && !KEEP.lock) KEEP.lock = await navigator.wakeLock.request("screen"); } catch {}
}
// The OS drops the lock whenever the tab hides; take it back.
document.addEventListener("visibilitychange", () => { if (!document.hidden && KEEP.el) screenLock(); });

// ---- pacing: how long a gap to leave you to recite ----
const PACE = { quick: 0.8, normal: 1, slow: 1.35 };
function gapFor(text, cfg) {
  const w = String(text).split(/\s+/).filter(Boolean).length;
  return Math.round((1300 + (w / 2.3) * 1000) * PACE[cfg.pace]);
}

// A hint, not the answer: the opening words of each line, then more, then all of it.
function hintFor(call, it, lvl, lineIdx) {
  const src = lineIdx == null ? call.lines : [call.lines[lineIdx]];
  if (lvl >= 3) return "Full answer. " + src.map(l => spoken(l, it)).join(" ");
  const n = it.kind === "list" ? (lvl === 1 ? 1 : 2) : (lvl === 1 ? 3 : 6);
  const bits = src.map(l => {
    const body = stripNum(String(l)).split(/\s+/).filter(Boolean).slice(0, n).join(" ");
    return spoken((prefix(String(l)) || "") + body, it);
  });
  return (lvl === 1 ? "Hint. " : "More. ") + bits.join(", ") + ".";
}

// The silence you recite into. "Hint" breaks in and gives you the opening words
// without losing your place; "check" cuts it short when you've finished early.
async function reciteGap(c, call, it, cfg, ms, lineIdx) {
  let left = ms, lvl = 0;
  while (left > 0) {
    const t0 = Date.now();
    const why = await c.wait(left);
    left -= Date.now() - t0;
    if (why !== "hint") return;
    lvl++;
    await c.say(hintFor(call, it, lvl, lineIdx), cfg);
    if (lvl >= 3) return;
    left = Math.max(left, 4000);
  }
}

// ---- voice commands ----
// Said out loud so nothing needs a hand. Short phrases only: a recitation runs
// long, so the length test is what stops the app hearing its own voice — or your
// creed — as an order.
const CMDS = [
  [["hint", "cue", "clue", "help"], "hint"],
  [["skip", "next"], "next"],
  [["again", "repeat", "rewind"], "again"],
  [["answer", "check"], "answer"],
  [["pause", "hold"], "pause"],
  [["resume", "unpause"], "resume"],
  [["stop", "exit"], "stop"]
];
function voiceCommands(onCmd) {
  if (!SR) return null;
  let rec;
  try { rec = new SR(); } catch { return null; }
  let dead = false, lastCmd = "", lastAt = 0;
  rec.continuous = true; rec.interimResults = true; rec.lang = "en-US";
  rec.onresult = e => {
    // The car's speakers feed into the mic, so ignore anything heard while the
    // app itself is talking, plus a beat after it stops.
    if (TTS.speaking || TTS.pending || Date.now() - lastTtsAt < 700) return;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const said = String(e.results[i][0].transcript || "").toLowerCase()
        .replace(/[^a-z' ]+/g, " ").split(" ").filter(Boolean);
      if (!said.length || said.length > 4) continue;
      const hit = CMDS.find(([list]) => list.some(w => said.includes(w)));
      if (!hit) continue;
      const now = Date.now();
      if (hit[1] === lastCmd && now - lastAt < 2500) continue;
      lastCmd = hit[1]; lastAt = now;
      onCmd(hit[1]);
      return;
    }
  };
  let want = false, running = false;
  const go = () => {
    if (!want || dead || running) return;
    try { rec.start(); running = true; } catch {}
  };
  rec.onstart = () => { running = true; };
  rec.onend = () => { running = false; if (want && !dead) setTimeout(go, 250); };
  rec.onerror = e => {
    running = false;
    if (e.error === "not-allowed" || e.error === "service-not-allowed") dead = true;
  };
  return {
    listen() { want = true; go(); },
    hush() { want = false; try { rec.abort(); } catch {} running = false; },
    stop() { dead = true; want = false; try { rec.abort(); } catch {} }
  };
}

function driveSets() {
  const started = ITEMS.filter(it => S.last[it.id] || S.rec[it.id] || S.board[it.id]).map(it => it.id);
  // "Everything through day N" only means something to a course on a day plan.
  // A set that disappears is handled by the fallback where sets are chosen.
  const days = [];
  if (!OCS.track && PLAN.length) {
    const dayN = S.planStart ? Math.min(PLAN.length, Math.max(1, daysBetween(S.planStart, today()) + 1)) : 1;
    const todayIds = [...new Set(PLAN.slice(0, dayN).flatMap(d => d.ids))];
    days.push(["today", `Everything through day ${dayN} (${todayIds.length})`, todayIds]);
  }
  return [
    ...days,
    ["started", `Everything I've started (${started.length})`, started],
    ["weak", "Only items not yet board-ready", ITEMS.filter(it => status(it.id) !== "solid").map(it => it.id)],
    ["all", `All Required Knowledge (${ITEMS.length})`, ITEMS.map(it => it.id)],
    ["recitals", "Recitals only", ITEMS.filter(it => it.kind === "recital").map(it => it.id)]
  ];
}

function drive() {
  if (!TTS) {
    app.innerHTML = `<h2>Drive to drill</h2><div class="card"><p style="margin:0">This browser can't speak out loud, so there's nothing to listen to. Open the app in <b>Chrome</b> or <b>Safari</b> on your phone.</p></div>`;
    return;
  }
  const d = S.drive;
  const sets = driveSets();
  // On a fresh install "started" is empty; open on something you can actually run.
  if (!(sets.find(s => s[0] === d.set) || [])[2]?.length) d.set = ((sets.find(s => s[2].length) || sets[0]))[0];
  const voiceOpts = VOICES.length
    ? VOICES.map(v => `<option value="${esc(v.name)}" ${v.name === d.voiceName ? "selected" : ""}>${esc(v.name)}</option>`).join("")
    : `<option value="">Default voice</option>`;
  app.innerHTML = `
    <h2>Drive to drill</h2>
    <p class="sub">Hands-free. The board calls an item, leaves you silence to recite into, then reads it back so you can check yourself.</p>

    <div class="card req">
      <div class="dz"><label>Set</label>
        <select id="dset">${sets.map(([k, l]) => `<option value="${k}" ${k === d.set ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
      <div class="dz"><label>Mode</label>
        <select id="dmode">
          <option value="board" ${d.mode === "board" ? "selected" : ""}>Board — call, silence, then the answer</option>
          <option value="echo" ${d.mode === "echo" ? "selected" : ""}>Echo — line, silence, you repeat it</option>
          <option value="listen" ${d.mode === "listen" ? "selected" : ""}>Listen — straight read-through</option>
        </select></div>
      <div class="dz"><label>Pause to recite</label>
        <select id="dpace">
          <option value="quick" ${d.pace === "quick" ? "selected" : ""}>Quick</option>
          <option value="normal" ${d.pace === "normal" ? "selected" : ""}>Normal</option>
          <option value="slow" ${d.pace === "slow" ? "selected" : ""}>Generous</option>
        </select></div>
      <div class="dz"><label>Voice</label><select id="dvoice">${voiceOpts}</select></div>
      <div class="dz"><label>Speed</label>
        <select id="drate">${[0.8, 0.9, 1, 1.1, 1.25].map(r => `<option value="${r}" ${r === d.rate ? "selected" : ""}>${r === 1 ? "Normal" : r + "×"}</option>`).join("")}</select></div>
      <div class="dz"><label>Voice commands</label>
        <select id="dvc" ${SR ? "" : "disabled"}>
          <option value="1" ${d.voice && SR ? "selected" : ""}>On — say "hint", "skip", "check"</option>
          <option value="0" ${d.voice && SR ? "" : "selected"}>Off — buttons only</option>
        </select></div>
      <div class="dz"><label>Car buttons</label>
        <select id="dcar">
          <option value="0" ${d.carbtn ? "" : "selected"}>Off — most reliable sound</option>
          <option value="1" ${d.carbtn ? "selected" : ""}>On — steering-wheel / lock-screen control</option>
        </select></div>
      <div class="dz"><label>Loop</label>
        <select id="dloop"><option value="1" ${d.loop ? "selected" : ""}>Keep going until I stop</option><option value="0" ${d.loop ? "" : "selected"}>One pass, then done</option></select></div>
      <div class="row" style="margin-top:14px">
        <button class="btn" id="dgo">Start drilling</button>
        <button class="btn ghost" id="dtest">Test the sound</button>
      </div>
      <p class="muted" id="dtestmsg" style="font-size:13px;margin:10px 0 0">Play the test first and make sure it comes through the car, not the phone.</p>
    </div>

    <div class="card">
      <b>Before you pull out</b>
      <ul class="dtips">
        <li>Plug in or pair the phone, set the volume, and run the sound test.</li>
        <li>Keep the phone plugged in — the screen has to stay on, which is what Start does.</li>
        <li>Once it's running it's audio only. <b>Say "hint" if you blank, or "skip", "repeat", "check", "pause", "stop".</b> A hint gives you the opening words, then more, then the whole thing.</li>
        <li>Skip, repeat and pause also work from your steering-wheel and lock-screen buttons.</li>
        <li>Don't read or tap the screen while you're moving. Change anything parked.</li>
      </ul>
    </div>`;

  const read = () => {
    d.set = $("#dset").value; d.mode = $("#dmode").value; d.pace = $("#dpace").value;
    d.voiceName = $("#dvoice").value; d.rate = +$("#drate").value; d.loop = $("#dloop").value === "1";
    d.voice = SR ? $("#dvc").value === "1" : false;
    d.carbtn = $("#dcar").value === "1";
    save(); return d;
  };
  ["#dset", "#dmode", "#dpace", "#dvoice", "#drate", "#dloop", "#dvc", "#dcar"].forEach(s => $(s).onchange = read);

  $("#dtest").onclick = async () => {
    const cfg = read();
    ttsLive = false;
    $("#dtestmsg").textContent = "Playing…";
    await speakOne("Sound check. The board will call an item, then leave you silence to recite into.", cfg);
    $("#dtestmsg").textContent = ttsLive
      ? "That played. If you heard nothing, it's the volume or the silent switch, not the app."
      : "This phone never started speaking (voices found: " + VOICES.length + "). Check the silent switch and media volume, then try again.";
  };

  $("#dgo").onclick = () => {
    const cfg = { ...read() };
    const ids = sets.find(s => s[0] === cfg.set)[2];
    if (!ids.length) { alert("Nothing in that set yet. Learn a few items first, or pick All Required Knowledge."); return; }
    // Unlock speech and audio in the tap, before anything that can await --
    // the mic prompt below ends the gesture, and after that iOS goes silent.
    // No TTS.cancel() here: on iOS a cancel before the first utterance can
    // wedge the synthesizer silent for the rest of the page's life.
    ttsLive = false;
    speakOne("Stand by.", cfg);
    keepStart(cfg.carbtn);
    driveRun(ids, cfg);
  };
}

function driveRun(ids, cfg) {
  const whole = cfg.mode !== "board";
  const build = () => shuffle(ids).map(id => makeCall(id, whole));
  let deck = build(), i = 0, spoken_n = 0;
  const c = controller();

  app.innerHTML = `
    <div class="dnow">
      <div class="dcount" id="dc">1 of ${deck.length}</div>
      <div class="dtitle" id="dt">Starting…</div>
      <div class="dstate muted" id="ds">Screen stays on. Audio only from here.</div>
    </div>
    <div class="dctl">
      <button class="dbtn" id="dhint">Hint</button>
      <button class="dbtn" id="dnext">Skip</button>
      <div class="drow">
        <button class="dbtn ghost" id="dagain">Repeat</button>
        <button class="dbtn ghost" id="dpause">Pause</button>
        <button class="dbtn ghost" id="dstop">Stop</button>
      </div>
      <p class="muted dsay" id="dsay"></p>
    </div>`;

  const setPaused = p => {
    c.paused = p;
    try { p ? TTS.pause() : TTS.resume(); } catch {}
    $("#dpause") && ($("#dpause").textContent = p ? "Resume" : "Pause");
    $("#ds") && ($("#ds").textContent = p ? "Paused." : "Audio only from here.");
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = p ? "paused" : "playing";
  };
  let flashT = null;
  const flash = msg => {
    const el = $("#dsay"); if (!el) return;
    el.textContent = msg; clearTimeout(flashT);
    flashT = setTimeout(() => { const e2 = $("#dsay"); if (e2) e2.textContent = voiceHelp; }, 2200);
  };
  const act = {
    hint: () => { c.hintReq = true; flash("Hint."); },
    next: () => { c.jump = 1; flash("Skipping."); },
    again: () => { c.again = true; flash("Again."); },
    answer: () => { c.nudge = true; flash("Checking."); },
    pause: () => { setPaused(true); flash("Paused."); },
    resume: () => { setPaused(false); flash("Going."); },
    stop: () => { c.stop = true; flash("Stopping."); }
  };
  $("#dhint").onclick = act.hint;
  $("#dnext").onclick = act.next;
  $("#dagain").onclick = act.again;
  $("#dpause").onclick = () => (c.paused ? act.resume() : act.pause());
  $("#dstop").onclick = act.stop;

  if ("mediaSession" in navigator) {
    const ms = navigator.mediaSession, h = {
      play: act.resume, pause: act.pause,
      nexttrack: act.next, previoustrack: act.again,
      seekforward: act.answer, seekbackward: act.hint,
      stop: act.stop
    };
    for (const k in h) { try { ms.setActionHandler(k, h[k]); } catch {} }
  }

  const ui = (idx, call) => {
    const it = item(call.id);
    $("#dc") && ($("#dc").textContent = `${idx + 1} of ${deck.length}`);
    $("#dt") && ($("#dt").textContent = it.title);
    // the car's display reads this
    if ("mediaSession" in navigator && window.MediaMetadata) {
      try { navigator.mediaSession.metadata = new MediaMetadata({ title: it.title, artist: `${idx + 1} of ${deck.length} · ${it.ref}`, album: (OCS.short || "") + " Required Knowledge" }); } catch {}
    }
  };

  async function sayCall(call, idx) {
    const it = item(call.id);
    const lines = call.lines.map(l => spoken(l, it));
    await c.say(`Number ${idx + 1}.`, cfg);
    await c.wait(350);
    if (cfg.mode === "listen") {
      await c.say(call.text, cfg); await c.wait(500);
      for (const l of lines) { await c.say(l, cfg); await c.wait(320); }
    } else if (cfg.mode === "echo") {
      await c.say(call.text + " Repeat each line after me.", cfg); await c.wait(450);
      for (let k = 0; k < lines.length; k++) {
        await c.say(lines[k], cfg);
        await reciteGap(c, call, it, cfg, gapFor(lines[k], cfg), k);
      }
      touch(call.id);
    } else {
      await c.say(call.text, cfg);
      await reciteGap(c, call, it, cfg, gapFor(call.lines.join(" "), cfg));
      await c.say("Check yourself.", cfg); await c.wait(300);
      for (const l of lines) { await c.say(l, cfg); await c.wait(300); }
      touch(call.id);
    }
    await c.wait(900);
  }

  const voiceHelp = cfg.voice && SR
    ? 'Say "hint", "skip", "repeat", "check", "pause" or "stop".'
    : "Voice commands off — use the buttons or your steering wheel.";
  $("#dsay").textContent = voiceHelp;
  let VC = null;
  if (cfg.voice) {
    VC = voiceCommands(k => act[k] && act[k]());
    if (VC) { c.talk = () => VC && VC.hush(); c.quiet = () => VC && VC.listen(); }
  }

  (async () => {
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
    await sleep(250);
    setTimeout(() => {
      if (ttsLive) return;
      // Nothing has been spoken. The likeliest reason is the mic holding the
      // audio session, so give it up rather than drill in silence.
      if (VC) { VC.stop(); VC = null; c.talk = null; c.quiet = null; }
      const el = $("#ds");
      if (el) el.textContent = "No sound, so voice commands are off for this run. Use the buttons.";
      const sy = $("#dsay");
      if (sy) sy.textContent = "If it still won't talk, check the volume and the iPhone silent switch.";
    }, 3500);
    try { await c.say(`${deck.length} calls. Recite out loud. Eyes on the road.`, cfg); await c.wait(600); } catch {}

    while (!c.stop) {
      const call = deck[i]; ui(i, call);
      let advance = 1, done = false;
      try { await sayCall(call, i); done = true; }
      catch (e) {
        if (e === STOP) break;
        if (c.again) { c.again = false; advance = 0; }
        else { advance = c.jump || 1; c.jump = 0; }
        try { TTS.cancel(); } catch {}
        await sleep(200);
      }
      if (c.stop) break;
      if (done) spoken_n++;
      i += advance;
      if (i < 0) i = 0;
      if (i >= deck.length) {
        if (!cfg.loop) break;
        deck = build(); i = 0;
        try { await c.say("That's the set. Going again.", cfg); await c.wait(500); } catch (e) { if (e === STOP) break; }
      }
    }
    try { TTS.cancel(); } catch {}
    VC && VC.stop();
    keepStop(); releaseMedia();
    S.drive.runs = (S.drive.runs || 0) + 1; S.drive.calls = (S.drive.calls || 0) + spoken_n; save();
    if (!document.querySelector(".dnow")) return;
    app.innerHTML = `
      <h2>Done driving</h2>
      <div class="card req" style="text-align:center">
        <div class="score">${spoken_n}</div>
        <div class="muted">calls drilled${cfg.mode === "listen" ? " (listen mode — nothing marked)" : ", logged against those items"}</div><br>
        <button class="btn" id="dback">Set up another run</button>
      </div>
      <div class="card"><p class="muted" style="margin:0;font-size:14px">Anything you blanked on, run through <b>Learn</b> when you're parked — driving is review, not where you memorize something new.</p></div>`;
    $("#dback").onclick = () => go("drive");
  })();

  cleanup = () => {
    c.stop = true;
    try { TTS.cancel(); } catch {}
    VC && VC.stop();
    clearTimeout(flashT);
    keepStop(); releaseMedia();
  };
}


// ---------- KIT (checklists: packing lists, room and locker standards) ----------
// Ticks are keyed by the item's own words, not its position, so re-ordering a
// list or inserting an item never silently moves somebody's ticks.
const ckKey = (lid, t) => lid + "|" + t.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 48);
const ckAll = () => (S.checks = S.checks || {});
const ckOn = (lid, t) => !!ckAll()[ckKey(lid, t)];
function ckCount(l) {
  let done = 0, n = 0;
  l.groups.forEach(g => g.items.forEach(i => { n++; if (ckOn(l.id, i.t)) done++; }));
  return [done, n];
}

function kit(listId) {
  const all = OCS.checklists || [];
  if (!all.length) {
    app.innerHTML = `<div class="card"><p class="muted">This course has no checklists yet.</p></div>`;
    return;
  }
  const l = all.find(x => x.id === listId);
  return l ? kitList(l) : kitIndex(all);
}

function kitIndex(all) {
  app.innerHTML = `
    <h2>Checklists</h2>
    <p class="muted">Tick as you go. Progress is saved in this browser.</p>
    ${all.map(l => {
      const [d, n] = ckCount(l);
      return `<button class="item" data-kit="${esc(l.id)}">
        <span class="dot ${d === 0 ? "" : d === n ? "solid" : "learning"}"></span>
        <span class="grow">${esc(l.title)} <small>· ${d} of ${n}</small></span>
        <span class="tag">${esc(l.src || "")}</span></button>`;
    }).join("")}`;
  app.querySelectorAll("[data-kit]").forEach(b => b.onclick = () => go("kit", b.dataset.kit));
}

function kitList(l) {
  const draw = () => {
    const [d, n] = ckCount(l);
    app.innerHTML = `
      <div class="row" style="justify-content:space-between;align-items:baseline">
        <h2 style="margin:0">${esc(l.title)}</h2>
        <span class="tag">${esc(l.src || "")}</span>
      </div>
      ${l.note ? `<p class="muted">${esc(l.note)}</p>` : ""}
      <div class="card">
        <div class="row" style="justify-content:space-between">
          <b>${d} of ${n}</b>
          <span class="muted">${n - d} to go</span>
        </div>
        <div class="bar"><span style="width:${n ? Math.round(d / n * 100) : 0}%"></span></div>
      </div>
      ${l.groups.map(g => `
        <div class="card">
          <div class="gname">${esc(g.name)}</div>
          ${g.items.map(i => `
            <label class="ck${ckOn(l.id, i.t) ? " on" : ""}">
              <input type="checkbox" data-t="${esc(i.t)}"${ckOn(l.id, i.t) ? " checked" : ""}>
              <span class="grow">${i.q ? `<b class="qty">${esc(i.q)}</b> ` : ""}${esc(i.t)}${
                i.n ? `<small class="note">${esc(i.n)}</small>` : ""}</span>
            </label>`).join("")}
        </div>`).join("")}
      <div class="row">
        <button class="btn ghost" id="kback">All checklists</button>
        <button class="btn ghost" id="kclear">Clear ticks</button>
      </div>`;

    app.querySelectorAll(".ck input").forEach(cb => cb.onchange = () => {
      const k = ckKey(l.id, cb.dataset.t);
      if (cb.checked) ckAll()[k] = 1; else delete ckAll()[k];
      save();
      cb.parentElement.classList.toggle("on", cb.checked);
      const [dd, nn] = ckCount(l);
      const b = app.querySelector(".card b");
      if (b) b.textContent = `${dd} of ${nn}`;
      const g = app.querySelector(".card .muted");
      if (g) g.textContent = `${nn - dd} to go`;
      const bar = app.querySelector(".bar span");
      if (bar) bar.style.width = (nn ? Math.round(dd / nn * 100) : 0) + "%";
    });
    $("#kback").onclick = () => go("kit");
    $("#kclear").onclick = () => {
      if (!confirm(`Clear every tick on "${l.title}"?`)) return;
      l.groups.forEach(g => g.items.forEach(i => { delete ckAll()[ckKey(l.id, i.t)]; }));
      save(); draw();
    };
  };
  draw();
}

// ---------- the site: course catalog, routing, backup ----------
const STORE = "course-prep:";
const LEGACY = "ocs-sop-study-v1";
const PACKS = {};
let SITE = { name: "Course Prep", tagline: "" }, CATALOG = [];

const VIEWS = [["plan", "Plan"], ["recite", "Learn"], ["board", "Board"],
  ["cards", "Cards"], ["order", "Order"], ["drill", "Drill"], ["drive", "Drive"],
  ["kit", "Kit"]];

function renderNav(on) {
  const has = v => v !== "kit" || (OCS && (OCS.checklists || []).length);
  $("#nav").innerHTML = on ? VIEWS.filter(([v]) => has(v))
    .map(([v, l]) => `<button data-v="${v}">${l}</button>`).join("") : "";
  const cn = $("#cname");
  if (cn) { cn.hidden = !on; cn.textContent = on ? (OCS.short || OCS.title || "") : ""; }
}

async function getJSON(url) {
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw new Error(url + " returned " + r.status);
  return r.json();
}

// Everything course-specific is set up here, so switching courses is just
// loading another pack. Nothing above this line knows about OCS.
function initCourse(pack) {
  OCS = pack;
  KEY = STORE + pack.id;
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch {}
  // Progress saved before the site had more than one course belongs to OCS.
  if (raw === null && pack.id === "ocs") { try { raw = localStorage.getItem(LEGACY); } catch {} }
  try { S = JSON.parse(raw) || {}; } catch { S = {}; }
  fresh();

  ITEMS = [
    ...(pack.recitals || []).map(r => ({ ...r, kind: "recital" })),
    ...(pack.sequences || []).map(s => ({
      id: "L-" + s.id, title: s.title, ref: s.ref, kind: "list",
      lines: s.steps.map((x, i) => `${i + 1}. ${x}`)
    }))
  ];
  PLAN = pack.plan || [];
  REQ = pack.reqTag || "\u2605 Required Knowledge";
  // Fact ids are derived from the question, not the array index: inserting or
  // re-ordering a fact must never move somebody's flashcard progress onto a
  // different card. Index ids saved before this change are migrated once.
  (pack.facts || []).forEach((f, i) => { f.id = factId(f.q); f.oldId = "f" + i; });
  // Two questions hashing alike would silently share one card's progress.
  // Vanishingly unlikely, but cheap to rule out: on a clash, both fall back
  // to their index id, which is unique by construction.
  const byId = {};
  (pack.facts || []).forEach(f => (byId[f.id] = byId[f.id] || []).push(f));
  Object.values(byId).forEach(g => { if (g.length > 1) g.forEach(f => (f.id = f.oldId)); });
  migrateFactIds(pack.facts || []);
  const seqCards = (pack.sequences || []).map(s => ({ id: "s-" + s.id, cat: "Lists", req: s.ref, q: s.title, a: s.steps.map((x, i) => (i + 1) + ". " + x).join("\n"), long: true }));
  const recCards = (pack.recitals || []).map(r => ({ id: "r-" + r.id, cat: "Recitals", req: r.ref, q: "Recite: " + r.title, a: r.lines.join("\n"), long: true }));
  ALL = [...(pack.facts || []), ...seqCards, ...recCards];
  CATS = [...new Set(ALL.map(c => c.cat))];
}

// A short stable hash of the question text. Collisions would merge two cards'
// progress, so initCourse checks for them and falls back to the index there.
function factId(q) {
  let h = 2166136261;
  for (let i = 0; i < q.length; i++) { h ^= q.charCodeAt(i); h = Math.imul(h, 16777619); }
  return "f_" + (h >>> 0).toString(36);
}

// One-time: progress saved under the old index ids ("f0", "f1", ...) moves to
// the new content ids. Facts have only ever been appended, so position i still
// means the same question. Runs once per course, then records that it has.
function migrateFactIds(facts) {
  if (!facts.length || (S.idv || 0) >= 1) return;
  const box = S.box || {};
  const moved = {};
  facts.forEach(f => { if (box[f.oldId] != null && box[f.id] == null) moved[f.id] = box[f.oldId]; });
  Object.assign(box, moved);
  S.box = box; S.idv = 1; save();
}

function courseDot(id) {
  try {
    const raw = localStorage.getItem(STORE + id) || (id === "ocs" ? localStorage.getItem(LEGACY) : null);
    if (!raw) return "new";
    const o = JSON.parse(raw) || {};
    return Object.keys(o.last || {}).length || Object.keys(o.rec || {}).length ? "learning" : "new";
  } catch { return "new"; }
}

function catalog(msg) {
  const ready = CATALOG.filter(c => c.ready), soon = CATALOG.filter(c => !c.ready);
  app.innerHTML = `
    ${msg ? `<div class="card" style="border-color:var(--bad)"><b>${esc(msg)}</b></div>` : ""}
    <h2>${esc(SITE.name)}</h2>
    <p class="sub">${esc(SITE.tagline || "")}</p>
    ${ready.length ? `<div class="items">${ready.map(c => `
      <button class="item" data-course="${esc(c.id)}">
        <span class="dot ${courseDot(c.id)}"></span>
        <span class="grow"><b>${esc(c.title)}</b><br><small>${esc([c.kind, c.branch].filter(Boolean).join(" \u00b7 "))}</small></span>
        <span class="tag">${esc(c.short || "")}</span>
      </button>`).join("")}</div>` : ""}
    ${soon.length ? `<div class="card" style="margin-top:12px"><b>Not built yet</b>
      <p class="muted" style="font-size:14px;margin:6px 0 10px">The study engine already handles these. What they need is content.</p>
      ${soon.map(c => `<div class="soon"><span class="grow">${esc(c.title)}</span><span class="tag">${esc(c.kind || "")}</span></div>`).join("")}</div>` : ""}
    <div class="card"><b>Back up your progress</b>
      <p class="muted" style="font-size:14px;margin:6px 0 10px">Progress is kept in this browser alone \u2014 no account, nothing uploaded. Take a code or a file to move it to another phone or laptop.</p>
      <div class="row">
        <button class="btn ghost sm" id="bexp">Copy backup code</button>
        <button class="btn ghost sm" id="bfile">Download file</button>
        <button class="btn ghost sm" id="bimp">Restore</button>
      </div>
      <textarea id="bbox" rows="4" style="display:none;width:100%;margin-top:10px" spellcheck="false"></textarea>
      <div class="row" id="brow" style="display:none;margin-top:8px"><button class="btn sm" id="bdo">Restore from this code</button></div>
      <p class="muted" id="bmsg" style="font-size:13px;margin:8px 0 0"></p>
    </div>`;
  app.querySelectorAll("[data-course]").forEach(b => b.onclick = () => { location.hash = "#/" + b.dataset.course; });
  wireBackup();
}

const b64 = s => btoa(unescape(encodeURIComponent(s)));
const unb64 = s => decodeURIComponent(escape(atob(s)));

function backupData() {
  const out = { v: 1, at: new Date().toISOString(), courses: {} };
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf(STORE) === 0) {
        try { out.courses[k.slice(STORE.length)] = JSON.parse(localStorage.getItem(k)); } catch {}
      }
    }
    if (!out.courses.ocs) { const l = localStorage.getItem(LEGACY); if (l) out.courses.ocs = JSON.parse(l); }
  } catch {}
  return out;
}

function wireBackup() {
  const msg = t => { const el = $("#bmsg"); if (el) el.textContent = t; };
  $("#bexp").onclick = async () => {
    const data = backupData(), n = Object.keys(data.courses).length;
    if (!n) return msg("Nothing saved yet \u2014 study something first.");
    const code = b64(JSON.stringify(data));
    const box = $("#bbox"); box.style.display = "block"; box.value = code; box.select();
    $("#brow").style.display = "none";
    try { await navigator.clipboard.writeText(code); msg(`Copied. ${n} course${n > 1 ? "s" : ""} of progress.`); }
    catch { msg("Select the text above and copy it."); }
  };
  $("#bfile").onclick = () => {
    const data = backupData();
    if (!Object.keys(data.courses).length) return msg("Nothing saved yet \u2014 study something first.");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
    a.download = "course-prep-backup-" + isoDay() + ".json";
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    msg("Downloaded. Keep it somewhere you'll find it.");
  };
  $("#bimp").onclick = () => {
    const box = $("#bbox"); box.style.display = "block"; box.value = ""; box.focus();
    $("#brow").style.display = "flex";
    msg("Paste a backup code (or the contents of a backup file), then restore.");
  };
  $("#bdo").onclick = () => {
    const txt = ($("#bbox").value || "").trim();
    if (!txt) return msg("Paste the code first.");
    let data;
    try { data = JSON.parse(txt[0] === "{" ? txt : unb64(txt)); } catch { return msg("That doesn't look like a backup code."); }
    if (!data || !data.courses) return msg("That backup has no progress in it.");
    const ids = Object.keys(data.courses);
    if (!ids.length) return msg("That backup has no progress in it.");
    try { ids.forEach(id => localStorage.setItem(STORE + id, JSON.stringify(data.courses[id]))); }
    catch { return msg("This browser wouldn't let the app save. Private browsing?"); }
    msg(`Restored ${ids.length} course${ids.length > 1 ? "s" : ""}: ${ids.join(", ")}. Reloading\u2026`);
    setTimeout(() => location.reload(), 900);
  };
}

async function route() {
  if (cleanup) { cleanup(); cleanup = null; }
  window.scrollTo(0, 0);
  const id = (location.hash.match(/^#\/([a-z0-9_-]+)/i) || [])[1];
  if (!id) { OCS = OCS || {}; renderNav(false); catalog(); return; }
  const c = CATALOG.find(x => x.id === id);
  if (!c || !c.ready) { renderNav(false); catalog(`There's no course called "${id}" yet.`); return; }
  app.innerHTML = `<div class="card muted">Loading ${esc(c.title)}\u2026</div>`;
  try { PACKS[id] = PACKS[id] || await getJSON("content/" + id + ".json"); }
  catch (e) { renderNav(false); catalog("Couldn't load that course: " + String(e.message || e)); return; }
  initCourse(PACKS[id]);
  renderNav(true);
  go("plan");
}

(async () => {
  try {
    const cat = await getJSON("content/index.json");
    SITE = cat.site || SITE;
    CATALOG = cat.courses || [];
  } catch (e) {
    app.innerHTML = `<div class="card"><b>Couldn't load the course list.</b>
      <p class="muted" style="margin:6px 0 0;font-size:14px">${esc(String(e.message || e))}</p>
      <p class="muted" style="margin:6px 0 0;font-size:14px">Opening index.html straight off the disk won't work \u2014 the courses are fetched, so it needs to be served over http. On GitHub Pages it's fine.</p></div>`;
    return;
  }
  const brand = $("#brand");
  if (brand && SITE.name) {
    const w = String(SITE.name).split(" "), last = w.pop();
    brand.innerHTML = (w.length ? esc(w.join(" ")) + " " : "") + "<span>" + esc(last) + "</span>";
  }
  document.title = SITE.name + (SITE.tagline ? " \u2014 " + SITE.tagline : "");
  window.addEventListener("hashchange", route);
  route();
})();

})();
