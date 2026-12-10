/* Interactive Grammar for Writing workbook inside the site shell. */
export function mountWritingCourse(host, data, {lessonId, initialStage, storageKey, signal, hrefForTopic, openTopic, openCatalog, practiceView, hrefForPractice, openPractice, verifyPlan}) {
const main = document.createElement("section");
main.className = "shell";
host.append(main);
let view = lessonId ? "#" + lessonId + (Number.isInteger(initialStage) ? "/" + (initialStage + 1) : "") : practiceView ?? "#course";
const sections = {
  A: {label:"Academic Task 1"},
  GT: {label:"General Training Task 1"},
  E: {label:"Task 2"},
  G: {label:"Grammatika"},
  L: {label:"Lug‘at va iboralar"}
};
const stages = ["Tushunish", "Mustahkamlash", "Yordam bilan qo‘llash", "Mustaqil qo‘llash"];
const lessonIndex = new Map(data.lessons.map(lesson => [lesson.id, lesson]));
const labIndex = new Map(data.labs.map(item=>[item.id, item]));
const colors = ["#4f46e5", "#a9492e", "#745319", "#19775f"];
let state = {lessons:{}, workshops:{}, clocks:{}, labs:{}};
let storageWorks = true;
let searchQuery = "";
let clockInterval;
let catalogHref = "#course";

try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (saved && typeof saved === "object") {
    for (const key of ["lessons", "workshops", "clocks", "labs"]) {
      if (saved[key] && typeof saved[key] === "object") state[key] = saved[key];
    }
  }
  localStorage.setItem(storageKey + "-probe", "1");
  localStorage.removeItem(storageKey + "-probe");
} catch (error) {
  storageWorks = false;
}

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch (error) {
    storageWorks = false;
    const notice = host.getElementById("storage-notice");
    if (notice) notice.hidden = false;
  }
}

function el(tag, attributes = {}, ...content) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (value !== false && value !== null && value !== undefined) node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...content);
  return node;
}
function link(label, href, className, topic) {
  if (href.startsWith("https://")) return el("a", {href, class:className}, label);
  const practice = href === "#lab" || href.startsWith("#lab/");
  const destination = href.slice(1).split("/")[0];
  const remote = lessonIndex.has(destination) && !href.includes("/");
  const catalogLink = lessonId && (href === "#course" || href.startsWith("#section/"));
  const control = el("a", {
    href: practice ? hrefForPractice(href) : remote ? hrefForTopic(destination) : catalogLink ? "/app/grammar?tab=writing" : href,
    class:className, "aria-label":topic ? label+" · "+topic : null
  },label);
  control.addEventListener("click",event=>{
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (practice) openPractice(href);
    else if (remote) openTopic(destination);
    else if (catalogLink) openCatalog();
    else show(href);
  });
  return control;
}

function show(href) {
  view = href;
  render(true);
}
const paragraph = (value, className, language) => el("p", {class:className, lang:language}, value);
const button = (label, action, attrs = {}) => {
  const control = el("button", {type:"button", ...attrs}, label);
  control.addEventListener("click", action);
  return control;
};

