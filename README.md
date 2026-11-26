# VtM5e Character Creation Wizard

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
7. Predator Type: the 10 core-book types. Adds a Discipline dot and a specialty, and applies the Humanity and Blood Potency changes.
8. Advantages: 7 dots of Merits and Backgrounds, 2 dots of Flaws. Predator extras don't count toward these.
9. Convictions & Touchstones
10. Summary, then write to the sheet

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

Discipline **powers** are still picked on the sheet afterwards.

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

## Macro

```js
game.modules.get("vtm5e-character-wizard").api.open(game.user.character);
```

## Notes

Rule text in the wizard is a short paraphrase and does not replace the rulebook.
Vampire: The Masquerade is a trademark of Paradox Interactive. This is an unofficial fan module.
