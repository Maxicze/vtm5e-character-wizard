/**
 * Optional link to a Vampire 5e item compendium.
 * The wizard works without it. When a known compendium module is active, the wizard copies
 * full items (clan, Predator Type, Discipline powers, Merits/Backgrounds/Flaws) from it,
 * so the sheet gets the long descriptions instead of short placeholders.
 */
import { MODULE_ID } from "./data.js";

/**
 * Known compendium modules, in order of preference.
 * "maxicze-vtm5e-zasoby" holds both languages: packs named "pl-*" and "en-*" (flag "lang"); it replaces
 * the older single-language modules, which stay here only as fallbacks for worlds that still have them.
 */
export const BILINGUAL_MODULE = "maxicze-vtm5e-zasoby";
export const COMPENDIUM_MODULES = [BILINGUAL_MODULE, "wampir-5e-kompendium-pl", "vampire-the-masquerade-5e-compendium"];
const packLang = () => (game.i18n.lang === "pl" ? "pl" : "en");

/** Item ids shared by the Polish compendium and the English one it was translated from. */
const CLAN_IDS = {
  brujah: "XaH51H131W2MaRmq", gangrel: "GRtfOStIqTsQAir0", malkavian: "HhEPHpYzkx4DXmAf",
  nosferatu: "60LjioYLgLu4FWtX", toreador: "NclWBsYyU2A3xYwp", tremere: "bItMYfp1uhB18apM",
  ventrue: "FQ6MTVWqLpRFQq9U", caitiff: "jX7xP5LmQB47uRii", thinblood: "jOuYihytvLfirAMH"
};
const PREDATOR_IDS = {
  alleycat: "LMuKaffhHN1iI2AU", bagger: "TMdpcf5EJV13bDG4", bloodleech: "BCVKeoYAt59ZkFWV",
  cleaver: "4IqaYfUhm75WTOur", consensualist: "WRykPxFBJIHET2ij", farmer: "VdOPCYrSqRjxHHNr",
  osiris: "IET1GfclEDpIhIkb", sandman: "Kihkcn3qaxJlE3tT", scenequeen: "U3aFkYaQ5jIXmLIX",
  siren: "Bagl9LOhtzPV3a2v",
  extortionist: "26L5Sohj2oilDck9", graverobber: "fykltgUP3stBwMTV", grimreaper: "66nVswfPoEMN7qcz",
  montero: "ekzPUwZdqOGPT82V", pursuer: "sWFBwSJn8eQzNAsx", trapdoor: "bAabRIsbPefXcoJN",
  roadsidekiller: "OCZDU6nBOSohPC2h", tithecollector: "zg6rdognxErVQoJh"
};
/** English clan names, used to find clans that have no fixed id (e.g. from other packs). */
const CLAN_NAMES_EN = {
  banuhaqim: "Banu Haqim", brujah: "Brujah", gangrel: "Gangrel", hecata: "Hecata", lasombra: "Lasombra",
  malkavian: "Malkavian", ministry: "Ministry", nosferatu: "Nosferatu", ravnos: "Ravnos", salubri: "Salubri",
  toreador: "Toreador", tremere: "Tremere", tzimisce: "Tzimisce", ventrue: "Ventrue", caitiff: "Caitiff",
  thinblood: "Thin-Blood"
};

/** Packs whose "feature" items are not Merits/Backgrounds/Flaws (Loresheet levels, Discipline descriptions). */
const NON_ADVANTAGE_PACKS = /karty-fabuly|loresheets|dyscypliny|disciplines/;

