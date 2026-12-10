// Actors
import CPRActor from "./actor/cpr-actor.js";
import CPRBlackIceActor from "./actor/cpr-black-ice.js";
import CPRCharacterActor from "./actor/cpr-character.js";
import CPRContainerActor from "./actor/cpr-container.js";
import CPRDemonActor from "./actor/cpr-demon.js";
import CPRMookActor from "./actor/cpr-mook.js";
import CPRVehicleActor from "./actor/cpr-vehicle.js";
import CPRItem from "./item/cpr-item.js";

// Items
import CPRAmmoItem from "./item/types/cpr-ammo.js";
import CPRArmorItem from "./item/types/cpr-armor.js";
import CPRClothingItem from "./item/types/cpr-clothing.js";
import CPRCyberdeckItem from "./item/types/cpr-cyberdeck.js";
import CPRCyberwareItem from "./item/types/cpr-cyberware.js";
import CPRDrugItem from "./item/types/cpr-drug.js";
import CPRGearItem from "./item/types/cpr-gear.js";
import CPRCriticalInjuryItem from "./item/types/cpr-injury.js";
import CPRNetArchItem from "./item/types/cpr-netarch.js";
import CPRProgramItem from "./item/types/cpr-program.js";
import CPRRoleItem from "./item/types/cpr-role.js";
import CPRSkillItem from "./item/types/cpr-skill.js";
import CPRUpgradeItem from "./item/types/cpr-upgrade.js";
import CPRVehicleItem from "./item/types/cpr-vehicle.js";
import CPRWeaponItem from "./item/types/cpr-weapon.js";

// Utilities
import { validateOverride } from "./system/overrides.js";

function factory(entities, baseClass) {
  return new Proxy(baseClass, {
    construct: (target, args) => {
      const [data, options] = args;
      const constructor = entities[data?.type];
      if (!constructor) {
        throw new Error(`Unsupported Entity type for create(): ${data?.type}`);
      }

      // Override the validate() function to suppress validation if migration is happening.
      constructor.prototype.validate = validateOverride;
      return new constructor(data, options);
    },
    get: (target, prop) => {
      switch (prop) {
        case "create":
          return (data, options) => {
            if (Array.isArray(data)) {
              return baseClass.create(data, options);
            }
            const constructor = entities[data?.type];
            if (!constructor) {
              throw new Error(
                `Unsupported Entity type for create(): ${data?.type}`
              );
            }
            return constructor.create(data, options);
          };
        case Symbol.hasInstance:
          return (instance) => {
            const constr = entities[instance?.type];
            if (!constr) {
              return false;
            }
            return instance instanceof constr;
          };
        default:
          return baseClass[prop];
      }
    },
  });
}

const actorTypes = {};
actorTypes.blackIce = CPRBlackIceActor;
actorTypes.character = CPRCharacterActor;
actorTypes.container = CPRContainerActor;
actorTypes.demon = CPRDemonActor;
actorTypes.mook = CPRMookActor;
actorTypes.vehicle = CPRVehicleActor;
// Alias temporaire pour charger et migrer les anciens acteurs du module externe
actorTypes["cyberpunk-red-vehicles.vehicle"] = CPRVehicleActor;
export const actorConstructor = factory(actorTypes, CPRActor);

const itemTypes = {};
itemTypes.ammo = CPRAmmoItem;
itemTypes.armor = CPRArmorItem;
itemTypes.clothing = CPRClothingItem;
itemTypes.criticalInjury = CPRCriticalInjuryItem;
itemTypes.cyberdeck = CPRCyberdeckItem;
itemTypes.cyberware = CPRCyberwareItem;
itemTypes.drug = CPRDrugItem;
itemTypes.gear = CPRGearItem;
itemTypes.itemUpgrade = CPRUpgradeItem;
itemTypes.netarch = CPRNetArchItem;
itemTypes.program = CPRProgramItem;
itemTypes.role = CPRRoleItem;
itemTypes.skill = CPRSkillItem;
itemTypes.vehicle = CPRVehicleItem;
itemTypes.weapon = CPRWeaponItem;
export const itemConstructor = factory(itemTypes, CPRItem);