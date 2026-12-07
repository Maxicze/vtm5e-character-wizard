/**
 * Rules data for V5 character creation.
 * Keys for attributes / skills / disciplines match the WoD5e system (system id "wod5e").
 * Rule text shown to players lives in the lang files, written as short summaries.
 */

export const MODULE_ID = "vtm5e-character-wizard";

export const ATTRIBUTES = {
  physical: ["strength", "dexterity", "stamina"],
  social: ["charisma", "manipulation", "composure"],
  mental: ["intelligence", "wits", "resolve"]
};
export const ATTRIBUTE_KEYS = Object.values(ATTRIBUTES).flat();

/** One Attribute at 4, three at 3, four at 2, one at 1. */
export const ATTRIBUTE_SPREAD = { 4: 1, 3: 3, 2: 4, 1: 1 };

export const SKILLS = {
  physical: ["athletics", "brawl", "craft", "drive", "firearms", "larceny", "melee", "stealth", "survival"],
  social: ["animalken", "etiquette", "insight", "intimidation", "leadership", "performance", "persuasion", "streetwise", "subterfuge"],
  mental: ["academics", "awareness", "finance", "investigation", "medicine", "occult", "politics", "science", "technology"]
};
export const SKILL_KEYS = Object.values(SKILLS).flat();

/** Skill distributions: { dots: how many skills } */
export const SKILL_SPREADS = {
  jack: { 3: 1, 2: 8, 1: 10 },
  balanced: { 3: 3, 2: 5, 1: 7 },
  specialist: { 4: 1, 3: 3, 2: 3, 1: 3 }
};

/** Skills that need a specialty as soon as they have a dot. */
export const SPECIALTY_REQUIRED_SKILLS = ["academics", "craft", "performance", "science"];

/** Disciplines a player can pick from (thin-blood alchemy handled separately). */
export const DISCIPLINE_KEYS = [
  "animalism", "auspex", "celerity", "dominate", "fortitude", "obfuscate",
  "potence", "presence", "protean", "sorcery", "oblivion"
];

/** Clan Disciplines. `null` = any (Caitiff); thin-blooded get alchemy only. */
export const CLANS = {
  banuhaqim: ["sorcery", "celerity", "obfuscate"],
  brujah: ["celerity", "potence", "presence"],
  gangrel: ["animalism", "fortitude", "protean"],
  hecata: ["auspex", "fortitude", "oblivion"],
  lasombra: ["dominate", "oblivion", "potence"],
  malkavian: ["auspex", "dominate", "obfuscate"],
  ministry: ["obfuscate", "presence", "protean"],
  nosferatu: ["animalism", "obfuscate", "potence"],
  ravnos: ["animalism", "obfuscate", "presence"],
  salubri: ["auspex", "dominate", "fortitude"],
  toreador: ["auspex", "celerity", "presence"],
  tremere: ["auspex", "dominate", "sorcery"],
  tzimisce: ["animalism", "dominate", "protean"],
  ventrue: ["dominate", "fortitude", "presence"],
  caitiff: null,
  thinblood: ["alchemy"]
};

/**
 * Age tiers (corebook "Sea of Time", EN p. 137 / PL s. 151): Blood Potency, Generations and what the age adds.
 * Childer of the 12th/13th Generation have Blood Potency 1 like neonates; thin-bloods (14th-16th) are always childer.
 * Ancillae add 2 dots of Advantages and 2 of Flaws and lose 1 Humanity.
 */
export const AGE_TIERS = {
  childe: { bloodPotency: 1, generations: ["13", "12"], xp: 0, advantages: 0, flaws: 0, humanity: 0 },
  neonate: { bloodPotency: 1, generations: ["13", "12"], xp: 15, advantages: 0, flaws: 0, humanity: 0 },
  ancilla: { bloodPotency: 2, generations: ["11", "10"], xp: 35, advantages: 2, flaws: 2, humanity: -1 }
};
export const THINBLOOD_GENERATIONS = ["14", "15", "16"];

/**
 * Core-book Predator Types.
 * disciplines: pick one, +1 dot.  specialties: pick one.
 * restrict: discipline -> clans allowed to take it.
 */