const INDEX_FIELDS = ["system.description", "system.bane", "system.discipline", "system.level", "system.featuretype", "system.points", `flags.${BILINGUAL_MODULE}`];
const norm = (s) => (s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

class CompendiumSource {
  #loading = null;
  /** @type {{module: object, entries: object[]} | null} */
  data = null;

  get enabled() {
    return game.settings.get(MODULE_ID, "useCompendium");
  }

  /** The active compendium module, or null. Prefers the one matching the client language. */
  get module() {
    if (!this.enabled) return null;
    const active = COMPENDIUM_MODULES.map((id) => game.modules.get(id)).filter((m) => m?.active);
    // Single-language modules: prefer the one matching the client language. The bilingual one always wins.
    if (game.i18n.lang !== "pl") active.sort((a, b) => (a.id === "wampir-5e-kompendium-pl") - (b.id === "wampir-5e-kompendium-pl"));
    return active[0] ?? null;
  }

  /** Loads the pack indexes once. Resolves to null when no compendium is available. */
  load() {
    const mod = this.module;
    if (!mod) { this.data = null; return Promise.resolve(null); }
    if (this.data?.module === mod) return Promise.resolve(this.data);
    this.#loading ??= (async () => {
      const entries = [];
      const packs = game.packs.filter((p) => p.documentName === "Item" && p.metadata.packageName === mod.id
        && (mod.id !== BILINGUAL_MODULE || (p.metadata.flags?.lang ?? p.metadata.name.slice(0, 2)) === packLang()));
      for (const pack of packs) {
        try {
          const index = await pack.getIndex({ fields: INDEX_FIELDS });
          for (const e of index) entries.push({ ...e, pack: pack.metadata.name, uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}` });
        } catch (err) {
          console.warn(`${MODULE_ID} | could not read compendium ${pack.collection}`, err);
        }
      }
      this.data = entries.length ? { module: mod, entries } : null;
      this.#loading = null;
      return this.data;
    })();
    return this.#loading;
  }

  get ready() {
    return !!this.data;
  }

  get title() {
    return this.data?.module.title ?? "";
  }

  #byType(type) {
    return this.data?.entries.filter((e) => e.type === type) ?? [];
  }

  clan(key) {
    const list = this.#byType("clan");
    const byId = list.find((e) => e._id === CLAN_IDS[key]);
    if (byId) return byId;
    const names = [norm(CLAN_NAMES_EN[key]), norm(game.i18n.localize(`VTMWIZ.Clan.${key}`))].filter(Boolean);
    return list.find((e) => names.some((n) => norm(e.name).includes(n))) ?? null;
  }

  predator(key) {
    return this.#byType("predatorType").find((e) => e._id === PREDATOR_IDS[key]) ?? null;
  }

  /** Discipline powers (and rituals / formulas) sorted by level, then name. */
  powers(discipline, maxLevel = 5) {
    return this.#byType("power")
      .filter((e) => e.system?.discipline === discipline && Number(e.system?.level) >= 1 && Number(e.system?.level) <= maxLevel)
      .sort((a, b) => (a.system.level - b.system.level) || a.name.localeCompare(b.name, game.i18n.lang));
  }

  /**
   * Merits, Backgrounds and Flaws. Loresheet levels and Discipline descriptions are also stored as
   * "background" features in some packs, so those packs are left out.
   */
  features() {
    return this.#byType("feature")
      .filter((e) => ["merit", "background", "flaw"].includes(e.system?.featuretype) && !NON_ADVANTAGE_PACKS.test(e.pack ?? "")
        && !isThinBloodEntry(e) && !isBaneEntry(e))
      .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
  }

  /** Thin-blood Merits and Flaws (no dots, their own group). */
  thinBlood() {
    return this.#byType("feature").filter((e) => !NON_ADVANTAGE_PACKS.test(e.pack ?? "") && isThinBloodEntry(e) && !isBaneEntry(e))
      .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
  }

  /** The clan's alternative Bane (Players Guide "Clan Bane Variants"), or null when the compendium has none. */
  baneVariant(clanKey) {
    if (!clanKey) return null;
    return this.#byType("feature").find((e) => baneVariantClan(e) === clanKey) ?? null;
  }

  /** Find an advantage by the name the player typed (dots, case and Polish accents are ignored). */
  featureByName(name) {
    const key = norm(name);
    if (!key) return null;
    const list = this.features();
    // Polish entries may carry the original English name: "Natręci (Stalkers)", "Sprzymierzeńcy (Solidność) [Allies (Reliability)]",
    // and names may start with dots or "Wada: (••)" / "Flaw: (••)": "• Bloodhound", "Flaw: (••) Shunned".
    const bare = (n) => norm(n.replace(/^\s*(wada|flaw)\s*:\s*/i, "").replace(/^\s*\(?[•●]+\)?\s*/, "")
      .replace(/\s*\[[^\]]*\]\s*$/, "").replace(/\s*\([^()]*\)\s*$/, ""));
    // The original English name in the last brackets also matches: "Izolowany (Shunned)" for "Shunned".
    const english = (n) => norm(n.match(/\[([^\]]+)\]\s*$/)?.[1] ?? n.match(/\(([^()]+)\)\s*$/)?.[1] ?? "");
    return list.find((e) => e.name === name) ?? list.find((e) => norm(e.name) === key)
      ?? list.find((e) => bare(e.name) === key) ?? list.find((e) => english(e.name) === key) ?? null;
  }

  byUuid(uuid) {
    return this.data?.entries.find((e) => e.uuid === uuid) ?? null;
  }

  /** Item data ready for actor.createEmbeddedDocuments, linked back to the compendium. */
  async itemData(uuid, changes = {}) {
    const doc = await fromUuid(uuid);
    if (!doc) return null;
    const data = game.items.fromCompendium(doc, { clearFolder: true, keepId: false });
    return foundry.utils.mergeObject(data, changes, { inplace: false });
  }
}

export const compendium = new CompendiumSource();

/** Is this compendium advantage a Flaw? Some packs file Flaws under "background" with a "Flaw:"/"Wada:" name. */
export function isFlawEntry(entry) {
  return entry.system?.featuretype === "flaw" || /^(wada|flaw)\b/i.test(entry.name.trim());
}

/**
 * A clan's regular Bane (flag clanBane, featuretype "flaw") or alternative Bane (flag baneVariant):
 * part of the Clan, never offered as a Flaw.
 */
export function isBaneEntry(entry) {
  const f = entry?.flags?.[BILINGUAL_MODULE];
  return !!(f?.clanBane || f?.baneVariant);
}

/** "Alternatywna Klątwa: Hierarchia (Alternative Bane: Hierarchy)" -> "Hierarchia (Alternative Bane: Hierarchy)". */
export function baneVariantName(entry) {
  const name = String(entry?.name ?? "");
  return name.replace(/^(alternatywna\s+klątwa|alternative\s+bane)\s*:\s*/i, "") || name;
}

/** Clan key of an alternative Bane (flag baneVariant.clan, e.g. "Banu Haqim" -> "banuhaqim"), or "" for anything else. */
export function baneVariantClan(entry) {
  return norm(entry?.flags?.[BILINGUAL_MODULE]?.baneVariant?.clan ?? "");
}

/**
 * The rules text of an alternative Bane: its description without the "Alternative Bane of clan X" line,
 * the <details> introduction and the source footer that follow it.
 */
export function baneVariantText(entry) {
  let html = entry?.system?.description ?? "";
  const cut = html.search(/<details[\s>]|<hr[^>]*vtm-zrodlo/i);
  if (cut >= 0) html = html.slice(0, cut);
  return html.replace(/^\s*<p>\s*<em>[^<]*<\/em>\s*<\/p>/i, "").trim();
}

/** Thin-blood Merit / Flaw: tagged with its group by maxicze-vtm5e-zasoby, or named so. */
export function isThinBloodEntry(entry) {
  const b = entry.flags?.[BILINGUAL_MODULE]?.browser ?? {};
  const text = norm(`${b.group ?? ""} ${(b.tags ?? []).join(" ")}`.replace(/ł/gi, "l"));
  return /slabejkrwi|thinblood/.test(text);
}

/** Rule ids (from maxicze-vtm5e-zasoby tags) of the corebook Merits that give Disciplines to thin-bloods. */
const RULE_ALCHEMIST = "wXoKDvKVoa3VOqWf";
const RULE_AFFINITY = "KBHSJWEDlIFfiNTs";

/** Which built-in thin-blood Merit an entry is ("alchemist", "disciplineAffinity"), from its rule id or name. */
export function thinBloodRole(t) {
  if (t.key) return t.key;
  const rule = t.ruleId ?? "";
  if (rule.endsWith(RULE_ALCHEMIST)) return "alchemist";
  if (rule.endsWith(RULE_AFFINITY)) return "disciplineAffinity";
  const n = norm(t.name);
  if (/alchemi(st|k)/.test(n)) return "alchemist";
  if (/affinity|bliskoscdyscypliny/.test(n)) return "disciplineAffinity";
  return null;
}
