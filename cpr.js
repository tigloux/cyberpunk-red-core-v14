/* eslint-disable max-len */
// Object imports
import CPRActor from "./modules/actor/cpr-actor.js";
import overrideRulerFunctions, { validateOverride } from "./modules/system/overrides.js";

import CPRActiveEffect from "./modules/cpr-active-effect.js";
import CPRActiveEffectSheet from "./modules/cpr-active-effect-sheet.js";
import { actorConstructor, itemConstructor } from "./modules/entity-factory.js";
import CPRBlackIceActorSheet from "./modules/actor/sheet/cpr-black-ice-sheet.js";
import CPRCharacterActorSheet from "./modules/actor/sheet/cpr-character-sheet.js";
import CPRContainerActorSheet from "./modules/actor/sheet/cpr-container-sheet.js";
import CPRDemonActorSheet from "./modules/actor/sheet/cpr-demon-sheet.js";
import CPRMookActorSheet from "./modules/actor/sheet/cpr-mook-sheet.js";
import CPRVehicleActorSheet from "./modules/actor/sheet/cpr-vehicle-sheet.js";
import CPRCombat from "./modules/combat/cpr-combat.js";
import CPRCombatant from "./modules/combat/cpr-combatant.js";

import CPRItemSheet from "./modules/item/sheet/cpr-item-sheet.js";
import LOGGER from "./modules/utils/cpr-logger.js";
import CPRMacro from "./modules/utils/cpr-macros.js";
import SystemUtils from "./modules/utils/cpr-systemUtils.js";
import MigrationRunner from "./modules/system/migrate/migration.js";
import MigrationApp from "./modules/system/migrate/migration-app.js";

// Function imports
import registerHooks from "./modules/system/hooks.js";
import preloadHandlebarsTemplates from "./modules/system/preload-templates.js";
import registerHandlebarsHelpers from "./modules/system/register-helpers.js";
import initalizeAPI from "./modules/api/initialize.js";

// System settings
import registerSystemSettings from "./modules/system/settings.js";

// Actor Data Models:
import BlackIceDataModel from "./modules/datamodels/actor/blackIce-datamodel.js";
import CharacterDataModel from "./modules/datamodels/actor/character-datamodel.js";
import ContainerDataModel from "./modules/datamodels/actor/container-datamodel.js";
import DemonDataModel from "./modules/datamodels/actor/demon-datamodel.js";
import MookDataModel from "./modules/datamodels/actor/mook-datamodel.js";
import VehicleActorDataModel from "./modules/datamodels/actor/vehicle-actor-datamodel.js";

// Item Data Models:
import AmmoDataModel from "./modules/datamodels/item/ammo-datamodel.js";
import ArmorDataModel from "./modules/datamodels/item/armor-datamodel.js";
import ClothingDataModel from "./modules/datamodels/item/clothing-datamodel.js";
import CriticalInjuryDataModel from "./modules/datamodels/item/criticalInjury-datamodel.js";
import CyberdeckDataModel from "./modules/datamodels/item/cyberdeck-datamodel.js";
import CyberwareDataModel from "./modules/datamodels/item/cyberware-datamodel.js";
import DrugDataModel from "./modules/datamodels/item/drug-datamodel.js";
import GearDataModel from "./modules/datamodels/item/gear-datamodel.js";
import ItemUpgradeDataModel from "./modules/datamodels/item/itemUpgrade-datamodel.js";
import NetArchDataModel from "./modules/datamodels/item/netarch-datamodel.js";
import ProgramDataModel from "./modules/datamodels/item/program-datamodel.js";
import RoleDataModel from "./modules/datamodels/item/role-datamodel.js";
import SkillDataModel from "./modules/datamodels/item/skill-datamodel.js";
import VehicleDataModel from "./modules/datamodels/item/vehicle-datamodel.js";
import WeaponDataModel from "./modules/datamodels/item/weapon-datamodel.js";
import MigrationError from "./modules/system/migrate/migration-error.js";

async function persistMigratedVehicles() {
  const FLAG_KEY = "_migratedFromVehiclesModule";

  // 1. Acteurs du monde
  const legacyWorldVehicles = game.actors.filter((a) =>
    a.getFlag(game.system.id, FLAG_KEY)
  );
  for (const actor of legacyWorldVehicles) {
    const data = actor.toObject();
    delete data.flags?.[game.system.id]?.[FLAG_KEY];
    delete data.flags?.["cyberpunk-red-vehicles"];
    await actor.delete();
    await Actor.create(data, { keepId: true });
  }

  // 2. Compendiums Actor du monde (non verrouillés)
  let packCount = 0;
  for (const pack of game.packs) {
    if (
      pack.metadata.packageType !== "world" ||
      pack.metadata.type !== "Actor" ||
      pack.locked
    ) {
      continue;
    }
    const docs = await pack.getDocuments();
    for (const actor of docs) {
      if (!actor.getFlag(game.system.id, FLAG_KEY)) continue;
      const data = actor.toObject();
      delete data.flags?.[game.system.id]?.[FLAG_KEY];
      delete data.flags?.["cyberpunk-red-vehicles"];
      await actor.delete();
      await Actor.create(data, { keepId: true, pack: pack.collection });
      packCount += 1;
    }
  }

  // 3. Assurer la migration interne des états d'installation d'améliorations
  for (const vehicle of game.actors.filter((a) => a.type === "vehicle")) {
    if (typeof vehicle.ensureVehicleUpgradeInstallStateMigration === "function") {
      await vehicle.ensureVehicleUpgradeInstallStateMigration();
    }
  }

  // 4. Désactivation automatique de l'ancien module s'il est encore actif
  if (game.modules.get("cyberpunk-red-vehicles")?.active) {
    const modConfig = foundry.utils.deepClone(
      game.settings.get("core", "moduleConfiguration")
    );
    modConfig["cyberpunk-red-vehicles"] = false;
    await game.settings.set("core", "moduleConfiguration", modConfig);
  }

  const total = legacyWorldVehicles.length + packCount;
  if (total > 0) {
    ui.notifications.info(
      `${total} véhicule(s) migré(s) définitivement vers le système cyberpunk-red-core.`
    );
  }
}