function progressFor(id) {
  return state.lessons[id] ??= {done:[false,false,false,false], completed:{}, chosen:{}, drafts:{}, compared:{}, structured:{}, checks:{}};
}
function firstIncompleteStage(progress) {
  return progress.done.findIndex(done => !done);
}
function isLessonComplete(progress) {
  return progress?.done.every(Boolean) ?? false;
}
function countWords(value) {
  return (value.match(/[\p{L}\p{N}]+(?:[.’'–-][\p{L}\p{N}]+|,[0-9]+)*/gu) || []).length;
}
function lessonHash(id, stage) {
  return stage === undefined ? "#" + id : "#" + id + "/" + (stage + 1);
}
function fullCount() {
  return data.lessons.filter(lesson => isLessonComplete(state.lessons[lesson.id])).length;
}
function makeDetails(label, ...contents) {
  return el("details", {}, el("summary", {}, label), ...contents);
}
function displayHTML(markup) {
  const article = el("div", {class:"prose"});
  article.innerHTML = markup;
  for (const table of article.querySelectorAll("table")) {
    const container = el("div", {class:"scroll-table"});
    table.replaceWith(container);
    container.append(table);
  }
  return article;
}

function currentRoute() {
  const path = view.slice(1);
  const [key, argument, step] = path.split("/");
  if (key === "lab") return {key, detail:argument, stage:step ? Number(step) - 1 : 0};
  if (lessonIndex.has(key)) return {lesson:lessonIndex.get(key), stage:argument ? Number(argument)-1 : null, key:"course"};
  if (key === "section" && Object.hasOwn(sections,argument)) return {section:argument, key:"course"};
  if (key === "models") return {key, detail:argument};
  return {key:"course"};
}

function renderCatalog(route) {
  const activeSection = route.section;
  catalogHref = activeSection ? "#section/" + activeSection : "#course";
  const results = el("div",{id:"catalog-results",class:"grammar-book-grid"});
  const search = el("input",{
    type:"search",class:"grammar-book-search",maxlength:"100",placeholder:"Mavzuni qidiring…",
    "aria-label":"Mavzuni qidiring","aria-controls":"catalog-results"
  });
  const filters = el("nav",{class:"grammar-book-level-group","aria-label":"Grammar for Writing bo‘limlari"});
  function addFilter(label,href,active) {
    const filter = link(label,href,"button grammar-book-level"+(active ? " primary" : ""));
    if (active) filter.setAttribute("aria-current","page");
    filters.append(filter);
  }
  addFilter("Barcha mavzular","#course",!activeSection);
  for (const [id,section] of Object.entries(sections)) {
    addFilter(section.label,"#section/"+id,activeSection===id);
  }
  const count = el("p",{class:"grammar-book-count",role:"status"});
  const complete = fullCount();
  const heading = el("header",{class:"grammar-book-heading"},
    el("h1",{},"Grammar for Writing"),
    el("div",{class:"course-tools"},
      link("Yozish amaliyoti","#lab","button primary"),
      link("Namunalar","#models","button ghost")));
  const controls = el("div",{class:"grammar-book-controls"},
    el("label",{class:"grammar-book-search-box"},
      el("span",{class:"grammar-book-search-icon","aria-hidden":"true"},"⌕"),search),
    filters);
  const catalog = el("section",{class:"grammar-book-catalog"},
    heading,controls,
    el("div",{class:"grammar-book-catalog-status"},
      count,paragraph(complete+" / "+data.lessons.length+" mavzu yakunlandi")),
    results);
  if (activeSection==="L") catalog.append(el("section",{class:"resource-card glossary"},
    el("h2",{},"Tezkor lug‘at"),
    ...data.vocabulary.map(item=>makeDetails(item.title,displayHTML(item.html))),
    link("Xarita iboralari va misollar",labPath("maps"),"button ghost")));
  main.append(catalog);
  search.value = searchQuery;
  const normalize = value => value.normalize("NFKC").toLocaleLowerCase("uz").replace(/[ʻʼ‘’]/g,"'");
  function drawCatalog() {
    const terms = normalize(search.value.trim()).split(/\s+/).filter(Boolean);
    const visible = data.lessons.filter(lesson => {
      if (activeSection && lesson.section!==activeSection) return false;
      const text = normalize([lesson.id,lesson.title,lesson.goal,sections[lesson.section].label].join(" "));
      return terms.every(term=>text.includes(term));
    });
    count.textContent = visible.length + " ta mavzu";
    results.replaceChildren(...visible.map(renderTopicCard));
    if (!visible.length) results.append(paragraph("Qidiruvga mos mavzu topilmadi.","grammar-book-empty"));
  }
  search.addEventListener("input",()=>{ searchQuery=search.value; drawCatalog(); });
  drawCatalog();
}

function renderTopicCard(lesson) {
  const saved = state.lessons[lesson.id];
  const done = Object.values(saved?.completed ?? {}).filter(Boolean).length;
  const action = isLessonComplete(saved) ? "Takrorlash" : done || Object.values(saved?.drafts ?? {}).some(Boolean) ? "Davom etish" : "Boshlash";
  return el("article",{class:"grammar-book-card"},
    el("div",{class:"grammar-book-card-top"},
      el("span",{class:"grammar-book-code"},lesson.id),
      el("span",{class:"grammar-book-stage"},"4 bosqich")),
    el("h2",{class:"grammar-book-card-title"},lesson.title),
    paragraph(lesson.goal,"grammar-book-card-summary"),
    el("div",{class:"grammar-book-card-bottom"},
      el("span",{class:"grammar-book-progress"},done+" / 16 mashq"),
      link(action,lessonHash(lesson.id),"button primary grammar-book-card-link",lesson.title)),
    el("progress",{max:"16",value:done,"aria-label":lesson.title+" · bajarilgan mashqlar"}));
}

function backToCatalog() {
  return link("← Back",catalogHref,"button ghost grammar-book-back");
}

function renderLesson(route) {
  const lesson = route.lesson;
  const progress = progressFor(lesson.id);
  const first = firstIncompleteStage(progress);
  const validStage = Number.isInteger(route.stage) && route.stage >= 0 && route.stage < stages.length;
  const stage = validStage ? route.stage : first === -1 ? stages.length - 1 : first;
  const sameSection = data.lessons.filter(item => item.section === lesson.section);
  const position = sameSection.findIndex(item => item.id === lesson.id);
  const prereq = el("p", {class:"prereq"});
  const topics = (lesson.prereq.match(/(?:GT|A|E|G|L)\d\d/g) || []).filter(id => lessonIndex.has(id));
  if (topics.length) {
    prereq.append("Tayanch darslar", " · ");
    topics.forEach((id,index)=>{
      if (index) prereq.append(" · ");
      prereq.append(link(lessonIndex.get(id).title,lessonHash(id)));
    });
  }
  const head = el("header", {class:"lesson-head"},
    lessonId ? "" : backToCatalog(),
    el("span",{class:"grammar-book-code"},lesson.id),
    el("h1", {class:"grammar-book-detail-title"}, lesson.title),
    paragraph(lesson.goal),
    prereq.childNodes.length ? prereq : "");
  const stepList = el("ol", {class:"steps", "aria-label":"Mashq bosqichlari"});
  stages.forEach((label, index) => {
    const stepControl = button("", () => show(lessonHash(lesson.id,index)), {
      "aria-current":index===stage ? "step" : null, "data-complete":progress.done[index] ? "true" : "false"
    });
    stepControl.append(el("span",{class:"step-number","aria-hidden":"true"},progress.done[index] ? "✓" : String(index+1)),
      el("span",{class:"step-text"},label));
    stepList.append(el("li", {}, stepControl));
  });
  const stagePanel = el("section", {class:"stage", "aria-labelledby":"stage-title"},
    el("h2", {id:"stage-title"}, stages[stage]));
  main.append(head, stepList, stagePanel);
  renderStage(stagePanel,lesson,progress,stage);
  if (progress.done[stage]) {
    const incomplete = firstIncompleteStage(progress);
    const next = stage < stages.length - 1
      ? link("Keyingi bosqich →",lessonHash(lesson.id,stage+1),"button primary")
      : incomplete >= 0
        ? link("Tugallanmagan bosqichga o‘tish →",lessonHash(lesson.id,incomplete),"button primary")
        : sameSection[position+1]
          ? link("Keyingi mavzu →",lessonHash(sameSection[position+1].id),"button primary")
          : link("Mavzular ro‘yxati →",catalogHref,"button primary");
    next.id = "next-stage";
    const label = isLessonComplete(progress) ? "Mavzu yakunlandi." : "Bosqich yakunlandi.";
    stagePanel.append(paragraph(label,"status good"),el("div",{class:"actions"},next));
  }
  if (stage===0 && verifyPlan && lesson.id===lessonId &&
      ["focus","concept","probe"].every(key=>progress.completed[key])) {
    const status = el("p",{class:"status",role:"status"});
    const verify = button("Planda tasdiqlash",async ()=>{
      verify.disabled = true;
      status.textContent = "Natija tekshirilmoqda…";
      try {
        status.textContent = await verifyPlan(
          ["focus","concept","probe"].map(key=>[String(progress.chosen[key])])
        );
      } catch {
        status.textContent = "Natijani tasdiqlab bo‘lmadi. Qayta urinib ko‘ring.";
      } finally {
        verify.disabled = false;
      }
    },{class:"primary"});
    stagePanel.append(el("div",{class:"actions"},verify),status);
  }
  const nav = el("nav", {class:"lesson-links", "aria-label":"Darslar orasida yurish"});
  if (sameSection[position-1]) nav.append(link("← Oldingi dars", lessonHash(sameSection[position-1].id)));
  if (sameSection[position+1]) nav.append(link("Keyingi dars", lessonHash(sameSection[position+1].id)));
  if (["A18","E22"].includes(lesson.id)) nav.append(link("Yuqori darajadagi javoblar", "#models/advanced"));
  main.append(nav);
}

function renderExplanation(panel,lesson) {
  panel.append(...lesson.decision.split("\n\n").map(text => paragraph(text,"lead")),
    el("div",{class:"callout"},el("h3",{},"Qanday qaror qilamiz?"),paragraph(lesson.explanation)),
    paragraph(lesson.case,"callout"),
    el("div",{class:"case-grid"},
      el("article",{class:"example false"},el("h4",{},"Qayeri ochilmay qolgan?"),paragraph(lesson.weak,"preline","en")),
      el("article",{class:"example true"},el("h4",{},"Ishlangan misol"),paragraph(lesson.worked,"preline","en"))),
    paragraph(lesson.reason,"translation-note"));
  if (lesson.fieldNote || lesson.labLinks) {
    const practical = el("section",{class:"callout lesson-connection"});
    if (lesson.fieldNote) {
      const [title,description] = lesson.fieldNote;
      practical.append(el("h3",{},title),paragraph(description));
    }
    if (lesson.labLinks) {
      practical.append(el("nav",{class:"lab-links","aria-label":"Ushbu darsga mos amaliyot"},
        ...lesson.labLinks.map(id=>link(labIndex.get(id).title,labPath(id),"button ghost"))));
    }
    panel.append(practical);
  }
}

function renderStage(panel,lesson,progress,stage) {
  const tasks = lesson.exercises;
  const cards = [];
  const add = (key,title,draw) => cards.push({key,title,draw});
  const quiz = (key,title,question) => add(key,title,(card,save) => renderChoice(card,question,progress,key,save));
  const writing = (key,title,task,extra = {}) => add(key,title,(card,save) => renderModelExercise(card,task,progress,key,save,extra));
  const structured = (key,title,instructions,rows,answers) => add(key,title,(card,save) => {
    const block = progress.structured[key] ??= [];
    renderStructured(card,{instructions,rows,choices:rotateAnswers(answers,lesson.id),answers,block,key,
      accepted:progress.completed[key],onPass:save});
  });
  if (stage === 0) {
    quiz("focus","Qaysi javob mos keladi?",tasks.focus);
    quiz("concept","Asosiy qoidani tekshiring",tasks.concept);
    quiz("probe","Yangi vaziyatda tanlang",tasks.probe);
    add("reason","Tanlovingizni izohlang",(card,save) => {
      card.append(paragraph(tasks.probe.prompt,"callout prompt","en"),
        el("ol",{class:"reason-options",lang:"en"},...tasks.probe.options.map(option=>el("li",{},option))),
        paragraph("Javobingiz qaysi tafsilotga tayanganini ayting. Yaqin variantlardan bittasida nima noto‘g‘ri ekanini ham ko‘rsating."));
      renderReflection(card,progress,"reason",save,{
        minimum:8, label:"Izohingiz", feedback:tasks.probe.explanation
      });
    });
  } else if (stage === 1) {
    structured("match","Mosini toping","Har bir misol uchun eng mos izohni tanlang.",
      tasks.matches.map(([label])=>label),tasks.matches.map(([,answer])=>answer));
    quiz("editing","Tahrirda qaysi javob to‘g‘ri?",tasks.editing);
    writing("revision","Tahrir va qisqa yozuv",lesson.revise);
    writing("repair","Yangi misoldagi xatoni tuzating",tasks.repair);
  } else if (stage === 2) {
    structured("sequence","Yozish qadamlarini tartiblang","Amallarni bajarish tartibiga ko‘ra joylashtiring.",
      ["Birinchi qadam","Ikkinchi qadam","Uchinchi qadam"],tasks.sequence);
    add("plan","Javobni rejalang",(card,save) => {
      card.append(paragraph(lesson.guided.prompt,"callout prompt","en"),
        paragraph("Bu topshiriqqa javob yozishdan oldin ikki bandli reja tuzing. Har bir bandda nima yozishingizni aniq ayting."));
      renderReflection(card,progress,"plan",save,{minimum:8,lines:2,label:"Rejangiz",
        feedback:"Har bandni topshiriq bilan tekshiring. " + tasks.sequence.join(" ")});
    });
    writing("guided","Yordam bilan yozing",lesson.guided);
    add("rewrite","Misolni o‘z so‘zingiz bilan yozing",(card,save) => {
      card.append(paragraph(lesson.case,"callout"),paragraph(lesson.weak,"preline","en"));
      renderModelExercise(card,{
        prompt:"Yuqoridagi qoralamani to‘g‘rilab, mazmunini o‘z so‘zlaringiz bilan ingliz tilida yozing.",
        model:lesson.worked,minimum:Math.max(3,Math.min(20,Math.floor(countWords(lesson.worked)*0.6)))
      },progress,"rewrite",save,{promptLang:"uz"});
    });
  } else {
    writing("independent","Mustaqil javob yozing",lesson.independent,{timerKey:lesson.id});
    writing("transfer","Yangi vaziyatda mustaqil qo‘llang",tasks.transfer);
    add("review","Javobingizni tahrir qiling",(card,save) => {
      card.append(paragraph("Mustaqil javobingizni quyidagi mezonlar bilan tekshiring. Qaysi gapni qanday o‘zgartirganingizni yozing. Agar gapni saqlasangiz, mezonga qanday javob berishini tushuntiring."));
      const checklist = el("fieldset",{class:"checks"},el("legend",{},"O‘zimni tekshiraman"));
      lesson.independent.checks.forEach((criterion,index) => {
        const box = el("input",{type:"checkbox"});
        box.checked=Boolean(progress.checks[index]);
        box.disabled=Boolean(progress.completed.review);
        box.addEventListener("change",() => { progress.checks[index]=box.checked; persist(); });
        checklist.append(el("label",{},box,el("span",{},criterion)));
      });
      card.append(checklist);
      renderReflection(card,progress,"review",save,{minimum:8,label:"Tahriringiz va sababi",
        validate:() => {
          if (!progress.completed.independent) return "Avval «Mustaqil javob yozing» mashqini yakunlang.";
          if (!lesson.independent.checks.every((_,i) => progress.checks[i])) return "Har bir mezon bo‘yicha javobingizni tekshiring.";
          return "";
        }
      });
    });
    add("teach","Bu usulni boshqa o‘quvchiga tushuntiring",(card,save) => {
      card.append(paragraph("«" + lesson.title + "» mavzusi bo‘yicha qoidani sodda qilib tushuntiring. O‘zingiz yangi misol tuzing va bir keng tarqalgan xatoni qanday tuzatishni ko‘rsating."));
      renderReflection(card,progress,"teach",save,{minimum:12,label:"Qoida, sizning misolingiz va xatoning tuzatishi"});
    });
  }
  const numberDone = cards.filter(({key})=>progress.completed[key]).length;
  const title = el("p",{class:"exercise-summary"},numberDone + " / " + cards.length + " mashq bajarildi");
  const jumps = el("nav",{class:"exercise-jumps","aria-label":"Bosqich mashqlari"});
  panel.append(title,jumps);
  if (stage === 0) renderExplanation(panel,lesson);
  cards.forEach(({key,title,draw},index) => {
    const done = Boolean(progress.completed[key]);
    const card = el("section",{id:"exercise-"+key,class:"exercise exercise-card","aria-labelledby":"exercise-title-"+key});
    const heading = el("h3",{id:"exercise-title-"+key,tabindex:"-1"},(index+1) + ". " + title);
    const jump = button((index+1) + ". " + title,()=>{
      heading.focus({preventScroll:true});
      card.scrollIntoView({block:"start"});
    },{"data-complete":String(done)});
    jumps.append(jump);
    card.append(el("header",{class:"exercise-heading"},heading,done ? el("span",{class:"complete"},"Bajarildi") : ""));
    draw(card,() => {
      progress.completed[key] = true;
      progress.done[stage] = cards.every(item=>progress.completed[item.key]);
      persist();
      render(false);
      const focusTarget = progress.done[stage] ? "next-stage" : "exercise-title-"+key;
      host.getElementById(focusTarget)?.focus({preventScroll:!progress.done[stage]});
    });
    panel.append(card);
  });
}

function renderChoice(panel,question,progress,key,finish) {
  const field = el("fieldset",{class:"options"},el("legend",{lang:question.lang || "en"},question.prompt));
  const status = el("p",{class:"status",role:"status"});
  const done = Boolean(progress.completed[key]);
  question.options.forEach((option,index) => {
    const input = el("input",{type:"radio",name:"choice-"+key,value:index});
    input.checked = progress.chosen[key] === index;
    input.disabled = done;
    input.addEventListener("change",() => {
      progress.chosen[key] = index;
      status.textContent = "";
      status.className = "status";
      persist();
    });
    field.append(el("label",{class:"choice"},input,el("span",{lang:"en"},option)));
  });
  panel.append(field);
  if (done) {
    panel.append(paragraph(question.explanation,"status good"));
    return;
  }
  panel.append(el("div",{class:"actions"},button("Tekshirish",() => {
    const choice = progress.chosen[key];
    if (choice === question.right) {
      finish();
      return;
    }
    status.className = "status bad";
    status.textContent = choice === undefined ? "Avval bitta variantni tanlang."
      : "Yana bir bor tekshiring. Har bir variantni vaziyatdagi tafsilotlar bilan solishtiring.";
  },{class:"primary"})),status);
}

function renderReflection(panel,progress,key,finish,task) {
  const done = Boolean(progress.completed[key]);
  const status = el("p",{class:"status",role:"status"});
  const draft = writingField(key+"-answer",task.label,progress.drafts[key],value=>{
    progress.drafts[key]=value;
    persist();
  },{lang:"uz",spellcheck:false,readOnly:done,count:true,minimum:task.minimum});
  panel.append(...draft.elements);
  if (done) {
    if (task.feedback) panel.append(paragraph(task.feedback,"status good"));
    return;
  }
  panel.append(el("div",{class:"actions"},button("Javobni saqlash",() => {
    const error = task.validate?.() || (!meetsTask(draft.text.value,task) ? compareRequirement(task) : "");
    if (error) {
      status.className = "status bad";
      status.textContent = error;
      return;
    }
    finish();
  },{class:"primary"})),status);
}

function rotateAnswers(values,id) {
  const offset = Number(id.match(/\d+/)[0]) % (values.length - 1) + 1;
  return values.slice(offset).concat(values.slice(0,offset));
}

function renderStructured(panel,{instructions,rows,choices,answers,block,key,accepted,onPass}) {
  panel.append(paragraph(instructions,"status"));
  const fields = el("div",{class:"structured"});
  const status = el("p",{class:"status",role:"status"});
  const controls = rows.map((label,index)=>{
    const id = key + "-" + index;
    const select = el("select",{id, "data-writing-task":key});
    select.append(el("option",{value:""},"Variant tanlang"));
    for (const choice of choices) select.append(el("option",{value:choice},choice));
    select.value = block[index] || "";
    select.disabled = Boolean(accepted);
    select.addEventListener("change", () => {
      block[index] = select.value;
      status.textContent = "";
      persist();
    });
    fields.append(el("div",{class:"structured-row"},el("label",{for:id},label),select));
    return select;
  });
  panel.append(fields);
  if (accepted) {
    panel.append(paragraph("To‘g‘ri. Tanlovlaringiz saqlandi.","status good"));
  } else {
    const verify = button("Tekshirish",()=>{
      const selected = controls.map(input=>input.value);
      if (selected.some(value=>!value) || new Set(selected).size !== selected.length) {
        status.className="status bad";
        status.textContent="Har bir qatorda bittadan turli javobni tanlang.";
        return;
      }
      const incorrect = answers.filter((answer,index)=>answer!==selected[index]).length;
      if (incorrect) {
        status.className="status bad";
        status.textContent=incorrect+" ta javobni qayta ko‘rib chiqing. Ma’no va vazifaga qarang.";
        return;
      }
      onPass();
    },{class:"primary"});
    panel.append(el("div",{class:"actions"},verify),status);
  }
}

function meetsTask(value, task) {
  return countWords(value) >= task.minimum
    && (!task.lines || value.split(/\n+/).filter(line=>countWords(line)>=3).length >= task.lines);
}

function compareRequirement(task) {
  return "Kamida " + task.minimum + " so‘z yozing"
    + (task.lines ? ", javobni " + task.lines + " mazmunli qatorga ajrating." : ".");
}

function renderModelExercise(panel,task,progress,key,finish,{timerKey,promptLang = "en"} = {}) {
  const done = Boolean(progress.completed[key]);
  const firstAnswer = el("p",{class:"preline",lang:"en"});
  const sample = task.paragraphNotes ? el("div",{class:"lab-annotated-answer"},
    ...task.model.split("\n\n").map((part,index)=>el("section",{class:"lab-model-paragraph"},
      paragraph(part,"preline","en"),
      makeDetails((index+1)+"-paragraf tahlili",paragraph(task.paragraphNotes[index])))))
    : paragraph(task.model,"preline","en");
  if (task.minutes) panel.append(makeTimer(timerKey,task.minutes,Boolean(progress.compared[key])));
  if (task.visual) panel.append(renderVisual(task.visual));
  panel.append(paragraph(task.prompt,"callout prompt",promptLang));
  if (task.hint) panel.append(makeDetails("Yordam",paragraph(task.hint)));
  const model = el("div",{class:"model",hidden:true},
    el("h4",{},"Javobingiz va namuna"),
    el("div",{class:"case-grid"},
      el("div",{class:"example"},el("h5",{},"Birinchi javobingiz"),firstAnswer),
      el("div",{class:"example true"},el("h5",{},"Namuna"),sample)),
    paragraph("Topshiriqdagi ma’no, dalil va gap tuzilishini solishtiring.","status"));
  if (task.analysis) model.append(makeDetails("Namuna tahlili",listed(task.analysis)));
  const status = el("p",{class:"status",role:"status"});
  const input = writingField(key+"-answer","Javobingizni yozing",progress.drafts[key],value=>{
    progress.drafts[key]=value;
    persist();
    update(value);
  },{count:true,minimum:task.minimum,full:task.minimum>=30});
  const compare = button("Namuna bilan solishtirish",()=>{
    if (!meetsTask(input.text.value,task)) return;
    progress.compared[key]=input.text.value.trim();
    const clock = state.clocks[timerKey];
    if (clock && !clock.stoppedAt) clock.stoppedAt = Date.now();
    persist();
    update(input.text.value);
    if (task.minutes) render(false);
    host.getElementById(key+"-complete")?.focus();
  },{class:"primary",hidden:true});
  const complete = button("Solishtirdim",()=>{
    if (meetsTask(input.text.value,task) && meetsTask(progress.compared[key] || "",task)) finish();
  },{id:key+"-complete",class:"primary",hidden:true});
  function update(value) {
    const ready = meetsTask(value,task);
    const compared = meetsTask(progress.compared[key] || "",task);
    firstAnswer.textContent = compared ? progress.compared[key] : "";
    model.hidden = !ready || !compared;
    compare.hidden = !ready || compared;
    complete.hidden = !ready || !compared || done;
    status.textContent = ready ? "" : compareRequirement(task);
  }
  update(input.text.value);
  panel.append(...input.elements,model,el("div",{class:"actions"},compare,complete),status);
}

function writingField(id, label, value, update, options = {}) {
  const text = el("textarea", {
    id, class:"writing" + (options.full ? " full" : ""),
    maxlength:"14000", spellcheck:options.spellcheck !== false ? "true" : "false", lang:options.lang || "en",
    "aria-describedby":options.count ? id + "-count" : null
  });
  text.value = value || "";
  text.readOnly = Boolean(options.readOnly);
  const count = options.count ? el("small",{id:id+"-count",class:"word-count"}) : null;
  function showCount() {
    if (count) count.textContent = countWords(text.value) + " so‘z" + (options.minimum ? " · kamida " + options.minimum : "");
  }
  text.addEventListener("input", () => { update(text.value); showCount(); });
  showCount();
  return {text, elements:[el("label",{for:id,class:"field-label"},label),text,...(count ? [count] : [])]};
}

function makeTimer(key, minutes, submitted = false) {
  if (submitted && !state.clocks[key]) return paragraph("Vaqt o‘lchanmagan.","status");
  const display = el("span", {class:"status"});
  const action = button("Vaqtni boshlash",() => {
    state.clocks[key] = {start:Date.now()};
    persist();
    update();
  });
  function update() {
    const clock = state.clocks[key];
    const remaining = !clock ? minutes*60 : Math.max(0, minutes*60 - Math.floor(((clock.stoppedAt || Date.now()) - clock.start)/1000));
    display.textContent = (clock?.stoppedAt ? "Topshirilgandagi qolgan vaqt " : "Vaqt ") +
      Math.floor(remaining/60) + ":" + String(remaining%60).padStart(2,"0");
    action.hidden = Boolean(clock);
  }
  update();
  clearInterval(clockInterval);
  clockInterval = setInterval(update,1000);
  return el("div",{class:"actions"},action,display);
}

function renderVisual(visual) {
  const figure = el("figure",{class:"diagram"},el("figcaption",{lang:"en"},visual.caption));
  if (visual.type === "table") {
    const table = el("table",{lang:"en"},
      el("thead",{},el("tr",{},...visual.labels.map(label=>el("th",{scope:"col"},label)))),
      el("tbody",{},...visual.series.map(([label,...row])=>el("tr",{},
        el("th",{scope:"row"},label),...row.map(value=>el("td",{},String(value)))))));
    figure.append(el("div",{class:"scroll-table",tabindex:0,role:"region","aria-label":visual.caption},table));
  } else if (visual.type === "flow") {
    const flow = el("div",{class:"flow",lang:"en"});
    visual.nodes.forEach((node,index) => {
      if (index) flow.append(el("span",{"aria-hidden":"true"},"→"));
      flow.append(el("span",{class:"node"},node));
    });
    figure.append(flow);
  } else if (visual.type === "map" || visual.type === "gridmap") {
    const maps = el("div",{class:"map-wrap",lang:"en"});
    const names = ["North-west","North","North-east","West","Centre","East","South-west","South","South-east"];
    for (const [name,...cells] of visual.panels) {
      const grid = el("div",{class:visual.type==="gridmap" ? "map-grid" : "map-row"});
      cells.forEach((cell,index) => {
        const direction = visual.type==="gridmap" ? names[index] : ["North","Centre","South"][index];
        grid.append(el("span",{class:"map-cell",title:direction,"aria-label":direction + ": " + (cell || "empty")},cell));
      });
      maps.append(el("div",{class:"map-panel"},el("strong",{},name),grid));
    }
    figure.append(maps);
  } else {
    const canvas = el("canvas",{class:"chart",width:"660",height:"285","aria-hidden":"true"});
    figure.append(canvas);
    drawVisual(canvas,visual);
    const table = el("table",{lang:"en"},
      el("thead",{},el("tr",{},el("th",{scope:"col"},"Series"),...visual.labels.map(label=>el("th",{scope:"col"},label)))),
      el("tbody",{},...visual.series.map(([name,...values])=>el("tr",{},
        el("th",{scope:"row"},name),...values.map(value=>el("td",{},String(value)))))));
    figure.append(makeDetails("Ma’lumotlar jadvali",el("div",{class:"scroll-table"},table)));
  }
  if (visual.foot) figure.append(paragraph(visual.foot,"status","en"));
  return figure;
}

function drawVisual(canvas, visual) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.font = "15px system-ui";
  ctx.fillStyle = "#263229";
  if (visual.type === "pie") {
    visual.series.forEach(([name,...values],panel) => {
      const cx=visual.series.length===1 ? 330 : 165+panel*330;
      let angle=-Math.PI/2;
      ctx.textAlign="center";
      ctx.fillStyle="#263229";
      ctx.fillText(name,cx,23);
      values.forEach((value,index) => {
        const extent=value/100*Math.PI*2;
        ctx.beginPath();
        ctx.moveTo(cx,131);
        ctx.arc(cx,131,87,angle,angle+extent);
        ctx.closePath();
        ctx.fillStyle=colors[index];
        ctx.fill();
        ctx.fillStyle="white";
        ctx.fillText(value+"%",cx+Math.cos(angle+extent/2)*61,136+Math.sin(angle+extent/2)*61);
        angle+=extent;
      });
    });
    ctx.textAlign="left";
    chartLegend(visual.labels,249);
    return;
  }
  const x0=58, x1=630, y0=214, y1=22;
  ctx.lineWidth=1;
  for (let row=0;row<=4;row++) {
    const y=y0-(y0-y1)*row/4;
    ctx.strokeStyle="#d9dfd3";
    ctx.beginPath();ctx.moveTo(x0,y);ctx.lineTo(x1,y);ctx.stroke();
    ctx.fillStyle="#526154";ctx.textAlign="right";ctx.fillText(String(visual.max*row/4),x0-8,y+5);
  }
  const categoryWidth=(x1-x0)/visual.labels.length;
  const xFor=index => x0+categoryWidth*(index+.5);
  const yFor=value => y0-(y0-y1)*value/visual.max;
  visual.labels.forEach((label,index)=>{
    ctx.textAlign="center";ctx.fillStyle="#263229";ctx.fillText(label,xFor(index),237);
  });
  visual.series.forEach(([name,...values],seriesIndex)=>{
    ctx.fillStyle=colors[seriesIndex];ctx.strokeStyle=colors[seriesIndex];
    if (visual.type==="line") {
      ctx.lineWidth=3;
      ctx.setLineDash(seriesIndex===1 ? [8,5] : seriesIndex===2 ? [2,4] : []);
      ctx.beginPath();
      values.forEach((value,index)=>{ if(index)ctx.lineTo(xFor(index),yFor(value));else ctx.moveTo(xFor(index),yFor(value)); });
      ctx.stroke();
      ctx.setLineDash([]);
      values.forEach((value,index)=>{ctx.beginPath();ctx.arc(xFor(index),yFor(value),4,0,Math.PI*2);ctx.fill();});
    } else {
      const barWidth=Math.min(52,categoryWidth/(visual.series.length+1.4));
      values.forEach((value,index)=>{
        const x=xFor(index)+(seriesIndex-visual.series.length/2)*barWidth;
        ctx.fillRect(x+2,yFor(value),barWidth-4,y0-yFor(value));
        ctx.textAlign="center";
        ctx.fillText(String(value),x+barWidth/2,yFor(value)-6);
      });
    }
  });
  ctx.textAlign="left";
  chartLegend(visual.series.map(([name])=>name),263);

  function chartLegend(labels,y) {
    const widths=labels.map(label=>ctx.measureText(label).width+29);
    let x=(660-widths.reduce((sum,width)=>sum+width,0))/2;
    labels.forEach((label,i)=>{
      ctx.fillStyle=colors[i];ctx.fillRect(x,y-11,14,12);
      ctx.fillStyle="#263229";ctx.fillText(label,x+19,y);
      x+=widths[i];
    });
  }
}

function renderModels() {
  main.append(el("header",{class:"resource-head"},backToCatalog(),el("h1",{},"Namunalar va mashq banki"),
    paragraph("Avval savolga javob yozing. Keyin modeldagi qarorlar va to‘rtta mezon bo‘yicha izohni o‘qing.")));
  const models=el("section",{class:"resource-card"},el("h2",{},"To‘liq javob namunalari"));
  for (const item of data.models) models.append(makeDetails(item.title,displayHTML(item.html)));
  main.append(el("div",{class:"lab-links"},link("15 ta yangi yozish darsi","#lab","button primary"),
    link("Gap va paragraf tahriri",labPath("editing"),"button ghost")),models);
  renderAdvancedModels();
  const practice=el("section",{class:"resource-card",style:"margin-top:14px"},el("h2",{},"Qo‘shimcha mashqlar"));
  for (const item of data.practice) practice.append(makeDetails(item.title,displayHTML(item.html)));
  main.append(practice);
}

function renderAdvancedModels() {
  const advanced = el("section",{class:"resource-card",id:"advanced-models",tabindex:"-1"},
    el("h2",{},"Yuqori band mezonlariga yo‘naltirilgan mashq"),
    paragraph("Bu namunalarni 8.0, 8.5 va 9.0 darajalarida kutiladigan yozuv xususiyatlarini solishtirish uchun yozdik. Raqamlar o‘rganish maqsadini ko‘rsatadi; namunalar imtihonda baholanmagan.","status"));
  for (const workshop of data.workshops) {
    const saved = state.workshops[workshop.id] ??= {draft:"", first:""};
    const reference = el("div",{class:"model",hidden:!countWords(saved.first)});
    if (saved.first) {
      reference.append(makeDetails("Birinchi javobim",paragraph(saved.first,"preline","en")));
      for (const model of workshop.models) {
        reference.append(makeDetails(model.target+" mezoniga yo‘naltirilgan namuna",
          paragraph(model.note,"status"),paragraph(model.model,"preline","en")));
      }
    }
    const section = el("section",{class:"exercise"},
      el("h3",{},workshop.title),paragraph(workshop.prompt,"callout preline","en"));
    const draft = writingField(workshop.id+"-answer","Avval o‘zingiz to‘liq javob yozing",saved.draft,
      value=>{saved.draft=value;persist(); show.hidden=Boolean(saved.first) || !meetsTask(value,workshop);},
      {count:true,minimum:workshop.minimum,full:true});
    const show = button("Namunalar bilan solishtirish",()=>{
      if (!meetsTask(draft.text.value,workshop)) return;
      saved.first=draft.text.value.trim();
      persist();
      render(false);
      host.getElementById("advanced-models")?.focus();
    },{class:"primary",hidden:Boolean(saved.first) || !meetsTask(saved.draft,workshop)});
    section.append(...draft.elements,el("div",{class:"actions"},show),reference);
    advanced.append(section);
  }
  main.append(advanced);
}

function ownProgress(id) {
  return state.labs[id] ??= {completed:{}, chosen:{}, drafts:{}, compared:{}};
}

function labPath(id, stage) {
  return "#lab/" + id + (stage === undefined ? "" : "/" + (stage+1));
}

function listed(items, lang = "uz") {
  return el("ul",{class:"lab-list",lang},...items.map(value=>el("li",{},value)));
}

function labHeading(title, description) {
  return el("header",{class:"resource-head lab-heading"},el("h1",{},title),paragraph(description));
}

function resourceNav() {
  return el("nav",{class:"lab-links","aria-label":"Yozish amaliyoti bo‘limlari"},
    link("Gap va paragraf tahriri",labPath("editing"),"button ghost"),
    link("Task 2 g‘oyalar banki",labPath("ideas"),"button ghost"),
    link("Xarita iboralari",labPath("maps"),"button ghost"),
    link("Tekshirish mezonlari",labPath("review"),"button ghost"));
}

function renderLabCatalog() {
  main.append(labHeading("Yozish amaliyoti",
    "Har bir darsda savolni tahlil qiling, qisqa tahrir bajaring, paragraf yozing va to‘liq javobingizni namuna bilan solishtiring."),
    resourceNav());
  const groups = [
    ["A","Academic Task 1","Raqam, birlik, davr, jarayon va xaritadagi o‘zgarishlar."],
    ["E","Task 2","Savol turiga mos reja, dalil va pozitsiya."]
  ];
  for (const [group,title,description] of groups) {
    const cards = data.labs.filter(item=>item.group===group).map(item=>{
      const completed = Object.values(state.labs[item.id]?.completed ?? {}).filter(Boolean).length;
      return el("article",{class:"grammar-book-card lab-card"},
        el("span",{class:"grammar-book-code"},item.skill),
        el("h3",{class:"grammar-book-card-title"},item.title),
        el("div",{class:"grammar-book-card-bottom"},
          el("span",{class:"grammar-book-progress"},completed+" / 5 mashq"),
          link(completed===5 ? "Takrorlash" : completed ? "Davom etish" : "Boshlash",
            labPath(item.id),"button primary grammar-book-card-link",item.title)),
        el("progress",{max:5,value:completed,"aria-label":item.title+" · bajarilgan mashqlar"}));
    });
    main.append(el("section",{class:"lab-catalog-group"},el("h2",{},title),paragraph(description,"lab-muted"),
      el("div",{class:"grammar-book-grid"},...cards)));
  }
}

function labReading(caseData) {
  return el("section",{class:"resource-card lab-prompt"},
    el("h2",{},"Savol"),paragraph(caseData.prompt,"callout prompt","en"),
    ...caseData.visuals.map(renderVisual));
}

function renderLabCase(caseData, stage) {
  const saved = ownProgress(caseData.id);
  const stepKeys = [["check-0"],["check-1","repair"],["guided"],["full"]];
  const hasStep = index=>stepKeys[index].every(key=>Boolean(saved.completed[key]));
  const header = labHeading(caseData.title,caseData.skill);
  const tabList = el("ol",{class:"steps","aria-label":"Mashq bosqichlari"});
  stages.forEach((name,index)=>{
    const tab = button("",()=>openPractice(labPath(caseData.id,index)),{
      "aria-current":index===stage ? "step" : null,"data-complete":hasStep(index) ? "true" : "false"
    });
    tab.append(el("span",{class:"step-number","aria-hidden":"true"},hasStep(index) ? "✓" : String(index+1)),
      el("span",{class:"step-text"},name));
    tabList.append(el("li",{},tab));
  });
  const panel = el("section",{class:"stage lab-stage","aria-labelledby":"lab-stage-heading"},
    el("h2",{id:"lab-stage-heading",tabindex:"-1"},stages[stage]));
  main.append(header,tabList,labReading(caseData),panel);

  function done(key) {
    saved.completed[key] = true;
    persist();
    render(false);
    host.getElementById("lab-stage-heading")?.focus({preventScroll:true});
  }

  function showChoice(index) {
    const key = "check-"+index;
    const exercise = el("div",{class:"exercise"});
    renderChoice(exercise,{...caseData.questions[index],lang:"uz"},saved,key,()=>done(key));
    panel.append(exercise);
  }

  if (stage===0) {
    const decisions = el("div",{class:"lab-decisions"});
    for (const [title,description] of caseData.notes) {
      decisions.append(el("article",{class:"example"},el("h3",{},title),paragraph(description)));
    }
    const walkthrough = el("section",{class:"lab-walkthrough"},el("h3",{},"Savoldan rejagacha"));
    const steps = el("div",{class:"lab-walkthrough-steps"});
    for (const [title,body] of caseData.walkthrough) {
      steps.append(el("article",{},el("h4",{},title),paragraph(body)));
    }
    walkthrough.append(steps);
    panel.append(decisions,walkthrough,el("h3",{},"Asosiy belgini tekshiring"));
    showChoice(0);
  } else if (stage===1) {
    panel.append(el("div",{class:"callout"},
      el("h3",{},"Qaysi xatolarga e’tibor berish kerak?"),listed(caseData.traps)),
      el("h3",{},"Aniqlikni tekshiring"));
    showChoice(1);
    const repair = el("div",{class:"exercise"},el("h3",{},"Gapni tahrir qiling"));
    renderModelExercise(repair,caseData.repair,saved,"repair",()=>done("repair"),{promptLang:"uz"});
    panel.append(repair);
  } else if (stage===2) {
    panel.append(paragraph("Savolga mos bitta paragraf yoki bir necha bog‘langan gap yozing. Keyin tanlagan tafsilotlaringizni namuna bilan qiyoslang.","lab-muted"));
    renderModelExercise(panel,caseData.guided,saved,"guided",()=>done("guided"),{promptLang:"uz"});
  } else {
    const task = {...caseData.full,analysis:caseData.checks,paragraphNotes:caseData.modelNotes};
    panel.append(paragraph("Matnni yozib bo‘lgach, namuna bilan qiyoslang va tahrirlash uchun bitta aniq jihatni tanlang.","lab-muted"));
    renderModelExercise(panel,task,saved,"full",()=>done("full"),{timerKey:"lab:"+caseData.id,promptLang:"uz"});
    const selfReview = writingField("lab-note","Tahrirda nimani o‘zgartirasiz?",saved.drafts.review,
      value=>{ saved.drafts.review=value; persist(); },{lang:"uz"});
    if (saved.compared.full) panel.append(...selfReview.elements);
  }

  if (stage<stages.length-1) {
    panel.append(el("div",{class:"actions lab-next"},
      link(stages[stage+1]+" →",labPath(caseData.id,stage+1),"button ghost")));
  }
  const related = caseData.related.map(id=>link(lessonIndex.get(id).title,lessonHash(id),"button ghost"));
  main.append(el("nav",{class:"lab-links lab-related","aria-label":"Bog‘liq darslar"},...related));
}

function renderEditingLab() {
  main.append(labHeading("Gap va paragraf tahriri",
    "Har misolda bitta sifatni yaxshilang. O‘z matningizni yozib, keyin yechimni namuna bilan solishtiring."));
  for (const item of data.clinic) {
    const key = "edit-"+item.id;
    const saved = ownProgress(key);
    const card = el("section",{class:"resource-card lab-resource","aria-labelledby":key+"-title"},
      el("h2",{id:key+"-title",tabindex:"-1"},item.title),
      paragraph(item.before,"callout","en"),paragraph(item.instruction));
    renderModelExercise(card,{...item.exercise,analysis:[item.check]},saved,key,()=>{
      saved.completed[key]=true;
      persist();
      render(false);
      host.getElementById(key+"-title")?.focus({preventScroll:true});
    },{promptLang:"uz"});
    card.append(link(lessonIndex.get(item.lesson).title,lessonHash(item.lesson),"lab-lesson-ref"));
    main.append(card);
  }
}

function renderIdeaBank() {
  main.append(labHeading("Task 2 g‘oyalar banki",
    "G‘oyani savolga moslang. Avval sabab va ta’sirni yozing, keyin qaysi sharoitda bu dalil kuchsizlanishini tekshiring."));
  const cards = data.ideas.map(([group,title,chain,limit,example],index)=>{
    const id = "idea-"+index;
    const saved = ownProgress(id);
    const editor = writingField(id,"O‘z misolingiz yoki e’tirozingiz",saved.drafts.idea,
      value=>{ saved.drafts.idea=value; persist(); },{count:true});
    const card = el("article",{class:"grammar-book-card"},
      el("span",{class:"grammar-book-code",lang:"en"},group),
      el("h2",{class:"grammar-book-card-title"},title),
      paragraph(chain,"lab-chain"),paragraph(limit,"grammar-book-card-summary"),
      makeDetails("Misolni ochish",paragraph(example,"preline","en"),...editor.elements));
    return {card, searchable:[group,title,chain,example].join(" ").toLocaleLowerCase("uz")};
  });
  const search = el("input",{type:"search",class:"grammar-book-search",placeholder:"Mavzu yoki so‘z bo‘yicha qidiring…",
     "aria-label":"G‘oya qidirish",maxlength:100});
  const result = el("p",{class:"status",role:"status"});
  function filter() {
    const terms=search.value.trim().toLocaleLowerCase("uz").split(/\s+/).filter(Boolean);
    for (const item of cards) item.card.hidden = !terms.every(term=>item.searchable.includes(term));
    const count = cards.filter(item=>!item.card.hidden).length;
    result.textContent = count ? count+" ta g‘oya" : "Mos g‘oya topilmadi.";
  }
  search.addEventListener("input",filter);
  main.append(el("label",{class:"grammar-book-search-box"},el("span",{class:"grammar-book-search-icon","aria-hidden":"true"},"⌕"),search),
    result,el("div",{class:"grammar-book-grid lab-resource"},...cards.map(item=>item.card)));
  filter();
}

function renderMapReference() {
  main.append(labHeading("Xarita iboralari","Joylashuv, yo‘nalish va o‘zgarishni misol gap bilan o‘rganing."));
  const table = el("table",{class:"lab-visible-table"},
    el("thead",{},el("tr",{},...["Inglizcha ibora","O‘zbekcha ma’no","Misol"].map(value=>el("th",{scope:"col"},value)))),
    el("tbody",{},...data.mapWords.map(([phrase,meaning,example])=>el("tr",{},
      el("th",{scope:"row",lang:"en"},phrase),el("td",{},meaning),el("td",{lang:"en"},example)))));
  main.append(el("section",{class:"resource-card"},el("div",{class:"scroll-table",tabindex:0,
    role:"region","aria-label":"Xarita iboralari jadvali"},table),
    el("div",{class:"actions"},link("Xarita bo‘yicha mashq qilish",labPath("AC07"),"button primary"))));
}

function renderReviewGuide() {
  main.append(labHeading("Javobni to‘rtta mezon bilan tekshiring",
    "Avval mazmunni tekshiring, keyin tuzilish, so‘z tanlash va grammatika ustida ishlang."));
  const criteria = [
    ["Task Achievement / Task Response","Task 1 da asosiy belgi va raqamlarni tekshiring. Task 2 da savolning har bir bandiga javob, aniq fikr va unga tegishli dalil toping."],
    ["Coherence and Cohesion","Har paragrafning vazifasini bitta jumlada ayting. Gaplar orasidagi sabab va natija o‘quvchiga tushunarlimi?"],
    ["Lexical Resource","Umumiy so‘zlarni aniqroq qiling. Masalan, a problem o‘rniga qanday muammo ekanini ayting. Tanlagan so‘zning tabiiy birikmasini tekshiring."],
    ["Grammatical Range and Accuracy","Zamon, birlik-ko‘plik, artikl va gap chegaralarini tekshiring. Murakkab gap ishlatilsa, har qismi bir-biriga to‘g‘ri bog‘lansin."]
  ];
  main.append(el("section",{class:"resource-card"},el("h2",{},"Nimani tekshirish kerak?"),
    ...criteria.map(([title,value])=>el("article",{class:"exercise"},el("h3",{},title),paragraph(value)))),
    el("section",{class:"resource-card lab-resource"},el("h2",{},"Mustaqil mashq tartibi"),
      listed(["Savol talablarini ajrating. Qisqa reja tuzing va inglizcha javob yozing.",
        "Academic Task 1 uchun kamida 150 so‘z, taxminan 20 daqiqa ajrating. Task 2 uchun kamida 250 so‘z va taxminan 40 daqiqa.",
        "Namuna bilan bitta mazmuniy va bitta til xatosini qiyoslang. Zaif paragrafni qayta yozib, boshqa savolda shu usulni sinang."]),
      link("Rasmiy Writing baholash mezonlari","https://ielts.org/take-a-test/preparation-resources/writing-test-resources/","lab-lesson-ref")));
}

function renderLab(route) {
  const item = labIndex.get(route.detail);
  if (item) renderLabCase(item,route.stage);
  else if (route.detail==="editing") renderEditingLab();
  else if (route.detail==="ideas") renderIdeaBank();
  else if (route.detail==="maps") renderMapReference();
  else if (route.detail==="review") renderReviewGuide();
  else renderLabCatalog();
}

function render(moveFocus) {
  clearInterval(clockInterval);
  const route=currentRoute();
  main.replaceChildren();
  main.append(el("p",{
    id:"storage-notice",class:"callout",role:"status",hidden:storageWorks
  },"Bu brauzer javoblarni shu fayl uchun doimiy saqlashga ruxsat bermadi. Javoblar joriy ochiq oynada ishlaydi."));
  if (route.lesson) renderLesson(route);
  else if (route.key==="models") renderModels();
  else if (route.key==="lab") renderLab(route);
  else renderCatalog(route);
  if (route.key==="models" && route.detail==="advanced") {
    host.getElementById("advanced-models")?.scrollIntoView({block:"start"});
  } else if (moveFocus) {
    main.scrollIntoView({block:"start"});
  }
}

signal.addEventListener("abort",()=>clearInterval(clockInterval),{once:true});
render(false);
}
