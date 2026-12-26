// Parcours « Refaire mon CV » : offre, ancien CV ou questionnaire, relecture, annonce, aperçu.
import { readFile, openPdf, makePdf, makeDocx, blocks, letterBlocks, guard, ats } from "./docs.js";
const API = ""; // adresse du serveur (worker/). Vide : l'outil n'est pas ouvert au public.
const SITE = "https://lassb9.github.io/jobout/", MAXSUB = 10;

const $ = id => document.getElementById(id), app = $("app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
const get = (st, k) => { try { return JSON.parse(st().getItem(k)) } catch { return null } }, put = (st, k, v) => { try { v === null ? st().removeItem(k) : st().setItem(k, JSON.stringify(v)) } catch { /* stockage indisponible */ } };
const ses = () => sessionStorage, loc = () => localStorage;
const E0 = () => ({ role: "", company: "", place: "", start: "", end: "", tasks: "", results: "" }), D0 = () => ({ degree: "", school: "", place: "", year: "", detail: "" }), L0 = () => ({ lang: "", level: "" });
const P0 = () => ({ name: "", title: "", email: "", phone: "", city: "", link: "", summary: "", exp: [E0()], edu: [D0()], skills: "", tools: "", langs: [L0()], certs: "", extra: "", available: "", mobility: "", permit: "", questions: [], answers: [] });
const Q = new URLSearchParams(location.search), OFFERS = ["cv", "pack", "sub"];
let S = get(ses, "jo-cv") || { offer: "cv", step: 0, src: "", text: "", p: P0(), ok: false, job: "", lang: "", letterLang: "", code: "", out: null, tab: "" };
if (OFFERS.includes(Q.get("offre"))) S.offer = Q.get("offre");
if (S.busy) S.busy = "";
const inClaude = self.claude?.use ? claude.use("sample") : Promise.resolve(null);
let L = "fr", err = "", sample = null, ready = false, job = 0, files = {};
try { L = localStorage.getItem("jo-lang") === "en" ? "en" : "fr" } catch { /* français par défaut */ }
const t = (fr, en) => L === "fr" ? fr : en;
const save = () => put(ses, "jo-cv", { ...S, busy: "" });
const month = () => { const d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) };
const sub = () => { const s = get(loc, "jo-cv-sub"); return s && s.m === month() ? s : { p: s?.p || null, m: month(), n: 0 } };

/* ---------- Claude ---------- */
async function ask(kind, body) {
  sample ||= await inClaude; // version d'essai : la page interroge Claude avec le compte du visiteur
  if (sample) {
    const { build } = await import("./prompts.js"), q = build(kind, body); if (!q) throw new Error("input");
    try { return await sample.json(`${q.system}\n\nRéponds uniquement avec un objet JSON valable, sans texte autour, conforme à ce schéma :\n${JSON.stringify(q.schema)}\n\n${q.user}`, { modelTier: kind === "write" ? "complex" : "default" }) }
    catch (e) { throw new Error({ not_granted: "consent", rate_limited: "busy" }[e?.code] || "ai") }
  }
  if (!API) throw new Error("closed");
  let r; try { r = await fetch(API + "/" + kind, { method: "POST", headers: { "content-type": "application/json", "x-code": S.code }, body: JSON.stringify(body), signal: AbortSignal.timeout(150000) }) } catch { throw new Error("net") }
  const o = await r.json().catch(() => ({})); if (!r.ok) throw new Error(o.error || "ai"); return o;
}
const msg = c => ({
  big: t("Ce fichier dépasse 8 Mo. Choisissez-en un plus léger.", "This file is over 8 MB. Choose a smaller one."),
  type: t("Format non reconnu. Utilisez un fichier PDF, Word (.docx) ou texte.", "Format not recognised. Use a PDF, Word (.docx) or text file."),
  scan: t("Aucun texte lisible dans ce fichier : c'est sans doute une image ou un scan. Un ATS ne le lirait pas non plus. Collez le texte de votre CV ou remplissez le questionnaire.", "No readable text in this file: it is probably an image or a scan. An ATS could not read it either. Paste your CV text or fill in the questionnaire."),
  closed: t("La rédaction n'est pas encore ouverte. Vos réponses restent dans cette page.", "Writing is not open yet. Your answers stay on this page."),
  code: t("Code d'accès refusé. Vérifiez-le puis réessayez.", "Access code refused. Check it and try again."),
  busy: t("Trop de demandes en ce moment. Vos réponses sont gardées, réessayez dans une minute.", "Too many requests right now. Your answers are kept, try again in a minute."),
  consent: t("Claude n'a pas reçu votre accord pour cette page. Réessayez et acceptez la demande.", "Claude did not get your permission for this page. Try again and accept the request."),
  input: t("Le texte est trop court ou trop long. Vérifiez-le puis réessayez.", "The text is too short or too long. Check it and try again."),
  net: t("Connexion impossible. Vos réponses sont gardées, réessayez.", "Could not connect. Your answers are kept, try again.") }[c]
  || t("Une erreur est survenue. Vos réponses sont gardées, réessayez.", "Something went wrong. Your answers are kept, try again."));

