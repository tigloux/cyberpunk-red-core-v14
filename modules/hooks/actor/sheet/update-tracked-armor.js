const updateTrackedArmor = () => {
  Hooks.on("updateItem", (doc, updateData) => {
    if (updateData?.system == null) return;

    if (doc.type === "armor" && doc.system.isTracked) {
      const actor = doc.actor ?? doc.parent;
      if (!actor) return;

      if ("headLocation" in updateData.system) {
        actor.updateTrackedArmor("head", doc._id);
      }
      if ("bodyLocation" in updateData.system) {
        actor.updateTrackedArmor("body", doc._id);
      }
      if ("shieldHitPoints" in updateData.system) {
        actor.updateTrackedArmor("shield", doc._id);
      }
    }
  });
};

export default updateTrackedArmor;