Hooks.once("init", async () => {
  LOGGER.log("THANK YOU TO EVERYONE WHO HELPED!!!!");
  LOGGER.credits();

  // Register system settings synchronously first, before any async calls
  registerSystemSettings();

  const { Actors, Items } = foundry.documents.collections;
  const { DocumentSheetConfig } = foundry.applications.apps;

  // Removes "Default Actor Sheet" option from sheet style selection
  Actors.unregisterSheet("core", foundry.appv1.sheets.ActorSheet);

  // Register Actor Sheet Application Classes
  Actors.registerSheet(game.system.id, CPRCharacterActorSheet, {
    label: SystemUtils.Localize("CPR.sheets.characterSheet"),
    types: ["character"],
    makeDefault: true,
  });
  Actors.registerSheet(game.system.id, CPRCharacterActorSheet, {
    label: SystemUtils.Localize("CPR.sheets.characterSheet"),
    types: ["mook"],
  });
  Actors.registerSheet(game.system.id, CPRMookActorSheet, {
    label: SystemUtils.Localize("CPR.sheets.mookSheet"),
    types: ["mook"],
    makeDefault: true,
  });
  Actors.registerSheet(game.system.id, CPRMookActorSheet, {
    label: SystemUtils.Localize("CPR.sheets.mookSheet"),
    types: ["character"],
  });
  Actors.registerSheet(game.system.id, CPRBlackIceActorSheet, {
    label: SystemUtils.Localize("CPR.sheets.blackiceSheet"),
    types: ["blackIce"],
    makeDefault: true,
  });
  Actors.registerSheet(game.system.id, CPRContainerActorSheet, {
    label: SystemUtils.Localize("CPR.sheets.containerSheet"),
    types: ["container"],
    makeDefault: true,
  });
  Actors.registerSheet(game.system.id, CPRDemonActorSheet, {
    label: SystemUtils.Localize("CPR.sheets.demonSheet"),
    types: ["demon"],
    makeDefault: true,
  });
  Actors.registerSheet(game.system.id, CPRVehicleActorSheet, {
    label: SystemUtils.Localize("CPRVEHICLES.SheetLabel"),
    types: ["vehicle"],
    makeDefault: true,
  });

  // Register Item Sheet Application Classes
  Items.unregisterSheet("core", foundry.appv1.sheets.ItemSheet);
  Items.registerSheet(game.system.id, CPRItemSheet, {
    types: [
      "ammo",
      "armor",
      "clothing",
      "criticalInjury",
      "cyberdeck",
      "cyberware",
      "drug",
      "gear",
      "itemUpgrade",
      "netarch",
      "program",
      "role",
      "skill",
      "vehicle",
      "weapon",
    ],
    makeDefault: true,
  });

  game.cpr = {
    apps: {
      CPRActiveEffectSheet,
      CPRBlackIceActorSheet,
      CPRCharacterActorSheet,
      CPRContainerActorSheet,
      CPRDemonActorSheet,
      CPRMookActorSheet,
      CPRVehicleActorSheet,
      CPRItemSheet,
    },
    macro: CPRMacro,
    api: initalizeAPI(),
  };

  // Assign document classes to CONFIG
  CONFIG.ActiveEffect.documentClass = CPRActiveEffect;
  DocumentSheetConfig.unregisterSheet(
    CONFIG.ActiveEffect.documentClass,
    "core",
    foundry.applications.sheets.ActiveEffectConfig
  );
  DocumentSheetConfig.registerSheet(
    CONFIG.ActiveEffect.documentClass,
    game.system.id,
    CPRActiveEffectSheet,
    { makeDefault: true }
  );
  CPRActor.prototype.validate = validateOverride;
  CONFIG.Actor.documentClass = actorConstructor;
  CONFIG.Combat.documentClass = CPRCombat;
  CONFIG.Item.documentClass = itemConstructor;
  CONFIG.Combatant.documentClass = CPRCombatant;

  // Register Actor data models.
  Object.assign(CONFIG.Actor.dataModels, {
    blackIce: BlackIceDataModel,
    character: CharacterDataModel,
    container: ContainerDataModel,
    demon: DemonDataModel,
    mook: MookDataModel,
    vehicle: VehicleActorDataModel,
  });

  // Register Item data models.
  Object.assign(CONFIG.Item.dataModels, {
    ammo: AmmoDataModel,
    armor: ArmorDataModel,
    clothing: ClothingDataModel,
    criticalInjury: CriticalInjuryDataModel,
    cyberdeck: CyberdeckDataModel,
    cyberware: CyberwareDataModel,
    drug: DrugDataModel,
    gear: GearDataModel,
    itemUpgrade: ItemUpgradeDataModel,
    netarch: NetArchDataModel,
    program: ProgramDataModel,
    role: RoleDataModel,
    skill: SkillDataModel,
    vehicle: VehicleDataModel,
    weapon: WeaponDataModel,
  });

  // Make System fonts available to Foundry
  CONFIG.fontDefinitions.Jost = {
    editor: true,
    fonts: [
      { urls: [`systems/${game.system.id}/fonts/Jost-100.ttf`], weight: 100 },
      { urls: [`systems/${game.system.id}/fonts/Jost-200.ttf`], weight: 200 },
      { urls: [`systems/${game.system.id}/fonts/Jost-300.ttf`], weight: 300 },
      { urls: [`systems/${game.system.id}/fonts/Jost-400.ttf`], weight: 400 },
      { urls: [`systems/${game.system.id}/fonts/Jost-500.ttf`], weight: 500 },
      { urls: [`systems/${game.system.id}/fonts/Jost-600.ttf`], weight: 600 },
      { urls: [`systems/${game.system.id}/fonts/Jost-700.ttf`], weight: 700 },
      { urls: [`systems/${game.system.id}/fonts/Jost-800.ttf`], weight: 800 },
      { urls: [`systems/${game.system.id}/fonts/Jost-900.ttf`], weight: 900 },
      { urls: [`systems/${game.system.id}/fonts/Jost-100-italic.ttf`], weight: 100, style: "italic" },
      { urls: [`systems/${game.system.id}/fonts/Jost-200-italic.ttf`], weight: 200, style: "italic" },
      { urls: [`systems/${game.system.id}/fonts/Jost-300-italic.ttf`], weight: 300, style: "italic" },
      { urls: [`systems/${game.system.id}/fonts/Jost-400-italic.ttf`], weight: 400, style: "italic" },
      { urls: [`systems/${game.system.id}/fonts/Jost-500-italic.ttf`], weight: 500, style: "italic" },
      { urls: [`systems/${game.system.id}/fonts/Jost-600-italic.ttf`], weight: 600, style: "italic" },
      { urls: [`systems/${game.system.id}/fonts/Jost-700-italic.ttf`], weight: 700, style: "italic" },
      { urls: [`systems/${game.system.id}/fonts/Jost-800-italic.ttf`], weight: 800, style: "italic" },
      { urls: [`systems/${game.system.id}/fonts/Jost-900-italic.ttf`], weight: 900, style: "italic" },
    ],
  };

  CONFIG.fontDefinitions.Tektur = {
    editor: true,
    fonts: [
      { urls: [`systems/${game.system.id}/fonts/Tektur-Regular.ttf`], weight: 400 },
    ],
  };

  await preloadHandlebarsTemplates();
  registerHandlebarsHelpers();
  overrideRulerFunctions();

  // This MUST occur after templates, helpers, and system settings are loaded or registered.
  MigrationRunner.instantiate();
});