/* ---------- écrans ---------- */
const btn = (a, x, c = "", more = "") => `<button type="button" class="btn ${c}" data-a="${a}" ${more}>${x}</button>`;
const alertBox = () => err ? `<div class="note err" role="alert">${esc(err)}</div>` : "";
const at = k => k.split(".").reduce((o, x) => o?.[x], S);
const fld = (k, label, { hint = "", area = 0, type = "text", ac = "", full = 0, ph = "" } = {}) => `<label class="f${full ? " full" : ""}" data-f="${k}"><span>${label}${hint ? ` <small>${hint}</small>` : ""}</span>${area ? `<textarea id="${k}" data-k="${k}" rows="${area}" placeholder="${esc(ph)}">${esc(at(k))}</textarea>` : `<input id="${k}" data-k="${k}" type="${type}" ${ac ? `autocomplete="${ac}"` : ""} placeholder="${esc(ph)}" value="${esc(at(k))}">`}</label>`;
const steps = () => [t("Départ", "Start"), t("Votre parcours", "Your background"), t("L'offre visée", "The job"), t("Votre CV", "Your CV")];

function start() {
  const O = [["cv", "CV Europe", t("1 CV, en français ou en anglais", "1 CV, in French or English")], ["pack", t("Pack bilingue", "Bilingual pack"), t("2 CV et 1 lettre de motivation", "2 CVs and 1 cover letter")], ["sub", t("Suivi candidatures", "Application support"), t("Votre CV adapté à 10 offres par mois", "Your CV adapted to 10 jobs a month")]], s = S.offer === "sub" ? sub() : {};
  return `<h2>${t("Que voulez-vous préparer ?", "What do you want to prepare?")}</h2>
<div class="pick" role="group">${O.map(([k, n, d]) => `<button type="button" class="opt" data-a="offer" data-v="${k}" aria-pressed="${S.offer === k}"><b>${n}</b><small>${d}</small></button>`).join("")}</div>
${s.p ? `<div class="note" style="margin-bottom:22px">${t(`Votre parcours est enregistré sur cet appareil. Il vous reste ${MAXSUB - s.n} adaptations ce mois-ci.`, `Your background is saved on this device. You have ${MAXSUB - s.n} adaptations left this month.`)}<div class="row" style="margin-top:10px">${btn("reuse", t("Adapter à une nouvelle offre", "Adapt to a new job"), "main sm")}${btn("forget", t("Effacer mes données", "Delete my data"), "sm")}</div></div>` : ""}
<h2>${t("Avez-vous déjà un CV ?", "Do you already have a CV?")}</h2>
<div class="two" role="group"><button type="button" class="opt" data-a="src" data-v="old" aria-pressed="${S.src === "old"}"><b>${t("Oui, j'ai un ancien CV", "Yes, I have an old CV")}</b><small>${t("Nous le lisons, vous vérifiez chaque information.", "We read it, you check every detail.")}</small></button><button type="button" class="opt" data-a="new"><b>${t("Non, je pars de zéro", "No, I start from scratch")}</b><small>${t("Un questionnaire complet, environ 10 minutes.", "A full questionnaire, about 10 minutes.")}</small></button></div>
${S.src === "old" ? `<div class="drop" id="drop"><b>${t("Déposez votre CV ici", "Drop your CV here")}</b><span class="small">PDF, Word (.docx) ${t("ou texte, 8 Mo au plus", "or text, 8 MB at most")}</span><label class="btn main">${t("Choisir un fichier", "Choose a file")}<input type="file" id="file" accept=".pdf,.docx,.txt"></label></div>
<details${S.text ? " open" : ""}><summary>${t("Ou coller le texte de mon CV", "Or paste my CV text")}</summary>${fld("text", t("Texte de votre CV", "Your CV text"), { area: 8 })}<div class="row">${btn("read", t("Lire ce texte", "Read this text"), "main")}</div></details>${gate()}` : ""}
${alertBox()}<p class="small" style="margin:22px 0 0">${t("Votre CV est analysé par Claude, l'IA d'Anthropic. Job out ne l'enregistre pas. Vos réponses restent dans ce navigateur jusqu'à la fermeture de l'onglet.", "Your CV is analysed by Claude, Anthropic's AI. Job out does not store it. Your answers stay in this browser until you close the tab.")}${S.offer === "sub" ? " " + t("Avec le suivi, votre parcours reste enregistré sur cet appareil jusqu'à ce que vous l'effaciez.", "With application support, your background stays saved on this device until you delete it.") : ""}</p>`;
}
const gate = () => self.claude?.use || !API ? "" : `<div style="margin-top:16px">${fld("code", t("Code d'accès", "Access code"))}</div>`;

