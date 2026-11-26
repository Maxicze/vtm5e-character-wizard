import { MODULE_ID, ATTRIBUTE_KEYS, SKILL_KEYS } from "./data.js";
import { CharacterWizard } from "./wizard.js";

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "strictValidation", {
    name: "VTMWIZ.Settings.strict.Name",
    hint: "VTMWIZ.Settings.strict.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  game.settings.register(MODULE_ID, "alwaysShowButton", {
    name: "VTMWIZ.Settings.always.Name",
    hint: "VTMWIZ.Settings.always.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, "useCompendium", {
    name: "VTMWIZ.Settings.compendium.Name",
    hint: "VTMWIZ.Settings.compendium.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  // Small API so a macro can open it: game.modules.get("vtm5e-character-wizard").api.open(actor)
  game.modules.get(MODULE_ID).api = { open: (actor) => CharacterWizard.open(actor) };
});

/** A sheet counts as "empty" when it has no clan, no raised attributes and no skills. */
function isEmptyCharacter(actor) {
  if (actor.items.some((i) => i.type === "clan")) return false;
  const sys = actor.system ?? {};
  const attrsUntouched = ATTRIBUTE_KEYS.every((k) => (sys.attributes?.[k]?.value ?? 1) <= 1);
  const skillsUntouched = SKILL_KEYS.every((k) => (sys.skills?.[k]?.value ?? 0) === 0);
  return attrsUntouched && skillsUntouched;
}

/**
 * WoD5e sheets are ApplicationV2 (ActorSheetV2), so this hook fires once per render
 * for every actor sheet; we only act on vampire actors.
 */
Hooks.on("renderActorSheetV2", (app, element) => {
  if (game.system.id !== "wod5e") return;
  const actor = app.document ?? app.actor;
  if (!actor || actor.type !== "vampire" || !actor.isOwner) return;

  const root = element instanceof HTMLElement ? element : element?.[0];
  if (!root) return;
  const existing = root.querySelector(".vtmwiz-banner");

  const show = game.settings.get(MODULE_ID, "alwaysShowButton") || isEmptyCharacter(actor);
  if (!show) return existing?.remove();
  if (existing) return;

  const banner = document.createElement("div");
  banner.className = "vtmwiz-banner";
  banner.innerHTML = `
    <span>${game.i18n.localize("VTMWIZ.Banner")}</span>
    <button type="button"><i class="fas fa-hat-wizard"></i> ${game.i18n.localize("VTMWIZ.OpenButton")}</button>`;
  banner.querySelector("button").addEventListener("click", (ev) => {
    ev.preventDefault();
    CharacterWizard.open(actor);
  });

  const content = root.querySelector(".window-content") ?? root;
  content.prepend(banner);
});
