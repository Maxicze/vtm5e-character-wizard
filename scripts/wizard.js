import {
  MODULE_ID, ATTRIBUTES, ATTRIBUTE_KEYS, ATTRIBUTE_SPREAD, SKILLS, SKILL_KEYS, SKILL_SPREADS,
  SPECIALTY_REQUIRED_SKILLS, DISCIPLINE_KEYS, CLANS, AGE_TIERS, THINBLOOD_GENERATIONS,
  PREDATOR_TYPES, BASE_HUMANITY, ADVANTAGE_DOTS, FLAW_DOTS, DISCIPLINE_SPREAD, THINBLOOD_MERITS, THINBLOOD_FLAWS
} from "./data.js";
import { compendium, isFlawEntry, thinBloodRole, baneVariantText, baneVariantName, BILINGUAL_MODULE } from "./compendium.js";

const { ApplicationV2 } = foundry.applications.api;

/**
 * Optional: W.o.D.5e Compendium Browser & XP Shop. When it is active (and new enough to have api.pick),
 * Flaws, Advantages, thin-blood Merits/Flaws, Discipline dots and powers are picked in the shop's window,
 * limited to that step and with free dots instead of XP. Without it the wizard uses its own forms.
 */
const SHOP_MODULE = "vtm5e-compendium-browser";

/** Advantages first: some Merits give Disciplines (thin-blood Alchemist, Discipline Affinity). */
const ALL_STEPS = [
  "intro", "concept", "clan", "attributes", "skills", "specialties", "predator",
  "thinblood", "flaws", "advantages", "disciplines", "powers", "touchstones", "summary"
];

/** Non-mechanical (or fill-in-later) steps that get a "Skip" button. */
const SKIPPABLE = new Set(["concept", "flaws", "advantages", "powers", "touchstones"]);
/** Steps picked in the shop's window when the shop is active. */
const SHOP_STEPS = new Set(["thinblood", "flaws", "advantages", "disciplines", "powers"]);

/** Predator Type key for "Other": a type from another book or the table's own. */
const CUSTOM_PREDATOR = "custom";

const L = (key) => game.i18n.localize(`VTMWIZ.${key}`);
const F = (key, data) => game.i18n.format(`VTMWIZ.${key}`, data);
const esc = (s) => Handlebars.escapeExpression(s ?? "");
const dots = (n) => "●".repeat(Math.max(0, n || 0));

const attrLabel = (k) => L(`Attr.${k}`);
const skillLabel = (k) => L(`Skill.${k}`);
const discLabel = (k) => L(`Disc.${k}`);
const clanLabel = (k) => L(`Clan.${k}`);
const predLabel = (k) => L(`Predator.${k}.Name`);
const specLabel = (k) => L(`Spec.${k}`);

function options(list, selected, { blank = false, label = (v) => v } = {}) {
  let html = blank ? `<option value="">${L("UI.Choose")}</option>` : "";
  for (const v of list) {
    html += `<option value="${esc(v)}" ${String(v) === String(selected) ? "selected" : ""}>${esc(label(v))}</option>`;
  }
  return html;
}

/** Clickable dots like on the wod5e character sheet: click a dot to set it, click the last one to take it away. */
function dotsInput(name, value, { max = 5, limit = max, min = 0, locked = 0 } = {}) {
  let html = "";
  for (let i = 1; i <= max; i++) {
    const cls = i <= locked ? "lock" : i <= locked + value ? "on" : i > limit ? "dis" : "";
    html += `<a class="${cls}" data-action="dot" data-name="${name}" data-n="${i - locked}" data-min="${min}" data-limit="${limit - locked}"></a>`;
  }
  return `<span class="vtmwiz-dots">${html}</span>`;
}

/** A row of buttons that sets one value (like the shop's filter chips). */
function chips(name, values, selected, label) {
  return `<div class="vtmwiz-chips">${values.map((v) =>
    `<button type="button" data-action="pickChip" data-name="${name}" data-value="${esc(v)}" class="${String(v) === String(selected) ? "active" : ""}">${label(v)}</button>`).join("")}</div>`;
}

/** Collapsible block with the full text of a compendium item. Compendium HTML is trusted module content. */
function fullDescription(entry, extra = "") {
  const text = entry?.system?.description ?? "";
  if (!text && !extra) return "";
  return `<details class="vtmwiz-desc"><summary><i class="fas fa-book-open"></i> ${L("UI.FullDescription")}</summary>
    <div class="vtmwiz-desc-text">${text}${extra}</div></details>`;
}

/** Count how many entries have each dot value: {3: 2, 2: 5, ...} */
function countDots(values) {
  const counts = {};
  for (const v of values) if (v > 0) counts[v] = (counts[v] ?? 0) + 1;
  return counts;
}

function spreadOk(spread, values) {
  const counts = countDots(values);
  const keys = new Set([...Object.keys(spread), ...Object.keys(counts)]);
  for (const k of keys) if ((counts[k] ?? 0) !== (spread[k] ?? 0)) return false;
  return true;
}

/** Renders "needed vs. have" chips for a dot spread. */
function spreadTracker(spread, counts) {
  return Object.keys(spread).sort((a, b) => b - a).map((d) => {
    const need = spread[d];
    const have = counts[d] ?? 0;
    const cls = have === need ? "ok" : have > need ? "over" : "";
    return `<span class="vtmwiz-chip ${cls}">${dots(d)} : ${have} / ${need}</span>`;
  }).join("");
}

const budgetChip = (label, have, need) =>
  `<span class="vtmwiz-chip ${have === need ? "ok" : have > need ? "over" : ""}">${esc(label)}: ${have} / ${need}</span>`;

export class CharacterWizard extends ApplicationV2 {
  static #instances = new Map();

  /** Open (or focus) the wizard for an actor. */
  static open(actor) {
    let app = CharacterWizard.#instances.get(actor.uuid);
    if (!app) {
      app = new CharacterWizard(actor);
      CharacterWizard.#instances.set(actor.uuid, app);
    }
    app.render({ force: true });
    return app;
  }

