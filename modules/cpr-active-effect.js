import CPRActor from "./actor/cpr-actor.js";

/**
 * Extend the base ActiveEffect class to implement system-specific logic.
 * @extends {foundry.documents.ActiveEffect}
 */
export default class CPRActiveEffect extends foundry.documents.ActiveEffect {
  /** @inheritdoc */
  prepareBaseData() {
    super.prepareBaseData();
    this.system.isSuppressed ??= false;
  }

  /**
   * Expose CPR suppression state to Foundry V14's native ActiveEffect#active getter.
   *
   * @override
   * @returns {boolean}
   */
  get isSuppressed() {
    return Boolean(this.system?.isSuppressed);
  }

  /**
   * Convenience getter for retrieving how an effect is "used", this is actually stored
   * on the item providing the effect.
   */
  get usage() {
    const item = this.parent;
    if (!item) return null;
    return item.system.usage;
  }

  /**
   * Set the key category for a mod
   *
   * @param {Number} num - the index of the mod in the changes array
   * @param {String} category - the key category value to set
   */
  async setModKeyCategory(num, category) {
    await this.setFlag(game.system.id, `changes.cats.${num}`, category);
  }

  /**
   * Check if this effect is suppressed before applying a change (Foundry V14 static API).
   *
   * @override
   * @param {Actor|Item|TokenDocument} targetDoc - The Document to which this effect is applied
   * @param {object} change - The change data being applied
   * @param {object} [options] - Additional options for change application
   * @returns {Record<string, unknown>} Empty object if suppressed, super.applyChange() otherwise
   */
  static applyChange(targetDoc, change, options = {}) {
    if (change.effect?.isSuppressed || change.effect?.system?.isSuppressed) {
      return {};
    }
    return super.applyChange(targetDoc, change, options);
  }

  /**
   * Determine if this effect is suppressed because of some game mechanic, like the item is not equipped.
   */
  determineSuppression() {
    this.system.isSuppressed = false;
    if (this.disabled) return;
    const doc = this.parent;
    if (!doc) return; // happens on item delete
    if (doc instanceof CPRActor) return; // we never suppress actor effects
    this.system.isSuppressed = doc.areEffectsSuppressed();
  }
}