const SyncTrackedArmor = () => {
  /**
   * If the corresponding token for the actor is displaying a resource bar for
   * armor SP, update it to use newly equipped armor items when the equipment
   * changes.
   *
   * @public
   * @memberof hookEvents
   * @param {CPRCharacterActor} doc - The Actor document being updated
   * @param {object} updatedData - The changed data object provided to the update request
   */
  Hooks.on("preUpdateActor", async (doc, updatedData, options) => {
    if (options?.cprAblationUpdate) return;
    if (updatedData.system?.externalData) {
      Object.keys(updatedData.system.externalData).forEach((itemType) => {
        if (!updatedData.system.externalData[itemType].id) {
          const itemId = doc.system.externalData[itemType].id;
          const item = doc.getOwnedItem(itemId);
          const currentValue = updatedData.system.externalData[itemType].value;
          if (item) {
            switch (item.type) {
              case "armor": {
                if (itemType === "currentArmorBody") {
                  const armorList = doc.getEquippedArmors("body");
                  const updateList = [];
                  const diff =
                    item.system.bodyLocation.sp -
                    item.system.bodyLocation.ablation -
                    currentValue;
                  armorList.forEach((a) => {
                    let ablation = a.system.bodyLocation.ablation;
                    if (diff > 0) {
                      ablation = Math.min(
                        ablation + diff,
                        a.system.bodyLocation.sp
                      );
                    }
                    if (diff < 0 && item._id === a._id) {
                      ablation = Math.max(ablation + diff, 0);
                    }
                    updateList.push({
                      _id: a.id,
                      "system.bodyLocation.ablation": ablation,
                    });
                  });
                  doc.updateEmbeddedDocuments("Item", updateList);
                }
                if (itemType === "currentArmorHead") {
                  const armorList = doc.getEquippedArmors("head");
                  const updateList = [];
                  const diff =
                    item.system.headLocation.sp -
                    item.system.headLocation.ablation -
                    currentValue;
                  armorList.forEach((a) => {
                    let ablation = a.system.headLocation.ablation;
                    if (diff > 0) {
                      ablation = Math.min(
                        ablation + diff,
                        a.system.headLocation.sp
                      );
                    }
                    if (diff < 0 && item._id === a._id) {
                      ablation = Math.max(ablation + diff, 0);
                    }
                    updateList.push({
                      _id: a.id,
                      "system.headLocation.ablation": ablation,
                    });
                  });
                  doc.updateEmbeddedDocuments("Item", updateList);
                }
                if (itemType === "currentArmorShield") {
                  if (currentValue !== undefined) {
                    doc.updateEmbeddedDocuments("Item", [
                      {
                        _id: item.id,
                        "system.shieldHitPoints.value": currentValue,
                      },
                    ]);
                  }
                }
                break;
              }
              default:
                break;
            }
          }
        }
      });
    }
  });
};

export default SyncTrackedArmor;