  static DEFAULT_OPTIONS = {
    classes: ["vtmwiz"],
    tag: "div",
    window: { icon: "fas fa-hat-wizard", resizable: true },
    position: { width: 860, height: 760 },
    actions: {
      next: CharacterWizard.#onNext,
      prev: CharacterWizard.#onPrev,
      goto: CharacterWizard.#onGoto,
      finish: CharacterWizard.#onFinish,
      skip: CharacterWizard.#onSkip,
      dot: CharacterWizard.#onDot,
      pickChip: CharacterWizard.#onPickChip,
      openPicker: CharacterWizard.#onOpenPicker,
      toggleThin: CharacterWizard.#onToggleThin,
      removeThin: CharacterWizard.#onRemoveThin,
      removePower: CharacterWizard.#onRemovePower,
      addAdvantage: CharacterWizard.#onAddAdvantage,
      removeAdvantage: CharacterWizard.#onRemoveAdvantage,
      addTouchstone: CharacterWizard.#onAddTouchstone,
      removeTouchstone: CharacterWizard.#onRemoveTouchstone
    }
  };

  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
    this.choices = {
      step: 0,
      maxStep: 0,
      name: actor.name ?? "",
      concept: "", ambition: "", desire: "", sire: "",
      clan: "", bane: "regular", age: "neonate", generation: "13",
      attributes: Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, 1])),
      skillSpread: "balanced",
      skills: Object.fromEntries(SKILL_KEYS.map((k) => [k, 0])),
      specFixed: {},                      // academics/craft/performance/science -> name
      specFree: { skill: "", name: "" },  // the one free specialty
      discDots: {},                       // free Discipline dots: { key: 2 | 1 }
      affinity: "",                       // thin-blood Discipline Affinity
      predator: "", predatorDisc: "", predatorSpec: 0, predatorSpecName: "",
      predatorCustom: { name: "", skill: "", humanity: 0, bloodPotency: 0, notes: "" },  // "Other" Predator Type
      powers: [],                         // { uuid, name, discipline, level } (rituals: discipline "rituals")
      advantages: [],                     // { name, type, dots, predator, uuid, img, variable, choices }
      thin: [],                           // thin-blood Merits / Flaws: { kind, name, uuid?, key?, ruleId?, img? }
      touchstones: [{ name: "", conviction: "" }],
      skipped: {}                         // stepId -> true when the player chose "Skip"
    };
  }

  get title() {
    return F("Title", { name: this.actor.name });
  }

  get isThin() {
    return this.choices.clan === "thinblood";
  }

  /** Steps for this character: thin-bloods get their own step and have no Predator Type. */
  get steps() {
    return ALL_STEPS.filter((s) => (s === "thinblood" ? this.isThin : s === "predator" ? !this.isThin : true));
  }

  get stepId() {
    return this.steps[this.choices.step];
  }

  get strict() {
    return game.settings.get(MODULE_ID, "strictValidation");
  }

  /** The shop's API when it can pick for the wizard, else null. */
  get shop() {
    const mod = game.modules.get(SHOP_MODULE);
    return mod?.active && typeof mod.api?.pick === "function" ? mod.api : null;
  }

  /** Age that counts for the rules: thin-bloods are always childer. */
  get age() {
    return this.isThin ? "childe" : this.choices.age;
  }

  get tier() {
    return AGE_TIERS[this.age];
  }

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  async _renderHTML(_context, _options) {
    await compendium.load();
    this.#prunePowers();
    const steps = this.steps;
    const s = this.choices;
    s.step = Math.min(s.step, steps.length - 1);
    const id = this.stepId;
    const errors = this.#validate(id);
    const body = this[`_step_${id}`]();
    const n = s.step;
    const last = n === steps.length - 1;

    const tabs = steps.map((st, i) => {
      const cls = i === n ? "active" : i <= s.maxStep ? "done" : "";
      const bad = i <= s.maxStep && i !== n && this.#validate(st).length ? "bad" : "";
      return `<a class="${cls} ${bad}" ${i <= s.maxStep ? `data-action="goto" data-index="${i}"` : ""} data-tooltip="${esc(L(`Step.${st}.Title`))}">
        <span class="n">${i + 1}</span><span class="t">${esc(L(`Step.${st}.Title`))}</span></a>`;
    }).join("");

    const r = this.#computeResult();
    const stats = s.clan ? `
      <span class="vtmwiz-stat"><small>${L("Field.clan")}</small><b>${esc(clanLabel(s.clan))}</b></span>
      <span class="vtmwiz-stat"><small>${L("UI.BloodPotency")}</small><b>${r.bloodPotency}</b></span>
      <span class="vtmwiz-stat"><small>${L("UI.Humanity")}</small><b>${r.humanity}</b></span>
      <span class="vtmwiz-stat"><small>${L("UI.XP")}</small><b>${r.xp}</b></span>` : "";

    const errorHtml = errors.length
      ? `<ul class="vtmwiz-errors">${errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>`
      : (id === "intro" || id === "summary" ? "" : `<p class="vtmwiz-ok"><i class="fas fa-check"></i> ${L("UI.StepOk")}</p>`);

    const skippable = SKIPPABLE.has(id);
    return `
      <header class="vtmwiz-top">
        <div class="vtmwiz-title"><i class="fas fa-hat-wizard"></i>
          <div><small>${F("UI.StepOf", { n: n + 1, total: steps.length })}</small><b>${esc(L(`Step.${id}.Title`))}</b></div></div>
        <div class="vtmwiz-stats">${stats}</div>
      </header>
      <nav class="vtmwiz-steps">${tabs}</nav>
      <section class="vtmwiz-body">
        <div class="vtmwiz-help">${this.#help(id)}</div>
        ${body}
      </section>
      <div class="vtmwiz-status">${errorHtml}</div>
      <footer class="vtmwiz-footer">
        <button type="button" data-action="prev" ${n === 0 ? "disabled" : ""}><i class="fas fa-arrow-left"></i> ${L("UI.Back")}</button>
        ${last
          ? `<button type="button" data-action="finish" class="vtmwiz-primary"><i class="fas fa-check"></i> ${L("UI.Finish")}</button>`
          : `<span class="vtmwiz-footer-right">
              ${skippable ? `<button type="button" data-action="skip" data-tooltip="${esc(L("UI.SkipHint"))}"><i class="fas fa-forward"></i> ${L("UI.Skip")}</button>` : ""}
              <button type="button" data-action="next" class="vtmwiz-primary">${L("UI.Next")} <i class="fas fa-arrow-right"></i></button>
            </span>`}
      </footer>`;
  }

  /** Step help; a few steps read differently for thin-bloods or with the shop. */
  #help(id) {
    if (id === "flaws") return F("Step.flaws.Help", { n: this.#flawBudget() });
    if (id === "advantages") return F("Step.advantages.Help", { n: this.#advBudget() }) + (this.isThin ? `<p>${L("UI.ThinBanned")}</p>` : "");
    if (id === "disciplines" && this.isThin) return L("Step.disciplines.HelpThin");
    return L(`Step.${id}.Help`);
  }

  _replaceHTML(result, content, _options) {
    const scroll = content.querySelector(".vtmwiz-body")?.scrollTop ?? 0;
    content.innerHTML = result;
    const body = content.querySelector(".vtmwiz-body");
    if (body) body.scrollTop = scroll;
  }

  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    this.element.addEventListener("change", (ev) => this.#onChange(ev));
  }

  _onClose(options) {
    super._onClose?.(options);
    CharacterWizard.#instances.delete(this.actor.uuid);
  }

  /* -------------------------------------------- */
  /*  Steps                                       */
  /* -------------------------------------------- */

  _step_intro() {
    const status = compendium.ready
      ? `<p class="vtmwiz-card vtmwiz-compendium"><i class="fas fa-book"></i> ${F("UI.CompendiumFound", { title: esc(compendium.title) })}</p>`
      : `<p class="vtmwiz-note"><i class="fas fa-book"></i> ${L("UI.CompendiumMissing")}</p>`;
    const shop = this.shop ? `<p class="vtmwiz-card vtmwiz-compendium"><i class="fas fa-store"></i> ${L("Shop.found")}</p>` : "";
    return `<div>${L("Step.intro.Body")}</div>${status}${shop}`;
  }

  _step_concept() {
    const s = this.choices;
    const field = (key) => `
      <div class="form-group">
        <label>${L(`Field.${key}`)}</label>
        <input type="text" name="${key}" value="${esc(s[key])}" placeholder="${esc(L(`Field.${key}Hint`))}">
      </div>`;
    return `<div class="vtmwiz-panel">${["name", "concept", "ambition", "desire", "sire"].map(field).join("")}</div>`;
  }

  _step_clan() {
    const s = this.choices;
    const clan = s.clan;
    const gens = this.isThin ? THINBLOOD_GENERATIONS : AGE_TIERS[s.age].generations;
    const discText = (k) => (CLANS[k] === null ? L("UI.AnyDiscipline") : k === "thinblood" ? L("UI.NoClanDisciplines") : CLANS[k].map(discLabel).join(", "));
    const tiles = Object.keys(CLANS).map((k) => {
      const e = compendium.clan(k);
      return `<li class="vtmwiz-tile ${clan === k ? "active" : ""}" data-action="pickChip" data-name="clan" data-value="${k}">
        <div class="pic">${e?.img ? `<img src="${esc(e.img)}" alt="">` : `<i class="fas fa-users"></i>`}</div>
        <div class="t-name">${esc(clanLabel(k))}</div>
        <div class="t-sub">${esc(discText(k))}</div></li>`;
    }).join("");
    return `
      <ul class="vtmwiz-tiles">${tiles}</ul>
      ${clan ? `
        <div class="vtmwiz-card">
          <p><strong>${L("UI.ClanDisciplines")}:</strong> ${esc(discText(clan))}</p>
          ${this.#baneHTML(clan)}
          <p><strong>${L("UI.Compulsion")}:</strong> ${L(`ClanCompulsion.${clan}`)}</p>
          ${this.#clanDescription(clan)}
        </div>` : ""}
      <div class="vtmwiz-panel">
        ${this.isThin ? `<p class="vtmwiz-note">${L("UI.ThinBloodAge")}</p>` : `
          <h3>${L("Field.age")}</h3>
          ${chips("age", Object.keys(AGE_TIERS), s.age, (k) => esc(L(`Age.${k}`)))}
          <p class="vtmwiz-note">${L(`AgeHelp.${s.age}`)}</p>`}
        <h3>${L("Field.generation")}</h3>
        ${chips("generation", gens, s.generation, (g) => esc(F("UI.GenerationN", { n: g })))}
      </div>`;
  }

  _step_attributes() {
    const s = this.choices;
    const counts = countDots(Object.values(s.attributes));
    const col = (group) => `
      <div class="vtmwiz-col">
        <h3>${L(`Group.${group}`)}</h3>
        ${ATTRIBUTES[group].map((k) => `
          <div class="vtmwiz-trait"><span class="label">${attrLabel(k)}</span>${dotsInput(`attributes.${k}`, s.attributes[k], { min: 1, limit: 4 })}</div>`).join("")}
      </div>`;
    return `
      <div class="vtmwiz-tracker">${spreadTracker(ATTRIBUTE_SPREAD, counts)}</div>
      <div class="vtmwiz-cols">${Object.keys(ATTRIBUTES).map(col).join("")}</div>
      <p class="vtmwiz-note">${F("UI.Derived", { health: s.attributes.stamina + 3, willpower: s.attributes.composure + s.attributes.resolve })}</p>`;
  }

  _step_skills() {
    const s = this.choices;
    const spread = SKILL_SPREADS[s.skillSpread];
    const max = Math.max(...Object.keys(spread).map(Number));
    const counts = countDots(Object.values(s.skills));
    const col = (group) => `
      <div class="vtmwiz-col">
        <h3>${L(`Group.${group}`)}</h3>
        ${SKILLS[group].map((k) => `
          <div class="vtmwiz-trait"><span class="label">${skillLabel(k)}</span>${dotsInput(`skills.${k}`, s.skills[k], { limit: max })}</div>`).join("")}
      </div>`;
    return `
      <div class="vtmwiz-panel">
        <h3>${L("Field.skillSpread")}</h3>
        ${chips("skillSpread", Object.keys(SKILL_SPREADS), s.skillSpread, (k) => esc(L(`Spread.${k}`)))}
        <p class="vtmwiz-note">${L(`SpreadHelp.${s.skillSpread}`)}</p>
      </div>
      <div class="vtmwiz-tracker">${spreadTracker(spread, counts)}</div>
      <div class="vtmwiz-cols">${Object.keys(SKILLS).map(col).join("")}</div>`;
  }

  _step_specialties() {
    const s = this.choices;
    const required = SPECIALTY_REQUIRED_SKILLS.filter((k) => s.skills[k] > 0);
    const withDots = SKILL_KEYS.filter((k) => s.skills[k] > 0);
    const fixedRows = required.map((k) => `
      <div class="form-group">
        <label>${skillLabel(k)} <span class="vtmwiz-tag">${L("UI.Required")}</span></label>
        <input type="text" name="specFixed.${k}" value="${esc(s.specFixed[k])}" placeholder="${esc(L(`SpecHint.${k}`))}">
      </div>`).join("");
    return `
      ${required.length ? `<div class="vtmwiz-panel"><h3>${L("UI.RequiredSpecialties")}</h3>${fixedRows}</div>` : ""}
      <div class="vtmwiz-panel">
        <h3>${L("UI.FreeSpecialty")}</h3>
        <div class="form-group">
          <label>${L("Field.skill")}</label>
          <select name="specFree.skill">${options(withDots, s.specFree.skill, { blank: true, label: skillLabel })}</select>
        </div>
        <div class="form-group">
          <label>${L("Field.specialty")}</label>
          <input type="text" name="specFree.name" value="${esc(s.specFree.name)}" placeholder="${esc(L("Field.specialtyHint"))}">
        </div>
      </div>`;
  }

  _step_predator() {
    const s = this.choices;
    const p = PREDATOR_TYPES[s.predator];
    const tiles = [...Object.keys(PREDATOR_TYPES), CUSTOM_PREDATOR].map((k) => {
      const e = k === CUSTOM_PREDATOR ? null : compendium.predator(k);
      return `<li class="vtmwiz-tile ${s.predator === k ? "active" : ""}" data-action="pickChip" data-name="predator" data-value="${k}">
        <div class="pic">${e?.img ? `<img src="${esc(e.img)}" alt="">` : `<i class="fas ${k === CUSTOM_PREDATOR ? "fa-pen" : "fa-paw"}"></i>`}</div>
        <div class="t-name">${esc(predLabel(k))}</div></li>`;
    }).join("");
    let details = "";
    if (p) {
      const discs = this.#predatorDisciplineOptions();
      const specs = p.specialties.map(([skill, spec], i) => `
        <label class="vtmwiz-radio">
          <input type="radio" name="predatorSpec" data-dtype="Number" value="${i}" ${s.predatorSpec === i ? "checked" : ""}>
          ${skillLabel(skill)} (${specLabel(spec)})
        </label>`).join("");
      details = `
        <div class="vtmwiz-card">
          <p>${L(`Predator.${s.predator}.Desc`)}</p>
          <p><strong>${L("UI.PredatorExtras")}:</strong> ${L(`Predator.${s.predator}.Notes`)}</p>
          ${p.humanity ? `<p><strong>${L("UI.Humanity")}:</strong> ${p.humanity > 0 ? "+" : ""}${p.humanity}</p>` : ""}
          ${p.bloodPotency ? `<p><strong>${L("UI.BloodPotency")}:</strong> +${p.bloodPotency}</p>` : ""}
          ${fullDescription(compendium.predator(s.predator))}
        </div>
        <div class="vtmwiz-panel">
          ${this.isThin ? "" : `<h3>${L("Field.predatorDisc")}</h3>${chips("predatorDisc", discs, s.predatorDisc, (d) => esc(discLabel(d)))}`}
          <h3>${L("Field.predatorSpec")}</h3>
          <div class="vtmwiz-stacked">${specs}</div>
          <div class="form-group">
            <label>${L("Field.specialty")}</label>
            <input type="text" name="predatorSpecName" value="${esc(s.predatorSpecName)}">
          </div>
        </div>`;
    } else if (s.predator === CUSTOM_PREDATOR) {
      details = this.#customPredatorForm();
    }
    return `<ul class="vtmwiz-tiles small">${tiles}</ul>${details}`;
  }

  /** "Other" Predator Type: from a newer book or the table's own. The player copies its rules in by hand. */
  #customPredatorForm() {
    const s = this.choices;
    const c = s.predatorCustom;
    const signed = (v) => (v > 0 ? `+${v}` : v === 0 ? "0" : `−${-v}`);
    const text = (key, value, hint) => `
      <div class="form-group">
        <label>${L(`Field.${key}`)}</label>
        <input type="text" name="predatorCustom.${key === "customPredatorName" ? "name" : "notes"}" value="${esc(value)}" placeholder="${esc(L(hint))}">
      </div>`;
    return `
      <div class="vtmwiz-card"><p>${L("Predator.custom.Desc")}</p></div>
      <div class="vtmwiz-panel">
        ${text("customPredatorName", c.name, "Field.customPredatorNameHint")}
        ${this.isThin ? "" : `<h3>${L("Field.predatorDisc")}</h3>${chips("predatorDisc", DISCIPLINE_KEYS, s.predatorDisc, (d) => esc(discLabel(d)))}`}
        <div class="form-group">
          <label>${L("Field.predatorSpec")}</label>
          <select name="predatorCustom.skill">${options(SKILL_KEYS, c.skill, { blank: true, label: skillLabel })}</select>
        </div>
        <div class="form-group">
          <label>${L("Field.specialty")}</label>
          <input type="text" name="predatorSpecName" value="${esc(s.predatorSpecName)}">
        </div>
        <h3>${L("UI.Humanity")}</h3>
        ${chips("predatorCustom.humanity", [-2, -1, 0, 1, 2], c.humanity, signed)}
        <h3>${L("UI.BloodPotency")}</h3>
        ${chips("predatorCustom.bloodPotency", [0, 1, 2], c.bloodPotency, signed)}
        ${text("customPredatorNotes", c.notes, "Field.customPredatorNotesHint")}
      </div>
      <p class="vtmwiz-note">${L("UI.CustomPredatorNote")}</p>`;
  }

  /** Display name of the chosen Predator Type (the player's own name for "Other"). */
  #predatorName() {
    const s = this.choices;
    if (s.predator === CUSTOM_PREDATOR) return s.predatorCustom.name.trim() || predLabel(CUSTOM_PREDATOR);
    return s.predator ? predLabel(s.predator) : "";
  }

  /** Rules of the chosen Predator Type in one shape for both book and custom types. */
  #predatorRules() {
    const s = this.choices;
    if (this.isThin) return null;
    if (s.predator === CUSTOM_PREDATOR) {
      const c = s.predatorCustom;
      return { humanity: c.humanity, bloodPotency: c.bloodPotency, specSkill: c.skill, notes: c.notes };
    }
    const p = PREDATOR_TYPES[s.predator];
    if (!p) return null;
    return { humanity: p.humanity, bloodPotency: p.bloodPotency, specSkill: p.specialties[s.predatorSpec]?.[0], notes: L(`Predator.${s.predator}.Notes`) };
  }

  /* ----- thin-blood Merits and Flaws ----- */

  _step_thinblood() {
    const s = this.choices;
    const m = s.thin.filter((t) => t.kind === "merit").length;
    const f = s.thin.filter((t) => t.kind === "flaw").length;
    const tracker = `<div class="vtmwiz-tracker">${budgetChip(L("UI.ThinMerits"), m, Math.max(1, Math.min(3, m)))}${budgetChip(L("UI.ThinFlaws"), f, Math.max(1, m))}</div>`;
    if (this.shop) {
      const list = s.thin.map((t, i) => this.#pickCard(t.name, t.img, L(`AdvType.${t.kind}`), "removeThin", i)).join("");
      return tracker + this.#shopPanel(list);
    }
    // Own form: the compendium's thin-blood entries, or the corebook list.
    const fromPack = compendium.ready ? compendium.thinBlood() : [];
    const opts = (kind) => fromPack.length
      ? fromPack.filter((e) => (kind === "flaw") === isFlawEntry(e))
        .map((e) => ({ id: e.uuid, uuid: e.uuid, name: e.name, img: e.img, ruleId: e.flags?.[BILINGUAL_MODULE]?.browser?.ruleId ?? null }))
      : (kind === "flaw" ? THINBLOOD_FLAWS : THINBLOOD_MERITS).map((k) => ({ id: k, key: k, name: L(`Thin.${k}.Name`), hint: L(`Thin.${k}.Hint`) }));
    const col = (kind) => `
      <div class="vtmwiz-col">
        <h3>${L(kind === "flaw" ? "UI.ThinFlaws" : "UI.ThinMerits")}</h3>
        <ul class="vtmwiz-toggles">${opts(kind).map((o) => {
          const on = s.thin.some((t) => (t.uuid ?? t.key) === o.id);
          return `<li class="${on ? "active" : ""}" data-action="toggleThin" data-kind="${kind}" data-id="${esc(o.id)}" ${o.hint ? `data-tooltip="${esc(o.hint)}"` : ""}>
            <i class="far ${on ? "fa-square-check" : "fa-square"}"></i> ${esc(o.name)}</li>`;
        }).join("")}</ul>
      </div>`;
    return `${tracker}<div class="vtmwiz-cols">${col("merit")}${col("flaw")}</div>`;
  }

  /* ----- Flaws and Advantages ----- */

  #flawBudget() {
    return FLAW_DOTS + (this.tier?.flaws ?? 0);
  }

  #advBudget() {
    return ADVANTAGE_DOTS + (this.tier?.advantages ?? 0);
  }

  _step_flaws() {
    return this.#advantageStep(true);
  }

  _step_advantages() {
    return this.#advantageStep(false);
  }

  /** Flaws (flaws = true) or Merits / Backgrounds: free dots from the shop or the wizard's rows, plus Predator Type extras. */
  #advantageStep(flaws) {
    const s = this.choices;
    const { adv, flaws: flawDots } = this.#advantageTotals();
    const mine = (a) => (a.type === "flaw") === flaws;
    const tracker = `<div class="vtmwiz-tracker">${flaws
      ? budgetChip(L("UI.FlawDots"), flawDots, this.#flawBudget())
      : budgetChip(L("UI.AdvantageDots"), adv, this.#advBudget())}</div>`;
    const notes = this.#predatorRules()?.notes?.trim();
    const predNotes = s.predator && notes
      ? `<p class="vtmwiz-note"><strong>${esc(this.#predatorName())}:</strong> ${s.predator === CUSTOM_PREDATOR ? esc(notes) : notes}</p>` : "";
    const types = flaws ? ["flaw"] : ["merit", "background"];

    let free;
    if (this.shop) {
      const cards = s.advantages.map((a, i) => (mine(a) && !a.predator
        ? this.#pickCard(a.name, a.img, L(`AdvType.${a.type}`), "removeAdvantage", i, a.dots) : "")).join("");
      free = this.#shopPanel(cards);
    } else {
      const rows = s.advantages.map((a, i) => (mine(a) && !a.predator ? this.#advRow(a, i, types) : "")).join("");
      free = `<div class="vtmwiz-panel">
        ${this.#advDatalist(flaws)}
        ${compendium.ready ? `<p class="vtmwiz-note"><i class="fas fa-book"></i> ${L("UI.AdvCompendiumHint")}</p>` : ""}
        ${rows}
        <button type="button" data-action="addAdvantage" data-type="${types[0]}"><i class="fas fa-plus"></i> ${L(flaws ? "UI.AddFlaw" : "UI.AddAdvantage")}</button>
      </div>`;
    }
    const predRows = s.advantages.map((a, i) => (mine(a) && a.predator ? this.#advRow(a, i, types) : "")).join("");
    const predator = s.predator ? `
      <div class="vtmwiz-panel">
        <h3>${L("UI.FromPredatorTitle")}</h3>
        ${predNotes}
        ${this.shop ? this.#advDatalist(flaws) : ""}
        ${predRows}
        <button type="button" data-action="addAdvantage" data-type="${types[0]}" data-predator="1"><i class="fas fa-plus"></i> ${L("UI.AddFromPredator")}</button>
      </div>` : "";
    return tracker + free + predator;
  }

  #advDatalist(flaws) {
    const features = compendium.ready ? compendium.features().filter((e) => isFlawEntry(e) === flaws) : [];
    if (!features.length) return "";
    return `<datalist id="vtmwiz-adv-${flaws ? "f" : "a"}-${this.id}">${features.map((e) => `<option value="${esc(e.name)}"></option>`).join("")}</datalist>`;
  }

  #advRow(a, i, types) {
    const listId = `vtmwiz-adv-${a.type === "flaw" ? "f" : "a"}-${this.id}`;
    const typeChips = types.length > 1 ? `<div class="vtmwiz-seg">${types.map((t) =>
      `<button type="button" data-action="pickChip" data-name="advantages.${i}.type" data-value="${t}" class="${a.type === t ? "active" : ""}">${esc(L(`AdvType.${t}`))}</button>`).join("")}</div>` : "";
    return `
      <div class="vtmwiz-row">
        <input type="text" name="advantages.${i}.name" value="${esc(a.name)}" placeholder="${esc(L(compendium.ready ? "Field.advNameCompendium" : "Field.advName"))}" list="${listId}">
        ${typeChips}
        ${dotsInput(`advantages.${i}.dots`, a.dots, { min: 1 })}
        <button type="button" class="vtmwiz-icon" data-action="removeAdvantage" data-index="${i}" data-tooltip="${esc(L("UI.Remove"))}"><i class="fas fa-trash"></i></button>
      </div>
      ${a.uuid ? fullDescription(compendium.byUuid(a.uuid)) : ""}`;
  }

  /* ----- Disciplines and powers ----- */

  _step_disciplines() {
    const s = this.choices;
    if (this.isThin) return this.#thinDisciplines();
    const pool = this.#clanDisciplinePool();
    const extra = s.predatorDisc ? { [s.predatorDisc]: 1 } : {};
    const tracker = `<div class="vtmwiz-tracker">${spreadTracker(DISCIPLINE_SPREAD, countDots(Object.values(s.discDots)))}</div>`;
    if (this.shop) {
      const r = this.#computeResult();
      const cards = Object.entries(r.disciplines).filter(([, v]) => v > 0)
        .map(([d, v]) => this.#pickCard(discLabel(d), null, extra[d] ? F("UI.WithPredator", { n: extra[d] }) : "", null, null, v, "fa-hand-sparkles")).join("");
      return tracker + this.#shopPanel(cards);
    }
    const rows = pool.map((d) => `
      <div class="vtmwiz-trait">
        <span class="label">${esc(discLabel(d))}${extra[d] ? ` <small class="vtmwiz-gold">${esc(F("UI.WithPredator", { n: extra[d] }))}</small>` : ""}</span>
        ${dotsInput(`discDots.${d}`, s.discDots[d] ?? 0, { locked: extra[d] ?? 0, limit: (extra[d] ?? 0) + 2 })}
      </div>`).join("");
    return `${tracker}<div class="vtmwiz-panel vtmwiz-disc-grid">${rows}</div>
      ${s.predatorDisc && !pool.includes(s.predatorDisc) ? `<p class="vtmwiz-note">${esc(F("UI.PredatorDiscOutside", { disc: discLabel(s.predatorDisc) }))}</p>` : ""}`;
  }

  /** Thin-bloods have no clan Disciplines: only what their Merits give (Alchemist, Discipline Affinity). */
  #thinDisciplines() {
    const s = this.choices;
    const roles = this.#thinRoles();
    let html = "";
    if (roles.has("alchemist")) html += `<div class="vtmwiz-card"><p><strong>${discLabel("alchemy")} ●</strong> — ${L("UI.FromAlchemist")}</p></div>`;
    if (roles.has("disciplineAffinity")) {
      html += `<div class="vtmwiz-panel"><h3>${L("UI.AffinityPick")}</h3>
        ${chips("affinity", DISCIPLINE_KEYS, s.affinity, (d) => esc(discLabel(d)))}
        <p class="vtmwiz-note">${L("UI.AffinityHint")}</p></div>`;
    }
    if (!html) html = `<div class="vtmwiz-card">${L("UI.ThinBloodDisciplines")}</div>`;
    return html;
  }

  _step_powers() {
    const s = this.choices;
    const r = this.#computeResult();
    const slots = Object.entries(r.disciplines).filter(([, v]) => v > 0);
    if (!slots.length) return `<p class="vtmwiz-note">${L("UI.PowersNoDisciplines")}</p>`;
    if (this.shop) {
      const cards = s.powers.map((p, i) => this.#pickCard(p.name, p.img, `${discLabel(p.discipline)} · ${F("UI.LevelN", { n: p.level })}`, "removePower", i)).join("");
      const need = slots.map(([d, v]) => {
        const have = s.powers.filter((p) => p.discipline === d).length;
        return budgetChip(discLabel(d), have, v);
      }).join("") + (r.disciplines.sorcery > 0 ? budgetChip(L("UI.Ritual"), s.powers.filter((p) => p.discipline === "rituals").length, 1) : "");
      return `<div class="vtmwiz-tracker">${need}</div>${this.#shopPanel(cards)}<p class="vtmwiz-note">${L("UI.AmalgamShop")}</p>`;
    }
    if (!compendium.ready) return `<div class="vtmwiz-card">${L("UI.PowersNoCompendium")}</div>`;
    const label = (list) => (uuid) => {
      const e = list.find((o) => o.uuid === uuid);
      return e ? `${dots(Number(e.system?.level) || 0)} ${e.name}` : uuid;
    };
    const groups = slots.map(([disc, n]) => {
      const list = compendium.powers(disc, n);
      const chosen = s.powers.filter((p) => p.discipline === disc);
      const head = `<h3>${esc(discLabel(disc))} ${dots(n)}</h3>`;
      if (!list.length) return `<div class="vtmwiz-panel">${head}<p class="vtmwiz-note">${F("UI.PowersNone", { disc: esc(discLabel(disc)) })}</p></div>`;
      const rows = Array.from({ length: n }, (_, i) => `
        <div class="form-group">
          <label>${F("UI.PowerSlot", { n: i + 1 })}</label>
          <select name="power.${disc}.${i}">${options(list.map((o) => o.uuid), chosen[i]?.uuid ?? "", { blank: true, label: label(list) })}</select>
        </div>
        ${fullDescription(compendium.byUuid(chosen[i]?.uuid))}`).join("");
      return `<div class="vtmwiz-panel">${head}${rows}</div>`;
    }).join("");
    const rituals = this.#ritualOptions();
    const ritual = s.powers.find((p) => p.discipline === "rituals");
    const ritualHtml = rituals.length ? `
      <div class="vtmwiz-panel">
        <h3>${L("UI.Ritual")}</h3>
        <div class="form-group">
          <label>${L("UI.RitualLabel")}</label>
          <select name="power.rituals.0">${options(rituals.map((o) => o.uuid), ritual?.uuid ?? "", { blank: true, label: label(rituals) })}</select>
        </div>
        ${fullDescription(compendium.byUuid(ritual?.uuid))}
      </div>` : "";
    return `${groups}${ritualHtml}<p class="vtmwiz-note">${L("UI.AmalgamNote")}</p>`;
  }

  _step_touchstones() {
    const s = this.choices;
    const rows = s.touchstones.map((t, i) => `
      <div class="vtmwiz-row">
        <input type="text" name="touchstones.${i}.conviction" value="${esc(t.conviction)}" placeholder="${esc(L("Field.conviction"))}">
        <input type="text" name="touchstones.${i}.name" value="${esc(t.name)}" placeholder="${esc(L("Field.touchstone"))}">
        <button type="button" class="vtmwiz-icon" data-action="removeTouchstone" data-index="${i}" data-tooltip="${esc(L("UI.Remove"))}" ${s.touchstones.length <= 1 ? "disabled" : ""}><i class="fas fa-trash"></i></button>
      </div>`).join("");
    return `<div class="vtmwiz-panel">${rows}
      ${s.touchstones.length < 3 ? `<button type="button" data-action="addTouchstone"><i class="fas fa-plus"></i> ${L("UI.AddTouchstone")}</button>` : ""}</div>`;
  }

  _step_summary() {
    const s = this.choices;
    const r = this.#computeResult();
    const allErrors = this.steps.flatMap((id) => this.#validate(id).map((e) => `${L(`Step.${id}.Title`)}: ${e}`));
    const list = (obj, label) => Object.entries(obj).filter(([, v]) => v > 0)
      .map(([k, v]) => `${esc(label(k))} ${dots(v)}`).join(", ");
    const specs = r.specialties.map((sp) => `${esc(skillLabel(sp.skill))} (${esc(sp.name)})`).join(", ");
    const later = `<em class="vtmwiz-later">${L("UI.Later")}</em>`;
    const txt = (v) => (v?.trim() ? esc(v) : later);
    const adv = (flaws) => r.advantages.filter((a) => (a.type === "flaw") === flaws)
      .map((a) => `${esc(a.name)} ${dots(a.dots)}${a.predator ? ` <small>(${esc(L("UI.FromPredator"))})</small>` : ""}`);
    const flaws = adv(true);
    const merits = adv(false);
    const thin = this.isThin ? s.thin.map((t) => `${esc(t.name)} <small>(${esc(L(`AdvType.${t.kind}`))})</small>`) : [];
    const touchstones = s.skipped.touchstones ? [] : s.touchstones.filter((t) => t.name.trim() || t.conviction.trim())
      .map((t) => `${esc(t.conviction)} — ${esc(t.name)}`);
    const powers = r.powers.map((p) => `${esc(p.name)} ${dots(p.level)}`);
    return `
      ${allErrors.length ? `<div class="vtmwiz-card vtmwiz-warn"><p>${L("UI.SummaryHasErrors")}</p><ul>${allErrors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul></div>` : ""}
      <table class="vtmwiz-summary">
        <tr><th>${L("Field.name")}</th><td>${txt(s.name)}</td></tr>
        <tr><th>${L("Field.concept")}</th><td>${txt(s.concept)}</td></tr>
        <tr><th>${L("Field.ambition")} / ${L("Field.desire")}</th><td>${txt(s.ambition)} / ${txt(s.desire)}</td></tr>
        <tr><th>${L("Field.clan")}</th><td>${s.clan ? esc(clanLabel(s.clan)) : "—"}</td></tr>
        ${this.baneVariant ? `<tr><th>${L("UI.Bane")}</th><td>${esc(baneVariantName(this.baneVariant))}</td></tr>` : ""}
        <tr><th>${L("Field.age")}</th><td>${esc(L(`Age.${this.age}`))}</td></tr>
        <tr><th>${L("Field.generation")}</th><td>${esc(s.generation)}</td></tr>
        <tr><th>${L("UI.BloodPotency")}</th><td>${r.bloodPotency}</td></tr>
        <tr><th>${L("UI.Humanity")}</th><td>${r.humanity}</td></tr>
        <tr><th>${L("UI.Health")} / ${L("UI.Willpower")}</th><td>${r.health} / ${r.willpower}</td></tr>
        <tr><th>${L("Step.attributes.Title")}</th><td>${list(s.attributes, attrLabel)}</td></tr>
        <tr><th>${L("Step.skills.Title")}</th><td>${list(s.skills, skillLabel)}</td></tr>
        <tr><th>${L("Step.specialties.Title")}</th><td>${specs}</td></tr>
        ${this.isThin ? "" : `<tr><th>${L("Field.predator")}</th><td>${s.predator ? esc(this.#predatorName()) : "—"}</td></tr>`}
        ${this.isThin ? `<tr><th>${L("Step.thinblood.Title")}</th><td>${thin.length ? thin.join(", ") : "—"}</td></tr>` : ""}
        <tr><th>${L("Step.flaws.Title")}</th><td>${flaws.length ? flaws.join(", ") : later}</td></tr>
        <tr><th>${L("Step.advantages.Title")}</th><td>${merits.length ? merits.join(", ") : later}</td></tr>
        <tr><th>${L("Step.disciplines.Title")}</th><td>${list(r.disciplines, discLabel) || "—"}</td></tr>
        <tr><th>${L("Step.powers.Title")}</th><td>${powers.length ? powers.join(", ") : later}</td></tr>
        <tr><th>${L("Step.touchstones.Title")}</th><td>${touchstones.length ? touchstones.join("<br>") : later}</td></tr>
        <tr><th>${L("UI.XP")}</th><td>${r.xp ? esc(F("UI.XPSummary", { xp: r.xp, age: L(`Age.${this.age}`) })) : "0"}</td></tr>
      </table>
      <p class="vtmwiz-note">${L("UI.FinishWarning")}</p>`;
  }

  /* -------------------------------------------- */
  /*  Shop                                        */
  /* -------------------------------------------- */

  /** Box with what was picked in the shop and the button that opens it. */
  #shopPanel(items) {
    return `<div class="vtmwiz-shop">
      <div class="vtmwiz-shop-head"><i class="fas fa-store"></i>
        <div><b>${L("Shop.title")}</b><small>${L(`Shop.hint.${this.stepId}`)}</small></div>
        <button type="button" class="vtmwiz-primary" data-action="openPicker"><i class="fas fa-cart-shopping"></i> ${L("Shop.open")}</button>
      </div>
      ${items ? `<ul class="vtmwiz-picks">${items}</ul>` : `<p class="vtmwiz-note vtmwiz-pad">${L("Shop.nothing")}</p>`}
    </div>`;
  }

  #pickCard(name, img, sub, removeAction, index, dotCount = 0, icon = "fa-box") {
    return `<li>
      <span class="thumb">${img ? `<img src="${esc(img)}" alt="">` : `<i class="fas ${icon}"></i>`}</span>
      <span class="name"><b>${esc(name)}</b><small>${esc(sub ?? "")}</small></span>
      ${dotCount ? `<span class="vtmwiz-dots-text">${dots(dotCount)}</span>` : ""}
      ${removeAction ? `<a data-action="${removeAction}" data-index="${index}" data-tooltip="${esc(L("UI.Remove"))}"><i class="fas fa-xmark"></i></a>` : ""}
    </li>`;
  }

  /** Has this step something picked already? (Then it is not opened by itself.) */
  #hasPicks(id) {
    const s = this.choices;
    switch (id) {
      case "thinblood": return s.thin.length > 0;
      case "flaws": return s.advantages.some((a) => a.type === "flaw" && !a.predator);
      case "advantages": return s.advantages.some((a) => a.type !== "flaw" && !a.predator);
      case "disciplines": return this.isThin || Object.values(s.discDots).some((v) => v > 0);
      case "powers": return s.powers.length > 0;
    }
    return true;
  }

  #pickerSpec(id) {
    const s = this.choices;
    const r = this.#computeResult();
    const base = { mode: id, actorName: s.name.trim() || this.actor.name, clan: s.clan, thinblood: this.isThin };
    const asPick = (a) => ({ uuid: a.uuid, name: a.name, dots: a.dots, kind: a.type, img: a.img, variable: a.variable, choices: a.choices, ruleId: a.ruleId });
    switch (id) {
      case "thinblood":
        return { ...base, picks: s.thin.filter((t) => t.uuid).map((t) => ({ uuid: t.uuid, name: t.name, kind: t.kind, img: t.img, ruleId: t.ruleId })) };
      case "flaws":
        return { ...base, budget: this.#flawBudget(), picks: s.advantages.filter((a) => a.type === "flaw" && !a.predator && a.uuid).map(asPick) };
      case "advantages":
        return { ...base, budget: this.#advBudget(), picks: s.advantages.filter((a) => a.type !== "flaw" && !a.predator && a.uuid).map(asPick) };
      case "disciplines":
        if (this.isThin) return null;
        return { ...base, disciplines: this.#clanDisciplinePool(), spread: DISCIPLINE_SPREAD,
          extra: s.predatorDisc ? { [s.predatorDisc]: 1 } : {}, picks: { ...s.discDots } };
      case "powers": {
        const slots = Object.fromEntries(Object.entries(r.disciplines).filter(([, v]) => v > 0));
        if (!Object.keys(slots).length) return null;
        return { ...base, slots, totals: r.disciplines, rituals: r.disciplines.sorcery > 0 ? 1 : 0, picks: s.powers };
      }
    }
    return null;
  }

  #applyPicks(id, result) {
    const s = this.choices;
    const asAdv = (type) => (p) => ({ name: p.name, type: type ?? (["merit", "background", "loresheet", "bloodline"].includes(p.kind) ? p.kind : "merit"),
      dots: Number(p.dots) || 1, predator: false, uuid: p.uuid, img: p.img, variable: !!p.variable, choices: p.choices ?? null, ruleId: p.ruleId ?? null });
    switch (id) {
      case "thinblood":
        s.thin = result.map((p) => ({ kind: p.kind === "flaw" ? "flaw" : "merit", name: p.name, uuid: p.uuid, img: p.img, ruleId: p.ruleId ?? null }));
        break;
      case "flaws":
        s.advantages = [...s.advantages.filter((a) => !(a.type === "flaw" && !a.predator)), ...result.map(asAdv("flaw"))];
        break;
      case "advantages":
        s.advantages = [...s.advantages.filter((a) => !(a.type !== "flaw" && !a.predator)), ...result.map(asAdv(null))];
        break;
      case "disciplines":
        s.discDots = Object.fromEntries(Object.entries(result).filter(([, v]) => v > 0));
        break;
      case "powers":
        s.powers = result.map((p) => ({ uuid: p.uuid, name: p.name, discipline: p.discipline, level: Number(p.level) || 1, img: p.img }));
        break;
    }
    delete s.skipped[id];
  }

  /**
   * Opens the shop for this step. When the player confirms a step that now follows the rules and the next step is
   * also picked in the shop, the wizard moves on; if that step is still empty its window opens right away
   * (Thin Blood -> Flaws -> Advantages -> Discipline dots -> powers).
   */
  async #openPicker() {
    const api = this.shop;
    const id = this.stepId;
    const spec = api && SHOP_STEPS.has(id) ? this.#pickerSpec(id) : null;
    if (!spec) return;
    let result;
    try {
      result = await api.pick(spec);
    } catch (err) {
      console.error(`${MODULE_ID} |`, err);
      return ui.notifications.error(F("UI.ShopFailed", { error: err.message }));
    }
    if (result == null || !this.rendered) return;
    this.#applyPicks(id, result);
    if (this.stepId === id && !this.#validate(id).length) {
      const next = this.steps[this.choices.step + 1];
      if (next && SHOP_STEPS.has(next)) {
        this.#goTo(this.choices.step + 1);
        return;
      }
    }
    this.render();
  }

  /** Move to a step and, when the shop picks it and nothing is picked yet, open the shop. */
  #goTo(index) {
    const s = this.choices;
    s.step = Math.clamp(index, 0, this.steps.length - 1);
    s.maxStep = Math.max(s.maxStep, s.step);
    this.render();
    const id = this.stepId;
    if (this.shop && SHOP_STEPS.has(id) && !s.skipped[id] && !this.#hasPicks(id) && this.#pickerSpec(id)) this.#openPicker();
  }

  /* -------------------------------------------- */
  /*  Helpers                                     */
  /* -------------------------------------------- */

  #clanDisciplinePool() {
    const list = CLANS[this.choices.clan];
    return list === null ? DISCIPLINE_KEYS : this.isThin ? [] : (list ?? []);
  }

  #predatorDisciplineOptions() {
    if (this.choices.predator === CUSTOM_PREDATOR) return DISCIPLINE_KEYS;
    const p = PREDATOR_TYPES[this.choices.predator];
    if (!p) return [];
    return p.disciplines.filter((d) => !p.restrict?.[d] || p.restrict[d].includes(this.choices.clan));
  }

  /** The chosen alternative Bane's compendium entry, or null (regular Bane, or none for this clan). */
  get baneVariant() {
    return this.choices.bane === "variant" ? compendium.baneVariant(this.choices.clan) : null;
  }

  /** Clan Bane line; with a variant in the compendium, a regular / alternative switch and the chosen text. */
  #baneHTML(clan) {
    const variant = compendium.ready ? compendium.baneVariant(clan) : null;
    const regular = `<p><strong>${L("UI.Bane")}:</strong> ${L(`ClanBane.${clan}`)}</p>`;
    if (!variant) return regular;
    const useVariant = this.choices.bane === "variant";
    return `<h4>${L("UI.BaneChoice")}</h4>
      ${chips("bane", ["regular", "variant"], useVariant ? "variant" : "regular",
        (k) => esc(k === "variant" ? F("UI.BaneVariant", { name: baneVariantName(variant) }) : L("UI.BaneRegular")))}
      ${useVariant
        ? `<p><strong>${L("UI.Bane")}: ${esc(baneVariantName(variant))}</strong></p><div class="vtmwiz-desc-text">${baneVariantText(variant)}</div>`
        : regular}
      <p class="vtmwiz-note">${L("UI.BaneVariantHint")}</p>`;
  }

  #clanDescription(clan) {
    const entry = compendium.clan(clan);
    if (!entry) return "";
    const bane = entry.system?.bane ? `<h4>${L("UI.Bane")}</h4>${entry.system.bane}` : "";
    return fullDescription(entry, bane);
  }

  /** Thin-blood Merits that matter for the rules: "alchemist", "disciplineAffinity". */
  #thinRoles() {
    return new Set(this.isThin ? this.choices.thin.filter((t) => t.kind === "merit").map((t) => thinBloodRole(t)).filter(Boolean) : []);
  }

  /** Blood Sorcery starts with one level-1 ritual. */
  #ritualOptions() {
    if (!compendium.ready || !(this.#computeResult().disciplines.sorcery > 0)) return [];
    return compendium.powers("rituals", 1);
  }

  /** Drop picked powers that no longer fit (a Discipline lost dots, or the clan changed). */
  #prunePowers() {
    const d = this.#computeResult().disciplines;
    this.choices.powers = this.choices.powers.filter((p) => (p.discipline === "rituals" ? d.sorcery > 0 && p.level === 1 : (d[p.discipline] ?? 0) >= p.level));
  }

  #advantageTotals() {
    let adv = 0, flaws = 0;
    for (const a of this.choices.advantages) {
      if (a.predator) continue;
      if (a.type === "flaw") flaws += a.dots; else adv += a.dots;
    }
    return { adv, flaws };
  }

  #validate(id) {
    const s = this.choices;
    const e = [];
    if (s.skipped[id]) return e;
    switch (id) {
      // "concept" and "touchstones" are story details: always optional.
      case "clan":
        if (!s.clan) e.push(L("Err.clan"));
        break;
      case "attributes":
        if (!spreadOk(ATTRIBUTE_SPREAD, Object.values(s.attributes))) e.push(L("Err.attributes"));
        break;
      case "skills":
        if (!spreadOk(SKILL_SPREADS[s.skillSpread], Object.values(s.skills))) e.push(L("Err.skills"));
        break;
      case "specialties":
        for (const k of SPECIALTY_REQUIRED_SKILLS) {
          if (s.skills[k] > 0 && !s.specFixed[k]?.trim()) e.push(F("Err.specRequired", { skill: skillLabel(k) }));
        }
        if (!s.specFree.skill || !s.specFree.name.trim()) e.push(L("Err.specFree"));
        else if (!(s.skills[s.specFree.skill] > 0)) e.push(L("Err.specNoDots"));
        break;
      case "predator":
        // Thin-bloods don't pick a Predator Type (corebook p. 149); one the Storyteller allows is checked the same way.
        if (!s.predator) { e.push(L("Err.predator")); break; }
        if (s.predator === CUSTOM_PREDATOR && !s.predatorCustom.name.trim()) e.push(L("Err.customPredatorName"));
        if (!this.isThin && !s.predatorDisc) e.push(L("Err.predatorDisc"));
        if (s.predator === CUSTOM_PREDATOR && !s.predatorCustom.skill) e.push(L("Err.customPredatorSkill"));
        if (!s.predatorSpecName.trim()) e.push(L("Err.predatorSpec"));
        break;
      case "thinblood": {
        if (!this.isThin) break;
        const m = s.thin.filter((t) => t.kind === "merit").length;
        const f = s.thin.filter((t) => t.kind === "flaw").length;
        if (m < 1 || m > 3 || m !== f) e.push(F("Err.thinCount", { m, f }));
        break;
      }
      case "flaws": {
        const { flaws } = this.#advantageTotals();
        if (s.advantages.some((a) => a.type === "flaw" && !a.name.trim())) e.push(L("Err.advName"));
        if (flaws !== this.#flawBudget()) e.push(F("Err.flawDots", { n: this.#flawBudget(), have: flaws }));
        break;
      }
      case "advantages": {
        const { adv } = this.#advantageTotals();
        if (s.advantages.some((a) => a.type !== "flaw" && !a.name.trim())) e.push(L("Err.advName"));
        if (adv !== this.#advBudget()) e.push(F("Err.advDots", { n: this.#advBudget(), have: adv }));
        break;
      }
      case "disciplines":
        if (this.isThin) {
          if (this.#thinRoles().has("disciplineAffinity") && !s.affinity) e.push(L("Err.affinity"));
          break;
        }
        if (!spreadOk(DISCIPLINE_SPREAD, Object.values(s.discDots))) e.push(L("Err.disciplines"));
        else if (Object.keys(s.discDots).some((d) => s.discDots[d] > 0 && !this.#clanDisciplinePool().includes(d))) e.push(L("Err.disciplinesClan"));
        break;
      case "powers": {
        const canPick = !!this.shop || compendium.ready;
        if (!canPick) break;
        const d = this.#computeResult().disciplines;
        for (const [disc, n] of Object.entries(d)) {
          if (!(n > 0)) continue;
          if (!this.shop && !compendium.powers(disc, n).length) continue;
          const name = discLabel(disc);
          const mine = s.powers.filter((p) => p.discipline === disc);
          if (mine.length !== n) { e.push(F("Err.powers", { disc: name })); continue; }
          if (new Set(mine.map((p) => p.uuid)).size !== mine.length) e.push(F("Err.powerDup", { disc: name }));
          const levels = mine.map((p) => p.level).sort((a, b) => a - b);
          if (levels.some((lvl, i) => lvl > i + 1)) e.push(F("Err.powerLevel", { disc: name }));
        }
        const needRitual = d.sorcery > 0 && (this.shop || this.#ritualOptions().length);
        if (needRitual && s.powers.filter((p) => p.discipline === "rituals").length !== 1) e.push(L("Err.ritual"));
        break;
      }
    }
    return e;
  }

  /** Final numbers derived from the choices. */
  #computeResult() {
    const s = this.choices;
    const p = this.#predatorRules();
    const isThin = this.isThin;
    const tier = this.tier;

    const disciplines = {};
    const add = (k, n) => { if (k) disciplines[k] = (disciplines[k] ?? 0) + n; };
    if (isThin) {
      // No intrinsic Disciplines (corebook p. 136): only from the Alchemist and Discipline Affinity Merits.
      const roles = this.#thinRoles();
      if (roles.has("alchemist")) add("alchemy", 1);
      if (roles.has("disciplineAffinity")) add(s.affinity, 1);
    } else {
      for (const [k, v] of Object.entries(s.discDots)) if (v > 0) add(k, v);
      add(s.predatorDisc, 1);
    }

    const specialties = [];
    for (const k of SPECIALTY_REQUIRED_SKILLS) {
      if (s.skills[k] > 0 && s.specFixed[k]?.trim()) specialties.push({ skill: k, name: s.specFixed[k].trim() });
    }
    if (s.specFree.skill && s.specFree.name.trim()) specialties.push({ skill: s.specFree.skill, name: s.specFree.name.trim() });
    if (p?.specSkill && s.predatorSpecName.trim()) specialties.push({ skill: p.specSkill, name: s.predatorSpecName.trim() });

    const advantages = [
      ...(s.skipped.flaws ? [] : s.advantages.filter((a) => a.type === "flaw" && a.name.trim())),
      ...(s.skipped.advantages ? [] : s.advantages.filter((a) => a.type !== "flaw" && a.name.trim()))
    ];
    return {
      disciplines,
      specialties,
      advantages,
      powers: s.skipped.powers ? [] : s.powers,
      humanity: Math.clamp(BASE_HUMANITY + (p?.humanity ?? 0) + (tier?.humanity ?? 0), 0, 10),
      bloodPotency: isThin ? 0 : Math.min((tier?.bloodPotency ?? 1) + (p?.bloodPotency ?? 0), 10),
      health: s.attributes.stamina + 3,
      willpower: s.attributes.composure + s.attributes.resolve,
      xp: isThin ? 0 : (tier?.xp ?? 0)
    };
  }

  /* -------------------------------------------- */
  /*  Events                                      */
  /* -------------------------------------------- */

  #onChange(event) {
    const el = event.target;
    const name = el.name;
    if (!name) return;
    if (el.type === "radio" && !el.checked) return;
    let value = el.type === "checkbox" ? el.checked : el.value;
    if (el.dataset.dtype === "Number") value = Number(value);

    // Power picked from the wizard's own lists: power.<discipline>.<slot>
    const power = name.match(/^power\.([^.]+)\.(\d+)$/);
    if (power) {
      const [, disc, slot] = power;
      const mine = this.choices.powers.filter((p) => p.discipline === disc);
      const entry = value ? compendium.byUuid(value) : null;
      mine[Number(slot)] = entry ? { uuid: entry.uuid, name: entry.name, discipline: disc, level: Number(entry.system?.level) || 1, img: entry.img } : null;
      this.choices.powers = [...this.choices.powers.filter((p) => p.discipline !== disc), ...mine.filter(Boolean)];
      return this.render();
    }

    this.#apply(name, value);
    // Text fields: no re-render (keeps focus); just refresh the validation line on the next render.
    if (el.tagName === "SELECT" || el.type === "radio" || el.type === "checkbox" || /^advantages\.\d+\.name$/.test(name)) this.render();
  }

  /** Set one choice and reset what depends on it. */
  #apply(name, value) {
    const s = this.choices;
    const before = foundry.utils.getProperty(s, name);
    foundry.utils.setProperty(s, name, value);
    if (name === "clan" && before !== value) {
      s.discDots = {}; s.predatorDisc = ""; s.powers = []; s.affinity = ""; s.bane = "regular";
      if (value === "thinblood") {
        s.age = "childe"; s.generation = THINBLOOD_GENERATIONS[0];
        // Thin-bloods have no Predator Type: drop it and the extras it brought.
        s.predator = ""; s.predatorSpec = 0; s.predatorSpecName = "";
        s.advantages = s.advantages.filter((a) => !a.predator);
      }
      else {
        if (before === "thinblood") s.age = "neonate";
        s.generation = AGE_TIERS[s.age].generations[0];
        s.thin = [];
      }
    }
    if (name === "age") s.generation = AGE_TIERS[value].generations[0];
    if (name === "predator") {
      s.predatorDisc = ""; s.predatorSpec = 0;
      const book = PREDATOR_TYPES[value];
      s.predatorSpecName = book ? specLabel(book.specialties[0][1]) : "";
    }
    if (name === "predatorSpec") s.predatorSpecName = specLabel(PREDATOR_TYPES[s.predator].specialties[value][1]);
    // An advantage typed (or picked from the list) that exists in the compendium: link it and take its type and dots.
    const advName = name.match(/^advantages\.(\d+)\.name$/);
    if (advName) {
      const a = s.advantages[Number(advName[1])];
      const entry = compendium.ready ? compendium.featureByName(value) : null;
      a.uuid = entry?.uuid ?? "";
      a.img = entry?.img ?? null;
      if (entry) {
        a.name = entry.name;
        a.type = isFlawEntry(entry) ? "flaw" : entry.system.featuretype;
        const points = Number(entry.system.points) || 0;
        if (points > 0) a.dots = Math.min(points, 5);
      }
    }
  }

  static #onDot(event, target) {
    const { name } = target.dataset;
    const n = Number(target.dataset.n);
    const min = Number(target.dataset.min) || 0;
    const limit = Number(target.dataset.limit) || 5;
    if (n < 1 || n > limit) return;
    const cur = Number(foundry.utils.getProperty(this.choices, name)) || 0;
    const next = Math.max(n === cur ? n - 1 : n, min);
    if (name.startsWith("discDots.") && next === 0) delete this.choices.discDots[name.slice(9)];
    else this.#apply(name, next);
    this.render();
  }

  static #onPickChip(event, target) {
    const { name, value } = target.dataset;
    const cur = foundry.utils.getProperty(this.choices, name);
    const v = typeof cur === "number" ? Number(value) : value;
    this.#apply(name, v);
    this.render();
  }

  static #onOpenPicker() {
    this.#openPicker();
  }

  static #onToggleThin(event, target) {
    const { kind, id } = target.dataset;
    const s = this.choices;
    const i = s.thin.findIndex((t) => (t.uuid ?? t.key) === id);
    if (i >= 0) s.thin.splice(i, 1);
    else if (id.startsWith("Compendium.")) {
      const e = compendium.byUuid(id);
      if (e) s.thin.push({ kind, name: e.name, uuid: e.uuid, img: e.img, ruleId: e.flags?.[BILINGUAL_MODULE]?.browser?.ruleId ?? null });
    } else s.thin.push({ kind, key: id, name: L(`Thin.${id}.Name`) });
    if (!this.#thinRoles().has("disciplineAffinity")) s.affinity = "";
    this.render();
  }

  static #onRemoveThin(event, target) {
    this.choices.thin.splice(Number(target.dataset.index), 1);
    if (!this.#thinRoles().has("disciplineAffinity")) this.choices.affinity = "";
    this.render();
  }

  static #onRemovePower(event, target) {
    this.choices.powers.splice(Number(target.dataset.index), 1);
    this.render();
  }

  static #onNext() {
    const errors = this.#validate(this.stepId);
    if (errors.length) {
      if (this.strict) return ui.notifications.warn(errors[0]);
      ui.notifications.info(L("UI.ContinuingWithErrors"));
    }
    delete this.choices.skipped[this.stepId];   // finished it properly after all
    this.#goTo(this.choices.step + 1);
  }

  /** Leave this step for later; it won't be checked or written to the sheet. */
  static #onSkip() {
    this.choices.skipped[this.stepId] = true;
    this.#goTo(this.choices.step + 1);
  }

  static #onPrev() {
    this.choices.step = Math.max(this.choices.step - 1, 0);
    this.render();
  }

  static #onGoto(event, target) {
    const i = Number(target.dataset.index);
    if (i > this.choices.maxStep) return;
    this.choices.step = i;
    this.render();
  }

  static #onAddAdvantage(event, target) {
    const type = target.dataset.type || "merit";
    this.choices.advantages.push({ name: "", type, dots: 1, predator: !!target.dataset.predator, uuid: "" });
    this.render();
  }

  static #onRemoveAdvantage(_event, target) {
    this.choices.advantages.splice(Number(target.dataset.index), 1);
    this.render();
  }

  static #onAddTouchstone() {
    if (this.choices.touchstones.length < 3) this.choices.touchstones.push({ name: "", conviction: "" });
    this.render();
  }

  static #onRemoveTouchstone(_event, target) {
    if (this.choices.touchstones.length > 1) this.choices.touchstones.splice(Number(target.dataset.index), 1);
    this.render();
  }

  static async #onFinish() {
    const s = this.choices;
    if (this.strict) {
      const bad = this.steps.find((id) => this.#validate(id).length);
      if (bad) {
        ui.notifications.warn(L("UI.SummaryHasErrors"));
        this.choices.step = this.steps.indexOf(bad);
        return this.render();
      }
    }

    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: L("UI.Finish") },
      content: `<p>${F("UI.ConfirmApply", { name: esc(this.actor.name) })}</p>`
    });
    if (!ok) return;

    const r = this.#computeResult();
    const actor = this.actor;
    const update = {
      "system.headers.generation": s.generation,
      "system.blood.generation": s.generation,
      "system.blood.potency": r.bloodPotency,
      "system.humanity.value": r.humanity,
      "system.humanity.stains": 0,
      "system.hunger.value": 1,
      "system.health.max": r.health,
      "system.health.value": r.health,
      "system.health.superficial": 0,
      "system.health.aggravated": 0,
      "system.willpower.max": r.willpower,
      "system.willpower.value": r.willpower,
      "system.willpower.superficial": 0,
      "system.willpower.aggravated": 0
    };
    // Story details: only written when filled in, so skipping never wipes what's on the sheet.
    if (!s.skipped.concept) {
      if (s.name.trim()) update.name = s.name.trim();
      for (const key of ["concept", "ambition", "desire", "sire"]) {
        if (s[key].trim()) update[`system.headers.${key}`] = s[key].trim();
      }
    }
    const touchstones = s.touchstones.filter((t) => t.name.trim() || t.conviction.trim());
    if (!s.skipped.touchstones && touchstones.length) {
      update["system.headers.touchstones"] = touchstones
        .map((t) => `<p><strong>${esc(t.conviction)}</strong> — ${esc(t.name)}</p>`).join("");
    }
    for (const k of ATTRIBUTE_KEYS) update[`system.attributes.${k}.value`] = s.attributes[k];
    for (const k of SKILL_KEYS) {
      update[`system.skills.${k}.value`] = s.skills[k];
      update[`system.skills.${k}.bonuses`] = r.specialties
        .filter((sp) => sp.skill === k)
        .map((sp) => ({ source: sp.name, value: 1, paths: [`skills.${k}`], displayWhenInactive: true }));
    }
    for (const [k, v] of Object.entries(r.disciplines)) {
      update[`system.disciplines.${k}.value`] = v;
      update[`system.disciplines.${k}.visible`] = true;
    }

    try {
      await actor.update(update);

      // Replace previous clan / predator items, then add new ones.
      const stale = actor.items.filter((i) => ["clan", "predatorType"].includes(i.type)).map((i) => i.id);
      if (stale.length) await actor.deleteEmbeddedDocuments("Item", stale);

      // Items come from the compendium when it is active (full descriptions), otherwise short placeholders.
      const fromPack = (uuid, changes) => (uuid ? compendium.itemData(uuid, changes) : null);
      const items = [];
      if (s.clan) {
        const clanItem = await fromPack(compendium.clan(s.clan)?.uuid)
          ?? { name: clanLabel(s.clan), type: "clan", system: { bane: `<p>${L(`ClanBane.${s.clan}`)}</p>` } };
        // Alternative Bane: it replaces the clan's Bane text, where the wod5e sheet shows the Bane.
        const variant = this.baneVariant;
        if (variant) {
          foundry.utils.setProperty(clanItem, "system.bane", `<h3>${esc(variant.name)}</h3>${baneVariantText(variant)}`);
          foundry.utils.setProperty(clanItem, `flags.${MODULE_ID}.baneVariant`, variant.uuid);
        }
        items.push(clanItem);
      }
      if (s.predator && !this.isThin) {
        if (s.predator === CUSTOM_PREDATOR) {
          const notes = s.predatorCustom.notes.trim();
          items.push({ name: this.#predatorName(), type: "predatorType", system: { description: notes ? `<p>${esc(notes)}</p>` : "" } });
        } else {
          items.push(await fromPack(compendium.predator(s.predator)?.uuid) ?? { name: predLabel(s.predator), type: "predatorType" });
        }
      }
      for (const a of r.advantages) {
        const featuretype = a.type === "flaw" ? "flaw" : a.type === "merit" ? "merit" : "background";
        const fallback = { name: a.name.trim(), type: "feature", system: { featuretype, points: a.dots } };
        items.push(await fromPack(a.uuid, { system: { points: a.dots } }) ?? fallback);
      }
      if (this.isThin) {
        for (const t of s.thin) {
          const fallback = { name: t.name, type: "feature", system: { featuretype: t.kind === "flaw" ? "flaw" : "merit", points: 0 } };
          items.push(await fromPack(t.uuid) ?? fallback);
        }
      }
      // Discipline powers, rituals and formulas; skip any the sheet already has.
      const owned = new Set(actor.items.filter((i) => i.type === "power").map((i) => i.name));
      for (const p of r.powers) {
        const data = await compendium.itemData(p.uuid);
        if (data && !owned.has(data.name)) items.push(data);
      }
      const valid = items.filter(Boolean);
      if (valid.length) await actor.createEmbeddedDocuments("Item", valid);

      await this.#startingXP(actor, r.xp);
      ui.notifications.info(F("UI.Done", { name: actor.name }));
      this.close();
      // With the shop active: spend the starting XP there.
      if (r.xp > 0) game.modules.get(SHOP_MODULE)?.api?.shop?.(actor);
    } catch (err) {
      console.error(`${MODULE_ID} |`, err);
      ui.notifications.error(F("UI.ApplyFailed", { error: err.message }));
    }
  }

  /**
   * Starting XP from the corebook (neonate 15, ancilla 35; childer and thin-bloods none), written once
   * to the system's Experience history, where the sheet's "Spend Experience" and the shop take it from.
   */
  async #startingXP(actor, xp) {
    if (!(xp > 0) || actor.getFlag(MODULE_ID, "startingXP")) return;
    const history = foundry.utils.deepClone(actor.system.experiences ?? []);
    history.push({ id: foundry.utils.randomID(8), name: F("UI.StartingXP", { age: L(`Age.${this.age}`) }), value: xp, timestamp: Date.now() });
    await actor.update({ "system.experiences": history, [`flags.${MODULE_ID}.startingXP`]: xp });
  }
}