const item = (list, i, title, body) => `<div class="item"><header><h3>${title} ${i + 1}</h3><button type="button" class="del" data-a="del" data-v="${list}" data-i="${i}">${t("Retirer", "Remove")}</button></header><div class="grid">${body}</div></div>`;
function form() {
  const p = S.p, old = S.src === "old";
  return `<h2>${old ? t("Relisez ce que nous avons lu", "Check what we read") : t("Parlez-nous de votre parcours", "Tell us about your background")}</h2>
<p class="sub">${old ? t("Corrigez les erreurs et complétez les vides. Votre nouveau CV ne contiendra que ce qui est écrit ici.", "Correct mistakes and fill the gaps. Your new CV will only contain what is written here.") : t("Écrivez comme vous parlez, nous mettons en forme. Plus vous donnez de détails et de chiffres, meilleur sera le CV.", "Write the way you speak, we handle the wording. The more details and figures you give, the better the CV.")}</p>
${old && S.text ? `<details><summary>${t("Voir le texte de l'ancien CV", "See the old CV text")}</summary><pre tabindex="0">${esc(S.text)}</pre></details>` : ""}${gaps()}
<section class="sec"><h3>${t("Vos coordonnées", "Your details")}</h3><p class="small">${t("Ni photo, ni âge, ni situation familiale : c'est inutile en Europe et cela gêne certains ATS.", "No photo, age or marital status: not needed in Europe, and it confuses some ATS.")}</p><div class="grid">
${fld("p.name", t("Prénom et nom", "Full name"), { ac: "name" })}${fld("p.title", t("Métier actuel ou recherché", "Current or target job"))}${fld("p.email", "E-mail", { type: "email", ac: "email" })}${fld("p.phone", t("Téléphone", "Phone"), { type: "tel", ac: "tel", hint: t("avec l'indicatif, +33", "with country code, +33") })}${fld("p.city", t("Ville et pays", "City and country"))}${fld("p.link", t("LinkedIn ou site", "LinkedIn or website"), { hint: t("facultatif", "optional") })}${fld("p.summary", t("Votre projet en deux phrases", "Your goal in two sentences"), { area: 3, full: 1, hint: t("Quel poste, dans quel pays, pourquoi ?", "Which job, which country, why?") })}</div></section>
<section class="sec"><h3>${t("Expériences", "Experience")}</h3><p class="small">${t("De la plus récente à la plus ancienne. Stages, intérim, bénévolat et petits boulots comptent.", "Most recent first. Internships, temp work, volunteering and small jobs all count.")}</p>
${p.exp.map((e, i) => { const k = `p.exp.${i}.`; return item("exp", i, t("Expérience", "Job"), fld(k + "role", t("Poste", "Job title")) + fld(k + "company", t("Entreprise", "Company")) + fld(k + "place", t("Ville", "City")) + `<div class="grid">${fld(k + "start", t("Début", "Start"), { ph: "03/2023" })}${fld(k + "end", t("Fin", "End"), { ph: t("ou aujourd'hui", "or present") })}</div>` + fld(k + "tasks", t("Ce que vous faisiez", "What you did"), { area: 4, full: 1, hint: t("une mission par ligne, avec les outils utilisés", "one task per line, with the tools you used") }) + fld(k + "results", t("Résultats et chiffres", "Results and figures"), { area: 2, full: 1, hint: t("clients par jour, équipe, ventes, délais, erreurs évitées", "customers per day, team size, sales, deadlines, errors avoided") })) }).join("")}${btn("add", t("Ajouter une expérience", "Add a job"), "sm", 'data-v="exp"')}</section>
<section class="sec"><h3>${t("Formations", "Education")}</h3><p class="small">${t("Diplômes, formations courtes, années d'études sans diplôme.", "Degrees, short courses, years of study without a degree.")}</p>
${p.edu.map((e, i) => { const k = `p.edu.${i}.`; return item("edu", i, t("Formation", "Course"), fld(k + "degree", t("Diplôme ou formation", "Degree or course")) + fld(k + "school", t("École", "School")) + fld(k + "place", t("Ville", "City")) + fld(k + "year", t("Année", "Year")) + fld(k + "detail", t("Spécialité, mention, projet", "Major, honours, project"), { full: 1, hint: t("facultatif", "optional") })) }).join("")}${btn("add", t("Ajouter une formation", "Add a course"), "sm", 'data-v="edu"')}</section>
<section class="sec"><h3>${t("Langues", "Languages")}</h3><p class="small">${t("Donnez un niveau de A1 à C2 si vous le connaissez, ou un score (TOEIC, IELTS).", "Give a level from A1 to C2 if you know it, or a score (TOEIC, IELTS).")}</p>${p.langs.map((e, i) => `<div class="item"><div class="grid">${fld(`p.langs.${i}.lang`, t("Langue", "Language"))}${fld(`p.langs.${i}.level`, t("Niveau", "Level"))}</div><button type="button" class="del" data-a="del" data-v="langs" data-i="${i}">${t("Retirer", "Remove")}</button></div>`).join("")}${btn("add", t("Ajouter une langue", "Add a language"), "sm", 'data-v="langs"')}</section>
<section class="sec"><h3>${t("Compétences et compléments", "Skills and extras")}</h3><p class="small">${t("Séparez les éléments par des virgules.", "Separate items with commas.")}</p><div class="grid">${fld("p.skills", t("Savoir-faire", "Skills"), { area: 3, hint: t("caisse, relation client, soudure TIG", "till, customer service, TIG welding") })}${fld("p.tools", t("Logiciels, machines, outils", "Software, machines, tools"), { area: 3, hint: "Excel, SAP, CACES 3" })}${fld("p.certs", t("Certifications et habilitations", "Certifications"), { area: 2 })}${fld("p.extra", t("Permis, bénévolat, intérêts", "Driving licence, volunteering, interests"), { area: 2 })}${fld("p.available", t("Disponibilité", "Availability"), { hint: t("tout de suite, dans 1 mois", "now, in 1 month") })}${fld("p.mobility", t("Mobilité", "Relocation"), { hint: t("pays ou villes acceptés", "countries or cities you accept") })}${fld("p.permit", t("Droit de travailler en Europe", "Right to work in Europe"), { hint: t("citoyen UE, titre de séjour", "EU citizen, residence permit"), full: 1 })}</div></section>
${p.questions.length ? `<section class="sec"><h3>${t("Quelques questions pour renforcer votre CV", "A few questions to strengthen your CV")}</h3><p class="small">${t("Répondez seulement si vous connaissez la réponse exacte.", "Answer only if you know the exact answer.")}</p><div class="grid">${p.questions.map((q, i) => fld(`p.answers.${i}`, esc(q), { full: 1 })).join("")}</div></section>` : ""}
${old ? `<label class="chk"><input type="checkbox" id="okbox" ${S.ok ? "checked" : ""}><span>${t("J'ai tout relu. Les informations ci-dessus sont exactes et complètes.", "I have checked everything. The information above is correct and complete.")}</span></label>` : ""}
<div id="err">${alertBox()}</div><div class="row end">${btn("back", t("Retour", "Back"))}${btn("valid", t("Valider et continuer", "Confirm and continue"), "main", old && !S.ok ? "disabled" : "")}</div>`;
}
const filled = e => Object.values(e).some(x => String(x).trim());
function gaps() {
  const p = S.p, g = []; if (S.src !== "old") return "";
  if (!p.email || !p.phone) g.push(t("vos coordonnées sont incomplètes", "your contact details are incomplete"));
  p.exp.forEach(e => { if (!filled(e)) return; const n = esc(e.company || e.role); if (!e.start || !e.end) g.push(t(`dates à préciser : ${n}`, `dates to complete: ${n}`)); if (!e.tasks && !e.results) g.push(t(`missions absentes : ${n}`, `tasks missing: ${n}`)); else if (!/\d/.test(e.tasks + e.results)) g.push(t(`aucun chiffre : ${n}`, `no figures: ${n}`)) });
  if (!p.langs.some(l => l.lang && l.level)) g.push(t("niveau de langue absent", "language level missing"));
  return g.length ? `<div class="note"><b>${t("À compléter si vous le pouvez", "To complete if you can")}</b><ul>${g.map(x => `<li>${x}</li>`).join("")}</ul></div>` : "";
}
const guess = s => { const w = " " + s.toLowerCase() + " ", n = r => (w.match(r) || []).length; return n(/ (the|and|you|with|for|our|will) /g) > n(/ (le|la|les|des|vous|pour|et|une) /g) ? "en" : "fr" };
function offer() {
  const l = S.lang || (S.job ? guess(S.job) : "fr"), choose = (k, v) => `<div class="two" role="group">${[["fr", t("En français", "In French")], ["en", t("En anglais", "In English")]].map(([x, n]) => `<button type="button" class="opt" data-a="set" data-v="${k}" data-x="${x}" aria-pressed="${v === x}"><b>${n}</b></button>`).join("")}</div>`;
  const ll = S.letterLang || (S.job ? guess(S.job) : "fr"), left = MAXSUB - sub().n;
  return `<h2>${t("Quelle offre visez-vous ?", "Which job are you applying for?")}</h2><p class="sub">${t("Collez le texte complet de l'annonce. Le CV reprendra ses mots-clés, seulement ceux qui correspondent à votre parcours.", "Paste the full listing. The CV will use its keywords, only those that match your background.")}</p>
<div style="margin-top:18px">${fld("job", t("Texte de l'annonce", "Job listing"), { area: 9, hint: S.offer === "sub" ? "" : t("facultatif, mais recommandé", "optional, but recommended") })}</div>
${S.offer === "pack" ? `<h3 style="margin-top:24px">${t("Langue de la lettre", "Cover letter language")}</h3>${choose("letterLang", ll)}<p class="small">${t("Vous recevrez un CV en français, un CV en anglais et cette lettre.", "You will get a CV in French, a CV in English and this letter.")}</p>` : `<h3 style="margin-top:24px">${t("Langue du CV", "CV language")}</h3>${choose("lang", l)}<p class="small">${t("Prenez la langue de l'annonce : c'est elle que lit l'ATS.", "Use the language of the listing: that is what the ATS reads.")}</p>`}
${S.offer === "sub" ? `<p class="small">${t(`Il vous reste ${left} adaptations sur ${MAXSUB} ce mois-ci.`, `You have ${left} of ${MAXSUB} adaptations left this month.`)}</p>` : ""}${gate()}
${alertBox()}<div class="row end">${btn("back", t("Retour", "Back"))}${btn("write", t("Rédiger mon CV", "Write my CV"), "main", S.offer === "sub" && left < 1 ? "disabled" : "")}</div>`;
}
const DOCN = { fr: ["CV en français", "CV in French"], en: ["CV en anglais", "CV in English"], letter: ["Lettre", "Cover letter"] };
function result() {
  const ks = Object.keys(S.out);
  return `<h2>${t("Voici votre CV", "Here is your CV")}</h2><p class="sub">${t("L'aperçu montre le fichier exact. Relisez chaque ligne : tout doit être vrai.", "The preview shows the exact file. Read every line: everything must be true.")}</p>
${ks.length > 1 ? `<div class="tabs">${ks.map(k => `<button type="button" class="btn sm${S.tab === k ? " main" : ""}" data-a="tab" data-v="${k}" aria-pressed="${S.tab === k}">${DOCN[k][L === "fr" ? 0 : 1]}</button>`).join("")}</div>` : ""}
<div class="out"><div class="pages" id="pages" role="img" aria-label="${t("Aperçu du document", "Document preview")}"></div><div class="side">
<div class="box"><h3>${t("Télécharger", "Download")}</h3><div class="row" style="margin-top:12px">${btn("dl", "Word", "main", 'data-v="docx" disabled')}${btn("dl", "PDF", "", 'data-v="pdf" disabled')}</div><p class="small" id="dlmsg" role="status" style="margin:10px 0 0">${t("Si le site de l'annonce accepte les deux, préférez le Word.", "If the job site accepts both, prefer Word.")}</p></div>
<div id="check" aria-live="polite"></div>${edit()}
<div class="row" style="margin:0">${S.offer === "sub" ? btn("next", t("Adapter à une autre offre", "Adapt to another job")) : ""}${btn("back", t("Modifier mes réponses", "Change my answers"))}${btn("reset", t("Tout effacer", "Clear everything"))}</div></div></div>${alertBox()}`;
}
function edit() {
  const k = "out." + S.tab, o = S.out[S.tab];
  if (S.tab === "letter") return `<details class="box" open style="margin:0"><summary>${t("Modifier la lettre", "Edit the letter")}</summary>${fld(k + ".text", t("Texte", "Text"), { area: 14 })}</details>`;
  return `<details class="box" style="margin:0"><summary>${t("Modifier le texte du CV", "Edit the CV text")}</summary>${fld(k + ".title", t("Titre", "Title"))}${fld(k + ".summary", t("Profil", "Profile"), { area: 4 })}${o.exp.map((e, i) => fld(`${k}.exp.${i}.role`, t("Poste", "Job title") + " " + (i + 1)) + `<label class="f"><span>${esc(S.p.exp[e.i].company)} <small>${t("une puce par ligne", "one bullet per line")}</small></span><textarea data-b="${i}" rows="5">${esc(e.bullets.join("\n"))}</textarea></label>`).join("")}<label class="f"><span>${t("Compétences", "Skills")}</span><textarea data-s="1" rows="3">${esc(o.skills.join(", "))}</textarea></label>${fld(k + ".certs", "Certifications")}${fld(k + ".extra", t("Informations complémentaires", "Additional information"), { area: 2 })}</details>`;
}
async function draw() { // aperçu réel : le PDF produit est relu puis dessiné
  const me = ++job, k = S.tab, o = S.out?.[k]; if (!o) return;
  try {
    const lang = k === "letter" ? o.lang : k, bl = k === "letter" ? letterBlocks(S.p, o.text, lang) : blocks(S.p, o, lang), who = S.p.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").replace(/Ł/g, "L").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/ß/g, "ss").replace(/[^A-Za-z]+/g, "-").replace(/^-|-$/g, "") || "candidat";
    const meta = { title: `${k === "letter" ? (lang === "en" ? "Cover letter" : "Lettre de motivation") : "CV"} ${S.p.name}`, author: S.p.name, lang }, name = `${k === "letter" ? (lang === "en" ? "Letter" : "Lettre") : "CV"}-${who}-${lang.toUpperCase()}`;
    const pdf = await makePdf(bl, meta); if (me !== job) return;
    files = { pdf: { name: name + ".pdf", data: new Blob([pdf], { type: "application/pdf" }) }, docx: { name: name + ".docx", data: makeDocx(bl, meta) } };
    const d = await openPdf(pdf), cs = [];
    for (let n = 1; n <= d.numPages; n++) { const pg = await d.getPage(n), v = pg.getViewport({ scale: 2 }), c = document.createElement("canvas"); c.width = v.width; c.height = v.height; await pg.render({ canvasContext: c.getContext("2d"), viewport: v }).promise; cs.push(c) }
    d.destroy(); if (me !== job || !$("pages")) return; $("pages").replaceChildren(...cs);
    app.querySelectorAll('[data-a="dl"]').forEach(b => b.disabled = false);
    if (k === "letter") { $("check").innerHTML = ""; return }
    const a = await ats(pdf, S.p, o, k); if (me !== job || !$("check")) return; const li = (ok, x) => `<li${ok ? "" : ' class="no"'}>${x}</li>`, jl = S.job && guess(S.job);
    $("check").innerHTML = `<div class="box"><h3>${t("Ce qu'un ATS lit dans ce fichier", "What an ATS reads in this file")}</h3><ul>${li(a.name && a.contact, a.name && a.contact ? t("Nom et coordonnées", "Name and contact details") : t("Nom ou coordonnées mal lus", "Name or contact details misread"))}${a.jobs[1] ? li(a.jobs[0] === a.jobs[1], t(`Expériences avec entreprise et dates : ${a.jobs[0]} sur ${a.jobs[1]}`, `Jobs with company and dates: ${a.jobs[0]} of ${a.jobs[1]}`)) : ""}${li(a.edu, t("Formations", "Education"))}${li(a.order, t("Rubriques dans le bon ordre, une seule colonne", "Sections in the right order, single column"))}${cs.length > 2 ? li(0, t("Plus de 2 pages : raccourcissez", "More than 2 pages: shorten it")) : ""}</ul>
${a.found.length + a.miss.length ? (jl !== k ? `<p class="small">${t("Annonce et CV ne sont pas dans la même langue : les mots-clés ne se comparent pas.", "The listing and the CV are in different languages, so keywords cannot be compared.")}</p>` : `<p style="margin:16px 0 0"><b>${t(`Mots-clés de l'annonce : ${a.found.length} sur ${a.found.length + a.miss.length}`, `Keywords from the listing: ${a.found.length} of ${a.found.length + a.miss.length}`)}</b></p><div class="kw">${a.found.map(x => `<span>${esc(x)}</span>`).join("")}</div>${a.miss.length ? `<p class="small" style="margin:14px 0 0">${t("Absents du CV. Ajoutez-les seulement s'ils sont vrais pour vous :", "Not in your CV. Add them only if they are true for you:")}</p><div class="kw no">${a.miss.map(x => `<span>${esc(x)}</span>`).join("")}</div>` : ""}`) : ""}
${o.fixed ? `<p class="small">${t("Nous avons retiré une phrase qui contenait un chiffre absent de vos réponses.", "We removed a sentence containing a figure that was not in your answers.")}</p>` : ""}<p class="small" style="margin:14px 0 0">${t("Contrôle fait sur ce fichier. Chaque recruteur règle son ATS à sa façon, aucun résultat n'est garanti.", "Checked on this file. Each recruiter sets up their ATS differently, no result is guaranteed.")}</p></div>`;
  } catch (e) { console.error(e); if (me === job && $("pages")) $("pages").innerHTML = `<div class="note err">${t("L'aperçu n'a pas pu s'afficher. Rechargez la page, vos réponses sont gardées.", "The preview could not be shown. Reload the page, your answers are kept.")}</div>` }
}
function render(focus) {
  document.documentElement.lang = L; $("lfr").setAttribute("aria-pressed", L === "fr"); $("len").setAttribute("aria-pressed", L === "en");
  if (S.step === 3 && !S.out) S.step = 2;
  app.className = "col" + (S.step === 3 && !S.busy ? " wide" : "");
  app.innerHTML = `<h1>${t("Refaire mon CV", "Redo my CV")}</h1><ol class="steps">${steps().map((x, i) => `<li class="${i <= S.step ? "on" : ""}${i === S.step ? " cur" : ""}"${i === S.step ? ' aria-current="step"' : ""}>${i + 1}. <span>${x}</span></li>`).join("")}</ol>
${!sample && !API && ready ? `<div class="note" style="margin:0 0 14px">${msg("closed")}</div>` : ""}<div class="panel" id="panel" tabindex="-1">${S.busy ? `<div class="busy" role="status"><div class="spin"></div><h2>${esc(S.busy)}</h2><p class="small">${t("Comptez 20 à 60 secondes. Gardez cette page ouverte.", "Allow 20 to 60 seconds. Keep this page open.")}</p></div>` : [start, form, offer, result][S.step]()}</div>`;
  if (focus) { $("panel").focus({ preventScroll: true }); scrollTo(0, 0) }
  if (S.step === 3 && !S.busy) draw(); save();
}
const go = n => { err = ""; S.step = n; render(true) };
async function work(label, fn) { if (S.busy) return; err = ""; S.busy = label; render(true); try { await fn() } catch (e) { console.warn(e); err = msg(e.message) } S.busy = ""; render(true) }

