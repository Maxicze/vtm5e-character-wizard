import {
  MODULE_ID, ATTRIBUTES, ATTRIBUTE_KEYS, ATTRIBUTE_SPREAD, SKILLS, SKILL_KEYS, SKILL_SPREADS,
  SPECIALTY_REQUIRED_SKILLS, DISCIPLINE_KEYS, CLANS, AGE_TIERS, THINBLOOD_GENERATIONS,
  PREDATOR_TYPES, BASE_HUMANITY, ADVANTAGE_DOTS, FLAW_DOTS
} from "./data.js";
import { compendium, isFlawEntry } from "./compendium.js";

const { ApplicationV2 } = foundry.applications.api;

const STEPS = [
  "intro", "concept", "clan", "attributes", "skills", "specialties",
  "disciplines", "predator", "powers", "advantages", "touchstones", "summary"
];

/** Non-mechanical (or fill-in-later) steps that get a "Skip" button. */
const SKIPPABLE = new Set(["concept", "powers", "advantages", "touchstones"]);

/** Predator Type key for "Other": a type from another book or the table's own. */
const CUSTOM_PREDATOR = "custom";

const L = (key) => game.i18n.localize(`VTMWIZ.${key}`);
const F = (key, data) => game.i18n.format(`VTMWIZ.${key}`, data);
const esc = (s) => Handlebars.escapeExpression(s ?? "");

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

/** Collapsible block with the full text of a compendium item. Compendium HTML is trusted module content. */
function fullDescription(entry, extra = "") {
  const text = entry?.system?.description ?? "";
  if (!text && !extra) return "";
  return `<details class="vtmwiz-desc"><summary><i class="fas fa-book-open"></i> ${L("UI.FullDescription")}</summary>
    <div class="vtmwiz-desc-text">${text}${extra}</div></details>`;
}

const levelDots = (entry) => "●".repeat(Number(entry?.system?.level) || 0);

/** Count how many entries have each dot value: {3: 2, 2: 5, ...} */
function countDots(values) {
  const counts = {};
  for (const v of values) if (v > 0) counts[v] = (counts[v] ?? 0) + 1;
  return counts;
}

