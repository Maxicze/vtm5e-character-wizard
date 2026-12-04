# Maxicze's VtM5e Character Creation Wizard

A Foundry VTT module for the **World of Darkness 5e** system (`wod5e`). It adds a
**Character Creation Wizard** button to empty Vampire character sheets. The wizard walks
the player through the basic V5 core-book creation steps, then fills in the sheet.

Languages: English, Polski (it follows the Foundry client language).

## Steps

1. Concept: name, concept, Ambition, Desire, Sire
2. Clan & age: Childe, Neonate or Ancilla. Sets Generation and Blood Potency. Shows the clan's Bane and Compulsion.
3. Attributes: one at 4, three at 3, four at 2, one at 1 (counted as you go)
4. Skills: Jack of all trades, Balanced or Specialist
5. Specialties: one for each of Academics, Craft, Performance and Science that has dots, plus one free
6. Disciplines: two clan Disciplines at 2 and 1 dots. Caitiff pick any. Thin-bloods get Alchemy 1.
7. Predator Type: the 10 core-book types, or **Other** to enter one from another book (or your own): its name, Discipline, specialty and Humanity / Blood Potency change. Adds a Discipline dot and a specialty, and applies the Humanity and Blood Potency changes.
8. Powers: one power per Discipline dot, plus a level 1 ritual with Blood Sorcery. Needs an item compendium (see below); otherwise powers are picked on the sheet.
9. Advantages: 7 dots of Merits and Backgrounds, 2 dots of Flaws. Predator extras don't count toward these.
10. Convictions & Touchstones
11. Summary, then write to the sheet

What gets written to the actor:
- Attributes and Skills
- Specialties, as skill bonuses
- Disciplines
- Humanity, Blood Potency and Generation
- Health = Stamina + 3, and Willpower = Composure + Resolve
- Concept, Ambition, Desire and Sire
- Touchstones
- A `clan` item and a `predatorType` item
- `feature` items for Merits, Backgrounds and Flaws

## Item compendium (optional)

The wizard works on its own. If a Vampire 5e item compendium module is also active in the world, the wizard uses it:

- a bilingual PL + EN compendium with id `maxicze-vtm5e-zasoby` (preferred; a private, offline module — not published). Polish clients get its `pl-*` packs, everyone else its `en-*` packs
- older single-language modules, if a world still has one: `wampir-5e-kompendium-pl`, `vampire-the-masquerade-5e-compendium`

The wizard only detects these; it does not ship or download any compendium content.

With a compendium active:
- the clan and Predator Type steps show the full text from the compendium;
- the Powers step lets you pick Discipline powers, rituals and alchemy formulas, with their descriptions;
- the Advantages step suggests compendium Merits, Backgrounds and Flaws as you type, and fills in their type and dots;
- on finish, the clan, Predator Type, powers and matching Advantages are copied from the compendium with their full descriptions, linked back to it.

Anything the compendium doesn't have (for example clans or Disciplines it doesn't cover) falls back to the plain entries.
To ignore an installed compendium, turn off **Use item compendium** in the module settings.

## Install

In Foundry: **Add-on Modules → Install Module**, paste this into *Manifest URL* and click Install:

```
https://github.com/Maxicze/vtm5e-character-wizard/releases/latest/download/module.json
```

Or download `vtm5e-character-wizard.zip` from the [latest release](https://github.com/Maxicze/vtm5e-character-wizard/releases/latest)
and unzip it into `Data/modules/vtm5e-character-wizard/`.

## Install (development)

Foundry requires the module folder name to match the id `vtm5e-character-wizard`.
Link this repo into your Foundry data folder (run PowerShell as admin, adjust the path):

```powershell
New-Item -ItemType SymbolicLink -Path "$env:LOCALAPPDATA\FoundryVTT\Data\modules\vtm5e-character-wizard" -Target "B:\Claude\FoundryVVt"
```

Then enable the module in your world.

## Settings

- **Strict rules check** (world): blocks moving to the next step until that step follows the rules. Turn it off for house rules.
- **Always show wizard button** (client): shows the button on non-empty sheets too.
- **Use item compendium** (world): use an active item compendium as described above. On by default.

## Macro

```js
game.modules.get("vtm5e-character-wizard").api.open(game.user.character);
```

## Notes

Rule text in the wizard is a short paraphrase and does not replace the rulebook.
Vampire: The Masquerade is a trademark of Paradox Interactive. This is an unofficial fan module.