/* ---------- actions ---------- */
const read = () => work(t("Lecture de votre CV", "Reading your CV"), async () => {
  const o = await ask("extract", { text: S.text, ui: L }), p = P0(), s = x => typeof x === "string" ? x.trim() : "", list = (a, z) => (Array.isArray(a) ? a : []).map(e => Object.fromEntries(Object.keys(z).map(k => [k, s(e?.[k])]))).filter(filled);
  for (const k of ["name", "title", "email", "phone", "city", "link", "summary", "skills", "tools", "certs", "extra"]) p[k] = s(o[k]);
  p.exp = list(o.exp, E0()); p.edu = list(o.edu, D0()); p.langs = list(o.langs, L0()); p.exp.forEach(e => { if (e.end === "present") e.end = t("aujourd'hui", "present") });
  p.questions = (Array.isArray(o.questions) ? o.questions : []).map(s).filter(Boolean).slice(0, 6); p.answers = p.questions.map(() => "");
  S.p = p; S.ok = false; S.step = 1 });
const load = f => f && work(t("Lecture de votre CV", "Reading your CV"), async () => { S.text = ""; S.text = await readFile(f) }).then(() => S.text && !err && read());
const clean = () => { const p = S.p; return { ...p, exp: p.exp.filter(filled), edu: p.edu.filter(filled), langs: p.langs.filter(l => l.lang.trim()) } };
const write = () => work(t("Rédaction de votre CV", "Writing your CV"), async () => {
  S.p = clean(); const { name, email, phone, link, questions, answers, ...rest } = S.p; // les coordonnées ne sont pas envoyées pour la rédaction
  const profile = { ...rest, answers: questions.map((q, i) => ({ question: q, answer: answers[i] })).filter(x => x.answer?.trim()) }, base = { profile, job: S.job };
  const one = async (lang, letter, letterLang) => guard(await ask("write", { ...base, lang, letter, letterLang }), S.p, S.job);
  if (S.offer === "pack") {
    const ll = S.letterLang || (S.job ? guess(S.job) : "fr"), [fr, en] = await Promise.all([one("fr", ll === "fr", ll), one("en", ll === "en", ll)]), src = ll === "fr" ? fr : en;
    if (!src.letter) throw new Error("ai"); S.out = { fr, en, letter: { lang: ll, text: src.letter } }; delete src.letter; S.tab = ll;
  } else { const l = S.lang || (S.job ? guess(S.job) : "fr"); S.out = { [l]: await one(l, false) }; S.tab = l }
  if (S.offer === "sub") { const s = sub(); put(loc, "jo-cv-sub", { p: S.p, m: s.m, n: s.n + 1 }) }
  S.step = 3 });