/**
 * Neutralise le Proxy de l'ancien module cyberpunk-red-vehicles avant le chargement des acteurs.
 */
Hooks.once("setup", () => {
  if (game.modules.get("cyberpunk-red-vehicles")?.active) {
    CONFIG.Actor.documentClass = actorConstructor;
  }
});

/**
 * Perform a system migration if we are using a newer data model,
 * then persist any vehicles migrated from cyberpunk-red-vehicles.
 */
Hooks.once("ready", async () => {
  if (!game.user.isGM) return;
  const { settings } = game;

  if (settings.get(game.system.id, "justMigrated")) {
    MigrationApp.showChangelog();
    settings.set(game.system.id, "justMigrated", false);
  }

  const MR = game.cpr.MigrationRunner;
  if (MR.needsMigration) {
    let migrationSuccess = false;
    try {
      migrationSuccess = await MR.migrateWorld();
    } catch (error) {
      MR.error = new MigrationError(
        {},
        `Error occurred outside of migration scripts: '${error.message}'`,
        { cause: error, type: "NonMigrationScriptError" }
      );
      await MR.app.setCurrentPhase("error");
      LOGGER.error(error);
      await MR.app.setCurrentPhase("end");
    }

    if (migrationSuccess) {
      await settings.set(
        game.system.id,
        "dataModelVersion",
        MR.newDataModelVersion
      );
    }
    if (game.system.version !== settings.get(game.system.id, "systemVersion")) {
      await settings.set(game.system.id, "systemVersion", game.system.version);
    }
  }

  await persistMigratedVehicles();
});

registerHooks();