/** Renders "needed vs. have" chips for a dot spread. */
function spreadTracker(spread, counts) {
  return Object.keys(spread).sort((a, b) => b - a).map((dots) => {
    const need = spread[dots];
    const have = counts[dots] ?? 0;
    const cls = have === need ? "ok" : have > need ? "over" : "";
    return `<span class="vtmwiz-chip ${cls}">${"●".repeat(dots)} : ${have} / ${need}</span>`;
  }).join("");
}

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
    position: { width: 760, height: 700 },
    actions: {
      next: CharacterWizard.#onNext,
      prev: CharacterWizard.#onPrev,
      finish: CharacterWizard.#onFinish,
      skip: CharacterWizard.#onSkip,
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
      name: actor.name ?? "",
      concept: "", ambition: "", desire: "", sire: "",
      clan: "", age: "neonate", generation: "13",
      attributes: Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, 1])),
      skillSpread: "balanced",
      skills: Object.fromEntries(SKILL_KEYS.map((k) => [k, 0])),
      specFixed: {},                      // academics/craft/performance/science -> name
      specFree: { skill: "", name: "" },  // the one free specialty
      discPrimary: "", discSecondary: "",
      predator: "", predatorDisc: "", predatorSpec: 0, predatorSpecName: "",
      predatorCustom: { name: "", skill: "", humanity: 0, bloodPotency: 0, notes: "" },  // "Other" Predator Type
      powers: {},                         // discipline -> { slotIndex: compendium uuid }
      ritual: "",                         // free level-1 ritual for Blood Sorcery (compendium uuid)
      advantages: [],                     // { name, type, dots, predator, uuid }
      touchstones: [{ name: "", conviction: "" }],
      skipped: {}                         // stepId -> true when the player chose "Skip"
    };
  }

  get title() {
    return F("Title", { name: this.actor.name });
  }

  get stepId() {
    return STEPS[this.choices.step];
  }

  get strict() {
    return game.settings.get(MODULE_ID, "strictValidation");
  }

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  async _renderHTML(_context, _options) {
    await compendium.load();
    const id = this.stepId;
    const errors = this.#validate(id);
    const body = this[`_step_${id}`]();
    const n = this.choices.step;
    const last = n === STEPS.length - 1;

    const progress = STEPS.map((s, i) =>
      `<li class="${i === n ? "active" : i < n ? "done" : ""}" title="${esc(L(`Step.${s}.Title`))}">${i + 1}</li>`
    ).join("");

    const errorHtml = errors.length
      ? `<ul class="vtmwiz-errors">${errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>`
      : (id === "intro" || id === "summary" ? "" : `<p class="vtmwiz-ok"><i class="fas fa-check"></i> ${L("UI.StepOk")}</p>`);

    return `
      <ol class="vtmwiz-progress">${progress}</ol>
      <h2>${F("UI.StepOf", { n: n + 1, total: STEPS.length })}: ${esc(L(`Step.${id}.Title`))}</h2>
      <section class="vtmwiz-body">
        <div class="vtmwiz-help">${L(`Step.${id}.Help`)}</div>
        ${body}
      </section>
      ${errorHtml}
      <footer class="vtmwiz-footer">
        <button type="button" data-action="prev" ${n === 0 ? "disabled" : ""}><i class="fas fa-arrow-left"></i> ${L("UI.Back")}</button>
        ${last
          ? `<button type="button" data-action="finish" class="vtmwiz-primary"><i class="fas fa-check"></i> ${L("UI.Finish")}</button>`
          : `<span class="vtmwiz-footer-right">
              ${SKIPPABLE.has(id) ? `<button type="button" data-action="skip" title="${esc(L("UI.SkipHint"))}"><i class="fas fa-forward"></i> ${L("UI.Skip")}</button>` : ""}
              <button type="button" data-action="next" class="vtmwiz-primary">${L("UI.Next")} <i class="fas fa-arrow-right"></i></button>
            </span>`}
      </footer>`;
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
    return `<div>${L("Step.intro.Body")}</div>${status}`;
  }

  _step_concept() {
    const s = this.choices;
    const field = (key) => `
      <div class="form-group">
        <label>${L(`Field.${key}`)}</label>
        <input type="text" name="${key}" value="${esc(s[key])}" placeholder="${esc(L(`Field.${key}Hint`))}">
      </div>`;
    return ["name", "concept", "ambition", "desire", "sire"].map(field).join("");
  }

  _step_clan() {
    const s = this.choices;
    const clan = s.clan;
    const isThin = clan === "thinblood";
    const gens = isThin ? THINBLOOD_GENERATIONS : AGE_TIERS[s.age].generations;
    const discs = CLANS[clan];
    const discText = clan
      ? (discs ? discs.map(discLabel).join(", ") : L("UI.AnyDiscipline"))
      : "";

    return `
      <div class="form-group">
        <label>${L("Field.clan")}</label>
        <select name="clan">${options(Object.keys(CLANS), clan, { blank: true, label: clanLabel })}</select>
      </div>
      ${clan ? `
        <div class="vtmwiz-card">
          <p><strong>${L("UI.ClanDisciplines")}:</strong> ${esc(discText)}</p>
          <p><strong>${L("UI.Bane")}:</strong> ${L(`ClanBane.${clan}`)}</p>
          <p><strong>${L("UI.Compulsion")}:</strong> ${L(`ClanCompulsion.${clan}`)}</p>
          ${this.#clanDescription(clan)}
        </div>` : ""}
      ${isThin ? `<p class="vtmwiz-note">${L("UI.ThinBloodAge")}</p>` : `
        <div class="form-group">
          <label>${L("Field.age")}</label>
          <select name="age">${options(Object.keys(AGE_TIERS), s.age, { label: (k) => L(`Age.${k}`) })}</select>
        </div>
        <p class="vtmwiz-note">${L(`AgeHelp.${s.age}`)}</p>`}
      <div class="form-group">
        <label>${L("Field.generation")}</label>
        <select name="generation">${options(gens, s.generation, { label: (g) => F("UI.GenerationN", { n: g }) })}</select>
      </div>`;
  }

  _step_attributes() {
    const s = this.choices;
    const counts = countDots(Object.values(s.attributes));
    const col = (group) => `
      <div class="vtmwiz-col">
        <h3>${L(`Group.${group}`)}</h3>
        ${ATTRIBUTES[group].map((k) => `
          <div class="form-group">
            <label>${attrLabel(k)}</label>
            <select name="attributes.${k}" data-dtype="Number">${options([1, 2, 3, 4], s.attributes[k], { label: (v) => "●".repeat(v) })}</select>
          </div>`).join("")}
      </div>`;
    return `
      <div class="vtmwiz-tracker">${spreadTracker(ATTRIBUTE_SPREAD, counts)}</div>
      <div class="vtmwiz-cols">${Object.keys(ATTRIBUTES).map(col).join("")}</div>
      <p class="vtmwiz-note">${F("UI.Derived", {
        health: s.attributes.stamina + 3,
        willpower: s.attributes.composure + s.attributes.resolve
      })}</p>`;
  }

  _step_skills() {
    const s = this.choices;
    const spread = SKILL_SPREADS[s.skillSpread];
    const max = Math.max(...Object.keys(spread).map(Number));
    const dotOpts = Array.from({ length: max + 1 }, (_, i) => i);
    const counts = countDots(Object.values(s.skills));
    const col = (group) => `
      <div class="vtmwiz-col">
        <h3>${L(`Group.${group}`)}</h3>
        ${SKILLS[group].map((k) => `
          <div class="form-group">
            <label>${skillLabel(k)}</label>
            <select name="skills.${k}" data-dtype="Number">${options(dotOpts, s.skills[k], { label: (v) => v ? "●".repeat(v) : "—" })}</select>
          </div>`).join("")}
      </div>`;
    return `
      <div class="form-group">
        <label>${L("Field.skillSpread")}</label>
        <select name="skillSpread">${options(Object.keys(SKILL_SPREADS), s.skillSpread, { label: (k) => L(`Spread.${k}`) })}</select>
      </div>
      <p class="vtmwiz-note">${L(`SpreadHelp.${s.skillSpread}`)}</p>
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
      ${required.length ? `<h3>${L("UI.RequiredSpecialties")}</h3>${fixedRows}` : ""}
      <h3>${L("UI.FreeSpecialty")}</h3>
      <div class="form-group">
        <label>${L("Field.skill")}</label>
        <select name="specFree.skill">${options(withDots, s.specFree.skill, { blank: true, label: skillLabel })}</select>
      </div>
      <div class="form-group">
        <label>${L("Field.specialty")}</label>
        <input type="text" name="specFree.name" value="${esc(s.specFree.name)}" placeholder="${esc(L("Field.specialtyHint"))}">
      </div>`;
  }

  _step_disciplines() {
    const s = this.choices;
    if (s.clan === "thinblood") return `<div class="vtmwiz-card">${L("UI.ThinBloodDisciplines")}</div>`;
    const pool = this.#clanDisciplinePool();
    return `
      <div class="form-group">
        <label>${L("Field.discPrimary")}</label>
        <select name="discPrimary">${options(pool, s.discPrimary, { blank: true, label: discLabel })}</select>
      </div>
      <div class="form-group">
        <label>${L("Field.discSecondary")}</label>
        <select name="discSecondary">${options(pool.filter((d) => d !== s.discPrimary), s.discSecondary, { blank: true, label: discLabel })}</select>
      </div>`;
  }

  _step_predator() {
    const s = this.choices;
    const p = PREDATOR_TYPES[s.predator];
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
        ${s.clan === "thinblood"
          ? `<p class="vtmwiz-note">${L("UI.ThinBloodPredator")}</p>`
          : `<div class="form-group">
              <label>${L("Field.predatorDisc")}</label>
              <select name="predatorDisc">${options(discs, s.predatorDisc, { blank: true, label: discLabel })}</select>
            </div>`}
        <div class="form-group vtmwiz-stacked">
          <label>${L("Field.predatorSpec")}</label>
          ${specs}
        </div>
        <div class="form-group">
          <label>${L("Field.specialty")}</label>
          <input type="text" name="predatorSpecName" value="${esc(s.predatorSpecName)}">
        </div>`;
    } else if (s.predator === CUSTOM_PREDATOR) {
      details = this.#customPredatorForm();
    }
    return `
      <div class="form-group">
        <label>${L("Field.predator")}</label>
        <select name="predator">${options([...Object.keys(PREDATOR_TYPES), CUSTOM_PREDATOR], s.predator, { blank: true, label: predLabel })}</select>
      </div>
      ${details}`;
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
      ${text("customPredatorName", c.name, "Field.customPredatorNameHint")}
      ${s.clan === "thinblood"
        ? `<p class="vtmwiz-note">${L("UI.ThinBloodPredator")}</p>`
        : `<div class="form-group">
            <label>${L("Field.predatorDisc")}</label>
            <select name="predatorDisc">${options(this.#predatorDisciplineOptions(), s.predatorDisc, { blank: true, label: discLabel })}</select>
          </div>`}
      <div class="form-group">
        <label>${L("Field.predatorSpec")}</label>
        <select name="predatorCustom.skill">${options(SKILL_KEYS, c.skill, { blank: true, label: skillLabel })}</select>
      </div>
      <div class="form-group">
        <label>${L("Field.specialty")}</label>
        <input type="text" name="predatorSpecName" value="${esc(s.predatorSpecName)}">
      </div>
      <div class="form-group">
        <label>${L("UI.Humanity")}</label>
        <select name="predatorCustom.humanity" data-dtype="Number">${options([-2, -1, 0, 1, 2], c.humanity, { label: signed })}</select>
      </div>
      <div class="form-group">
        <label>${L("UI.BloodPotency")}</label>
        <select name="predatorCustom.bloodPotency" data-dtype="Number">${options([0, 1, 2], c.bloodPotency, { label: signed })}</select>
      </div>
      ${text("customPredatorNotes", c.notes, "Field.customPredatorNotesHint")}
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
    if (s.predator === CUSTOM_PREDATOR) {
      const c = s.predatorCustom;
      return { humanity: c.humanity, bloodPotency: c.bloodPotency, specSkill: c.skill, notes: c.notes };
    }
    const p = PREDATOR_TYPES[s.predator];
    if (!p) return null;
    return { humanity: p.humanity, bloodPotency: p.bloodPotency, specSkill: p.specialties[s.predatorSpec]?.[0], notes: L(`Predator.${s.predator}.Notes`) };
  }

  _step_powers() {
    const s = this.choices;
    if (!compendium.ready) return `<div class="vtmwiz-card">${L("UI.PowersNoCompendium")}</div>`;
    const slots = this.#powerSlots();
    if (!slots.length) return `<p class="vtmwiz-note">${L("UI.PowersNoDisciplines")}</p>`;
    const label = (list) => (uuid) => {
      const e = list.find((o) => o.uuid === uuid);
      return e ? `${levelDots(e)} ${e.name}` : uuid;
    };
    const groups = slots.map(({ disc, dots, list, chosen }) => {
      const head = `<h3>${esc(discLabel(disc))} ${"●".repeat(dots)}</h3>`;
      if (!list.length) return `${head}<p class="vtmwiz-note">${F("UI.PowersNone", { disc: esc(discLabel(disc)) })}</p>`;
      const rows = chosen.map((uuid, i) => `
        <div class="form-group">
          <label>${F("UI.PowerSlot", { n: i + 1 })}</label>
          <select name="powers.${disc}.${i}">${options(list.map((o) => o.uuid), uuid, { blank: true, label: label(list) })}</select>
        </div>
        ${fullDescription(compendium.byUuid(uuid))}`).join("");
      return head + rows;
    }).join("");
    const rituals = this.#ritualOptions();
    const ritual = rituals.length ? `
      <h3>${L("UI.Ritual")}</h3>
      <div class="form-group">
        <label>${L("UI.RitualLabel")}</label>
        <select name="ritual">${options(rituals.map((o) => o.uuid), s.ritual, { blank: true, label: label(rituals) })}</select>
      </div>
      ${fullDescription(compendium.byUuid(s.ritual))}` : "";
    return `${groups}${ritual}<p class="vtmwiz-note">${L("UI.AmalgamNote")}</p>`;
  }

  _step_advantages() {
    const s = this.choices;
    const { adv, flaws } = this.#advantageTotals();
    const features = compendium.ready ? compendium.features() : [];
    const datalist = features.length
      ? `<datalist id="vtmwiz-adv-list-${this.id}">${features.map((e) => `<option value="${esc(e.name)}"></option>`).join("")}</datalist>`
      : "";
    const listAttr = features.length ? `list="vtmwiz-adv-list-${this.id}"` : "";
    const rows = s.advantages.map((a, i) => `
      <div class="vtmwiz-row">
        <input type="text" name="advantages.${i}.name" value="${esc(a.name)}" placeholder="${esc(L(features.length ? "Field.advNameCompendium" : "Field.advName"))}" ${listAttr}>
        <select name="advantages.${i}.type">${options(["background", "merit", "flaw"], a.type, { label: (t) => L(`AdvType.${t}`) })}</select>
        <select name="advantages.${i}.dots" data-dtype="Number">${options([1, 2, 3, 4, 5], a.dots, { label: (v) => "●".repeat(v) })}</select>
        <label class="vtmwiz-check" title="${esc(L("UI.FromPredatorHint"))}"><input type="checkbox" name="advantages.${i}.predator" ${a.predator ? "checked" : ""}> ${L("UI.FromPredator")}</label>
        <button type="button" data-action="removeAdvantage" data-index="${i}" title="${esc(L("UI.Remove"))}"><i class="fas fa-trash"></i></button>
      </div>
      ${a.uuid ? fullDescription(compendium.byUuid(a.uuid)) : ""}`).join("");
    const notes = this.#predatorRules()?.notes?.trim();
    const predNotes = s.predator && notes ? `<p class="vtmwiz-note"><strong>${esc(this.#predatorName())}:</strong> ${s.predator === CUSTOM_PREDATOR ? esc(notes) : notes}</p>` : "";
    const thinNote = s.clan === "thinblood" ? `<p class="vtmwiz-note">${L("UI.ThinBloodAdvantages")}</p>` : "";
    return `
      <div class="vtmwiz-tracker">
        <span class="vtmwiz-chip ${adv === ADVANTAGE_DOTS ? "ok" : adv > ADVANTAGE_DOTS ? "over" : ""}">${L("UI.AdvantageDots")}: ${adv} / ${ADVANTAGE_DOTS}</span>
        <span class="vtmwiz-chip ${flaws === FLAW_DOTS ? "ok" : flaws > FLAW_DOTS ? "over" : ""}">${L("UI.FlawDots")}: ${flaws} / ${FLAW_DOTS}</span>
      </div>
      ${predNotes}${thinNote}
      ${features.length ? `<p class="vtmwiz-note"><i class="fas fa-book"></i> ${L("UI.AdvCompendiumHint")}</p>` : ""}
      ${datalist}
      ${rows}
      <button type="button" data-action="addAdvantage"><i class="fas fa-plus"></i> ${L("UI.AddAdvantage")}</button>`;
  }

  _step_touchstones() {
    const s = this.choices;
    const rows = s.touchstones.map((t, i) => `
      <div class="vtmwiz-row">
        <input type="text" name="touchstones.${i}.conviction" value="${esc(t.conviction)}" placeholder="${esc(L("Field.conviction"))}">
        <input type="text" name="touchstones.${i}.name" value="${esc(t.name)}" placeholder="${esc(L("Field.touchstone"))}">
        <button type="button" data-action="removeTouchstone" data-index="${i}" title="${esc(L("UI.Remove"))}" ${s.touchstones.length <= 1 ? "disabled" : ""}><i class="fas fa-trash"></i></button>
      </div>`).join("");
    return `${rows}
      ${s.touchstones.length < 3 ? `<button type="button" data-action="addTouchstone"><i class="fas fa-plus"></i> ${L("UI.AddTouchstone")}</button>` : ""}`;
  }

  _step_summary() {
    const s = this.choices;
    const r = this.#computeResult();
    const allErrors = STEPS.flatMap((id) => this.#validate(id).map((e) => `${L(`Step.${id}.Title`)}: ${e}`));
    const list = (obj, label) => Object.entries(obj).filter(([, v]) => v > 0)
      .map(([k, v]) => `${esc(label(k))} ${"●".repeat(v)}`).join(", ");
    const specs = r.specialties.map((sp) => `${esc(skillLabel(sp.skill))} (${esc(sp.name)})`).join(", ");
    const later = `<em class="vtmwiz-later">${L("UI.Later")}</em>`;
    const txt = (v) => v?.trim() ? esc(v) : later;
    const advantages = s.skipped.advantages ? [] : s.advantages.filter((a) => a.name.trim())
      .map((a) => `${esc(a.name)} (${esc(L(`AdvType.${a.type}`))} ${"●".repeat(a.dots)})`);
    const touchstones = s.skipped.touchstones ? [] : s.touchstones.filter((t) => t.name.trim() || t.conviction.trim())
      .map((t) => `${esc(t.conviction)} — ${esc(t.name)}`);
    const powers = this.#chosenPowerUuids().map((u) => compendium.byUuid(u)).filter(Boolean)
      .map((e) => `${esc(e.name)} ${levelDots(e)}`);
    return `
      ${allErrors.length ? `<div class="vtmwiz-card vtmwiz-warn"><p>${L("UI.SummaryHasErrors")}</p><ul>${allErrors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul></div>` : ""}
      <table class="vtmwiz-summary">
        <tr><th>${L("Field.name")}</th><td>${txt(s.name)}</td></tr>
        <tr><th>${L("Field.concept")}</th><td>${txt(s.concept)}</td></tr>
        <tr><th>${L("Field.ambition")} / ${L("Field.desire")}</th><td>${txt(s.ambition)} / ${txt(s.desire)}</td></tr>
        <tr><th>${L("Field.clan")}</th><td>${s.clan ? esc(clanLabel(s.clan)) : "—"}</td></tr>
        <tr><th>${L("Field.generation")}</th><td>${esc(s.generation)}</td></tr>
        <tr><th>${L("UI.BloodPotency")}</th><td>${r.bloodPotency}</td></tr>
        <tr><th>${L("UI.Humanity")}</th><td>${r.humanity}</td></tr>
        <tr><th>${L("UI.Health")} / ${L("UI.Willpower")}</th><td>${r.health} / ${r.willpower}</td></tr>
        <tr><th>${L("Step.attributes.Title")}</th><td>${list(s.attributes, attrLabel)}</td></tr>
        <tr><th>${L("Step.skills.Title")}</th><td>${list(s.skills, skillLabel)}</td></tr>
        <tr><th>${L("Step.specialties.Title")}</th><td>${specs}</td></tr>
        <tr><th>${L("Step.disciplines.Title")}</th><td>${list(r.disciplines, discLabel)}</td></tr>
        <tr><th>${L("Field.predator")}</th><td>${s.predator ? esc(this.#predatorName()) : "—"}</td></tr>
        <tr><th>${L("Step.powers.Title")}</th><td>${powers.length ? powers.join(", ") : later}</td></tr>
        <tr><th>${L("Step.advantages.Title")}</th><td>${advantages.length ? advantages.join(", ") : later}</td></tr>
        <tr><th>${L("Step.touchstones.Title")}</th><td>${touchstones.length ? touchstones.join("<br>") : later}</td></tr>
      </table>
      <p class="vtmwiz-note">${L("UI.FinishWarning")}</p>`;
  }

  /* -------------------------------------------- */
  /*  Helpers                                     */
  /* -------------------------------------------- */

  #clanDisciplinePool() {
    const list = CLANS[this.choices.clan];
    return list === null ? DISCIPLINE_KEYS : (list ?? []);
  }

  #predatorDisciplineOptions() {
    if (this.choices.predator === CUSTOM_PREDATOR) return DISCIPLINE_KEYS;
    const p = PREDATOR_TYPES[this.choices.predator];
    if (!p) return [];
    return p.disciplines.filter((d) => !p.restrict?.[d] || p.restrict[d].includes(this.choices.clan));
  }

  #clanDescription(clan) {
    const entry = compendium.clan(clan);
    if (!entry) return "";
    const bane = entry.system?.bane ? `<h4>${L("UI.Bane")}</h4>${entry.system.bane}` : "";
    return fullDescription(entry, bane);
  }

  /** One group per Discipline the character has: its dots, the compendium powers it may take and the current picks. */
  #powerSlots() {
    if (!compendium.ready) return [];
    const { disciplines } = this.#computeResult();
    return Object.entries(disciplines).filter(([, dots]) => dots > 0).map(([disc, dots]) => {
      const list = compendium.powers(disc, dots);
      const picked = this.choices.powers[disc] ?? {};
      const chosen = Array.from({ length: dots }, (_, i) => {
        const uuid = picked[i] ?? "";
        return list.some((o) => o.uuid === uuid) ? uuid : "";
      });
      return { disc, dots, list, chosen };
    });
  }

  /** Blood Sorcery starts with one level-1 ritual. */
  #ritualOptions() {
    if (!compendium.ready || !(this.#computeResult().disciplines.sorcery > 0)) return [];
    return compendium.powers("rituals", 1);
  }

  #chosenPowerUuids() {
    if (this.choices.skipped.powers) return [];
    const uuids = this.#powerSlots().flatMap((g) => g.chosen).filter(Boolean);
    const ritual = this.choices.ritual;
    if (ritual && this.#ritualOptions().some((o) => o.uuid === ritual)) uuids.push(ritual);
    return [...new Set(uuids)];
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
    const checkSpread = (spread, values) => {
      const counts = countDots(values);
      const keys = new Set([...Object.keys(spread), ...Object.keys(counts)]);
      for (const k of keys) if ((counts[k] ?? 0) !== (spread[k] ?? 0)) return false;
      return true;
    };
    if (s.skipped[id]) return e;
    switch (id) {
      // "concept" and "touchstones" are story details: always optional.
      case "clan":
        if (!s.clan) e.push(L("Err.clan"));
        break;
      case "attributes":
        if (!checkSpread(ATTRIBUTE_SPREAD, Object.values(s.attributes))) e.push(L("Err.attributes"));
        break;
      case "skills":
        if (!checkSpread(SKILL_SPREADS[s.skillSpread], Object.values(s.skills))) e.push(L("Err.skills"));
        break;
      case "specialties":
        for (const k of SPECIALTY_REQUIRED_SKILLS) {
          if (s.skills[k] > 0 && !s.specFixed[k]?.trim()) e.push(F("Err.specRequired", { skill: skillLabel(k) }));
        }
        if (!s.specFree.skill || !s.specFree.name.trim()) e.push(L("Err.specFree"));
        else if (!(s.skills[s.specFree.skill] > 0)) e.push(L("Err.specNoDots"));
        break;
      case "disciplines":
        if (s.clan === "thinblood") break;
        if (!s.discPrimary || !s.discSecondary) e.push(L("Err.disciplines"));
        else if (s.discPrimary === s.discSecondary) e.push(L("Err.disciplinesSame"));
        break;
      case "predator":
        if (!s.predator) e.push(L("Err.predator"));
        else {
          const custom = s.predator === CUSTOM_PREDATOR;
          if (custom && !s.predatorCustom.name.trim()) e.push(L("Err.customPredatorName"));
          if (s.clan !== "thinblood" && !s.predatorDisc) e.push(L("Err.predatorDisc"));
          if (custom && !s.predatorCustom.skill) e.push(L("Err.customPredatorSkill"));
          if (!s.predatorSpecName.trim()) e.push(L("Err.predatorSpec"));
        }
        break;
      case "powers": {
        for (const { disc, list, chosen } of this.#powerSlots()) {
          if (!list.length) continue;
          const name = discLabel(disc);
          if (chosen.some((u) => !u)) { e.push(F("Err.powers", { disc: name })); continue; }
          if (new Set(chosen).size !== chosen.length) e.push(F("Err.powerDup", { disc: name }));
          // Each dot gives one power of at most that level: sorted levels must be <= 1, 2, 3...
          const levels = chosen.map((u) => Number(compendium.byUuid(u)?.system?.level) || 0).sort((a, b) => a - b);
          if (levels.some((lvl, i) => lvl > i + 1)) e.push(F("Err.powerLevel", { disc: name }));
        }
        const rituals = this.#ritualOptions();
        if (rituals.length && !rituals.some((o) => o.uuid === s.ritual)) e.push(L("Err.ritual"));
        break;
      }
      case "advantages": {
        const { adv, flaws } = this.#advantageTotals();
        if (s.advantages.some((a) => !a.name.trim())) e.push(L("Err.advName"));
        if (adv !== ADVANTAGE_DOTS) e.push(F("Err.advDots", { n: ADVANTAGE_DOTS, have: adv }));
        if (flaws !== FLAW_DOTS) e.push(F("Err.flawDots", { n: FLAW_DOTS, have: flaws }));
        break;
      }
    }
    return e;
  }

  /** Final numbers derived from the choices. */
  #computeResult() {
    const s = this.choices;
    const p = this.#predatorRules();
    const isThin = s.clan === "thinblood";

    const disciplines = {};
    if (isThin) disciplines.alchemy = 1;
    else {
      if (s.discPrimary) disciplines[s.discPrimary] = 2;
      if (s.discSecondary) disciplines[s.discSecondary] = (disciplines[s.discSecondary] ?? 0) + 1;
      if (s.predatorDisc) disciplines[s.predatorDisc] = (disciplines[s.predatorDisc] ?? 0) + 1;
    }

    const specialties = [];
    for (const k of SPECIALTY_REQUIRED_SKILLS) {
      if (s.skills[k] > 0 && s.specFixed[k]?.trim()) specialties.push({ skill: k, name: s.specFixed[k].trim() });
    }
    if (s.specFree.skill && s.specFree.name.trim()) specialties.push({ skill: s.specFree.skill, name: s.specFree.name.trim() });
    if (p?.specSkill && s.predatorSpecName.trim()) specialties.push({ skill: p.specSkill, name: s.predatorSpecName.trim() });

    const baseBP = isThin ? 0 : AGE_TIERS[s.age].bloodPotency;
    return {
      disciplines,
      specialties,
      humanity: Math.clamp(BASE_HUMANITY + (p?.humanity ?? 0), 0, 10),
      bloodPotency: isThin ? 0 : Math.min(baseBP + (p?.bloodPotency ?? 0), 10),
      health: s.attributes.stamina + 3,
      willpower: s.attributes.composure + s.attributes.resolve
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
    foundry.utils.setProperty(this.choices, name, value);

    const s = this.choices;
    // Dependent resets
    if (name === "clan") {
      s.discPrimary = ""; s.discSecondary = ""; s.predatorDisc = "";
      s.generation = value === "thinblood" ? THINBLOOD_GENERATIONS[0] : AGE_TIERS[s.age].generations[0];
    }
    if (name === "age") s.generation = AGE_TIERS[value].generations[0];
    if (name === "discPrimary" && s.discSecondary === value) s.discSecondary = "";
    if (name === "predator") {
      s.predatorDisc = ""; s.predatorSpec = 0;
      const book = PREDATOR_TYPES[value];
      s.predatorSpecName = book ? specLabel(book.specialties[0][1]) : "";
    }
    if (name === "predatorSpec") {
      s.predatorSpecName = specLabel(PREDATOR_TYPES[s.predator].specialties[value][1]);
    }
    // An advantage typed (or picked from the list) that exists in the compendium: link it and take its type and dots.
    const advName = name.match(/^advantages\.(\d+)\.name$/);
    if (advName) {
      const a = s.advantages[Number(advName[1])];
      const entry = compendium.ready ? compendium.featureByName(value) : null;
      a.uuid = entry?.uuid ?? "";
      if (entry) {
        a.name = entry.name;
        a.type = isFlawEntry(entry) ? "flaw" : entry.system.featuretype;
        const points = Number(entry.system.points) || 0;
        if (points > 0) a.dots = Math.min(points, 5);
      }
      return this.render();
    }

    // Text fields: no re-render (keeps focus); just refresh the validation line on the next render.
    if (el.tagName === "SELECT" || el.type === "radio" || el.type === "checkbox") this.render();
  }

  static #onNext() {
    const errors = this.#validate(this.stepId);
    if (errors.length) {
      if (this.strict) return ui.notifications.warn(errors[0]);
      ui.notifications.info(L("UI.ContinuingWithErrors"));
    }
    delete this.choices.skipped[this.stepId];   // finished it properly after all
    this.choices.step = Math.min(this.choices.step + 1, STEPS.length - 1);
    this.render();
  }

  /** Leave this step for later; it won't be checked or written to the sheet. */
  static #onSkip() {
    this.choices.skipped[this.stepId] = true;
    this.choices.step = Math.min(this.choices.step + 1, STEPS.length - 1);
    this.render();
  }

  static #onPrev() {
    this.choices.step = Math.max(this.choices.step - 1, 0);
    this.render();
  }

  static #onAddAdvantage() {
    this.choices.advantages.push({ name: "", type: "background", dots: 1, predator: false, uuid: "" });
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
      const bad = STEPS.find((id) => this.#validate(id).length);
      if (bad) {
        ui.notifications.warn(L("UI.SummaryHasErrors"));
        this.choices.step = STEPS.indexOf(bad);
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
      const fromPack = (entry, changes) => (entry ? compendium.itemData(entry.uuid, changes) : null);
      const items = [];
      if (s.clan) {
        items.push(await fromPack(compendium.clan(s.clan))
          ?? { name: clanLabel(s.clan), type: "clan", system: { bane: `<p>${L(`ClanBane.${s.clan}`)}</p>` } });
      }
      if (s.predator) {
        if (s.predator === CUSTOM_PREDATOR) {
          const notes = s.predatorCustom.notes.trim();
          items.push({ name: this.#predatorName(), type: "predatorType", system: { description: notes ? `<p>${esc(notes)}</p>` : "" } });
        } else {
          items.push(await fromPack(compendium.predator(s.predator)) ?? { name: predLabel(s.predator), type: "predatorType" });
        }
      }
      const advantages = s.skipped.advantages ? [] : s.advantages.filter((a) => a.name.trim());
      for (const a of advantages) {
        const fallback = { name: a.name.trim(), type: "feature", system: { featuretype: a.type, points: a.dots } };
        items.push(await fromPack(a.uuid ? compendium.byUuid(a.uuid) : null, { system: { points: a.dots } }) ?? fallback);
      }
      // Discipline powers, rituals and formulas; skip any the sheet already has.
      const owned = new Set(actor.items.filter((i) => i.type === "power").map((i) => i.name));
      for (const uuid of this.#chosenPowerUuids()) {
        const data = await compendium.itemData(uuid);
        if (data && !owned.has(data.name)) items.push(data);
      }
      const valid = items.filter(Boolean);
      if (valid.length) await actor.createEmbeddedDocuments("Item", valid);

      ui.notifications.info(F("UI.Done", { name: actor.name }));
      this.close();
    } catch (err) {
      console.error(`${MODULE_ID} |`, err);
      ui.notifications.error(F("UI.ApplyFailed", { error: err.message }));
    }
  }
}