function valid() {
  const p = S.p, bad = []; if (!p.name.trim()) bad.push("p.name"); if (!/^\S+@\S+\.\S+$/.test(p.email.trim())) bad.push("p.email"); if (!p.phone.trim()) bad.push("p.phone");
  if (!p.exp.some(filled) && !p.edu.some(filled)) { if (!p.exp.length) p.exp.push(E0()); bad.push("p.exp.0.role") }
  p.exp.forEach((e, i) => { if (!filled(e)) return; for (const k of ["role", "company", "start", "end"]) if (!e[k].trim()) bad.push(`p.exp.${i}.${k}`); if (!(e.tasks + e.results).trim()) bad.push(`p.exp.${i}.tasks`) });
  app.querySelectorAll(".miss").forEach(x => x.classList.remove("miss"));
  if (!bad.length) { S.p = clean(); return go(2) }
  bad.forEach(k => app.querySelector(`[data-f="${k}"]`)?.classList.add("miss"));
  $("err").innerHTML = `<div class="note err" role="alert">${t(`Il manque ${bad.length} réponse(s), entourées en orange.`, `${bad.length} answer(s) missing, outlined in orange.`)}</div>`; $(bad[0])?.focus();
}
async function download(k) {
  const f = files[k]; if (!f) return; const say = x => { if ($("dlmsg")) $("dlmsg").textContent = x };
  if (self.claude?.use) { const d = await claude.use("downloads"); if (!d) return say(t("Le téléchargement n'est pas disponible ici.", "Downloads are not available here.")); try { await d.save({ filename: f.name, data: f.data }); say(f.name) } catch { say(t("Téléchargement annulé.", "Download cancelled.")) } return }
  const a = document.createElement("a"); a.href = URL.createObjectURL(f.data); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); say(f.name);
}
const fresh = () => { S = { ...S, step: 0, src: "", text: "", p: P0(), ok: false, job: "", lang: "", letterLang: "", out: null, tab: "" } };
const ACT = {
  offer: v => { S.offer = v; S.out = null; render() }, src: v => { S.src = v; err = ""; render() }, read, write, valid,
  new: () => { if (S.src !== "new") { S.src = "new"; S.text = ""; S.p = P0(); S.ok = false } go(1) },
  reuse: () => { S.src = "new"; S.p = { ...P0(), ...sub().p }; S.job = ""; S.lang = ""; go(2) }, next: () => { S.job = ""; S.lang = ""; S.out = null; go(2) },
  forget: () => { put(loc, "jo-cv-sub", null); render() }, back: () => go(S.step === 3 ? 1 : S.step - 1), reset: () => { put(loc, "jo-cv-sub", null); fresh(); go(0) },
  add: v => { S.p[v].push({ exp: E0, edu: D0, langs: L0 }[v]()); render(); $(`p.${v}.${S.p[v].length - 1}.${{ exp: "role", edu: "degree", langs: "lang" }[v]}`)?.focus() },
  del: (v, b) => { S.p[v].splice(+b.dataset.i, 1); S.ok = false; render() }, set: (v, b) => { S[v] = b.dataset.x; render() }, tab: v => { S.tab = v; render() }, dl: v => download(v) };
