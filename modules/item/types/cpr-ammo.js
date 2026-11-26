import CPRItem from "../cpr-item.js";

/**
 * Extend the base CPRItem object with things specific to ammunition.
 * @extends {CPRItem}
 */
export default class CPRAmmoItem extends CPRItem {
  /**
   * Modify the amount of ammo an Item object is tracking.
   * @param {*} actionAttributes - data passed in from the event
   */
  async _ammoAction(actionAttributes) {
    const actionData = actionAttributes["data-action"].nodeValue;
    const ammoAmount = actionAttributes["data-amount"].nodeValue;
    switch (actionData) {
      case "ammo-decrement":
        return this._ammoDecrement(ammoAmount);
      case "ammo-increment":
        return this._ammoIncrement(ammoAmount);
      default:
        return null;
    }
  }

  /**
   * Decrease ammo amount without going below 0.
   *
   * @param {Number} changeAmount - how much to decrease by
   * @returns {Promise|null}
   */
  async _ammoDecrement(changeAmount) {
    const currentValue = this.system.amount;
    const newValue = Math.max(0, Number(currentValue) - Number(changeAmount));
    if (this.actor) {
      return this.actor.updateEmbeddedDocuments("Item", [
        { _id: this.id, "system.amount": newValue },
      ]);
    }
    return this.update({ "system.amount": newValue });
  }

  /**
   * Increase the amount of ammo carried.
   *
   * @param {Number} changeAmount - how much to increase by
   * @returns {Promise|null}
   */
  async _ammoIncrement(changeAmount) {
    const currentValue = this.system.amount;
    const newValue = Number(currentValue) + Number(changeAmount);
    if (this.actor) {
      return this.actor.updateEmbeddedDocuments("Item", [
        { _id: this.id, "system.amount": newValue },
      ]);
    }
    return this.update({ "system.amount": newValue });
  }
}