export const PREDATOR_TYPES = {
  alleycat: {
    disciplines: ["celerity", "potence"],
    specialties: [["intimidation", "Stickups"], ["brawl", "Grappling"]],
    humanity: -1, bloodPotency: 0
  },
  bagger: {
    disciplines: ["sorcery", "obfuscate"],
    restrict: { sorcery: ["tremere", "banuhaqim"] },
    specialties: [["larceny", "Lockpicking"], ["streetwise", "BlackMarket"]],
    humanity: 0, bloodPotency: 0
  },
  bloodleech: {
    disciplines: ["celerity", "protean"],
    specialties: [["brawl", "Kindred"], ["stealth", "AgainstKindred"]],
    humanity: -1, bloodPotency: 1
  },
  cleaver: {
    disciplines: ["dominate", "animalism"],
    specialties: [["persuasion", "Gaslighting"], ["subterfuge", "Coverups"]],
    humanity: 0, bloodPotency: 0
  },
  consensualist: {
    disciplines: ["auspex", "fortitude"],
    specialties: [["medicine", "Phlebotomy"], ["persuasion", "Vessels"]],
    humanity: 1, bloodPotency: 0
  },
  farmer: {
    disciplines: ["animalism", "protean"],
    specialties: [["animalken", "SpecificAnimal"], ["survival", "Hunting"]],
    humanity: 1, bloodPotency: 0
  },
  osiris: {
    disciplines: ["sorcery", "presence"],
    restrict: { sorcery: ["tremere", "banuhaqim"] },
    specialties: [["occult", "SpecificTradition"], ["performance", "SpecificEntertainment"]],
    humanity: 0, bloodPotency: 0
  },
  sandman: {
    disciplines: ["auspex", "obfuscate"],
    specialties: [["medicine", "Anesthetics"], ["stealth", "BreakIn"]],
    humanity: 0, bloodPotency: 0
  },
  scenequeen: {
    disciplines: ["dominate", "potence"],
    specialties: [["etiquette", "SpecificScene"], ["leadership", "SpecificScene"], ["streetwise", "SpecificScene"]],
    humanity: 0, bloodPotency: 0
  },
  siren: {
    disciplines: ["fortitude", "presence"],
    specialties: [["persuasion", "Seduction"], ["subterfuge", "Seduction"]],
    humanity: 0, bloodPotency: 0
  },
  // Cults of the Blood Gods (p. 150)
  extortionist: {
    disciplines: ["dominate", "potence"],
    specialties: [["intimidation", "Coercion"], ["larceny", "Security"]],
    humanity: 0, bloodPotency: 0
  },
  graverobber: {
    disciplines: ["fortitude", "oblivion"],
    specialties: [["occult", "GraveRituals"], ["medicine", "Cadavers"]],
    humanity: 0, bloodPotency: 0
  },
  // Players Guide (p. 108-109)
  grimreaper: {
    disciplines: ["auspex", "oblivion"],
    specialties: [["awareness", "Death"], ["larceny", "Forgery"]],
    humanity: 1, bloodPotency: 0
  },
  montero: {
    disciplines: ["dominate", "obfuscate"],
    specialties: [["leadership", "HuntingPack"], ["stealth", "Stakeout"]],
    humanity: -1, bloodPotency: 0
  },
  pursuer: {
    disciplines: ["animalism", "auspex"],
    specialties: [["investigation", "Profiling"], ["stealth", "Shadowing"]],
    humanity: -1, bloodPotency: 0
  },
  trapdoor: {
    disciplines: ["protean", "obfuscate"],
    specialties: [["persuasion", "Marketing"], ["stealth", "AmbushesTraps"]],
    humanity: 0, bloodPotency: 0
  },
  // Live from the Succubus Club (p. 26)
  roadsidekiller: {
    disciplines: ["fortitude", "protean"],
    specialties: [["survival", "TheRoad"], ["investigation", "VampireCant"]],
    humanity: 0, bloodPotency: 0
  },
  // In Memoriam (p. 17)
  tithecollector: {
    disciplines: ["dominate", "presence"],
    specialties: [["intimidation", "Kindred"], ["leadership", "Kindred"]],
    humanity: 0, bloodPotency: 0
  }
};

/** Free Discipline dots of a new vampire: one Discipline at 2, one at 1 (clan Disciplines; any for Caitiff). */
export const DISCIPLINE_SPREAD = { 2: 1, 1: 1 };

/**
 * Thin-blood Merits and Flaws (corebook EN p. 182-184): no dots, 1-3 Merits and the same number of Flaws.
 * Used when no item compendium is active; with one, the compendium's entries are offered instead.
 */
export const THINBLOOD_MERITS = ["alchemist", "anarchComrades", "camarillaContact", "catenatingBlood", "dayDrinker",
  "disciplineAffinity", "lifelike", "vampiricResilience"];
export const THINBLOOD_FLAWS = ["babyTeeth", "bestialTemper", "branded", "clanCurse", "deadFlesh", "mortalFrailty",
  "shunned", "vitaeDependency"];

export const BASE_HUMANITY = 7;
export const ADVANTAGE_DOTS = 7;
export const FLAW_DOTS = 2;