app.addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (b && !b.disabled) ACT[b.dataset.a](b.dataset.v, b) });
let timer; const later = () => { app.querySelectorAll('[data-a="dl"]').forEach(b => b.disabled = true); clearTimeout(timer); timer = setTimeout(draw, 500) };
app.addEventListener("input", e => {
  const x = e.target, k = x.dataset.k;
  if (k) { const a = k.split("."), z = a.pop(); a.reduce((o, n) => o[n], S)[z] = x.value; x.closest(".miss")?.classList.remove("miss");
    if (S.step === 1 && S.src === "old" && S.ok) { S.ok = false; $("okbox").checked = false; app.querySelector('[data-a="valid"]').disabled = true } } // une correction demande une nouvelle validation
  if (x.dataset.b) S.out[S.tab].exp[x.dataset.b].bullets = x.value.split("\n").map(s => s.trim()).filter(Boolean);
  if (x.dataset.s) S.out[S.tab].skills = x.value.split(",").map(s => s.trim()).filter(Boolean);
  if (S.step === 3) later(); save();
});
app.addEventListener("change", e => {
  if (e.target.id === "okbox") { S.ok = e.target.checked; app.querySelector('[data-a="valid"]').disabled = !S.ok; save() }
  if (e.target.id === "file") load(e.target.files[0]);
  if (e.target.id === "job" && S.job) app.querySelectorAll('[data-a="set"]').forEach(b => S[b.dataset.v] || b.setAttribute("aria-pressed", b.dataset.x === guess(S.job))) });
for (const n of ["dragover", "dragleave", "drop"]) app.addEventListener(n, e => { const d = $("drop"); if (!d) return; e.preventDefault(); d.classList.toggle("over", n === "dragover"); if (n === "drop") load(e.dataTransfer.files[0]) });
const lang = l => { L = l; try { localStorage.setItem("jo-lang", l) } catch { /* sans mémoire */ } render() };
$("lfr").onclick = () => lang("fr"); $("len").onclick = () => lang("en");
if (self.claude?.use) $("home").href = SITE;
render();
inClaude.then(s => { sample = s; ready = true; if (!s) render() });
