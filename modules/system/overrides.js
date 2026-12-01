/**
 * Compute the Cyberpunk RED DV string for a given token and distance.
 * @param {Token} token
 * @param {number} distance
 * @returns {string|null}
 */
function getDvLabelForToken(token, distance) {
  if (!token) {
    return `DV: ${game.i18n.localize("CPR.messages.warningRulerNoToken")}`;
  }
  const DvTable = token.document.getFlag(game.system.id, "cprDvTable");
  if (!DvTable || typeof DvTable !== "object") return null;

  const displayTable = DvTable.name.replace(/^DV /, "");
  const table = DvTable.table;
  if (typeof table !== "object" || Object.keys(table).length === 0) return null;

  let DV = 0;
  for (const range of Object.keys(table)) {
    const [start, end] = range.split("_");
    if (
      parseInt(distance, 10) >= parseInt(start, 10) &&
      parseInt(distance, 10) <= parseInt(end, 10)
    ) {
      DV = table[range];
    }
  }
  return DV > 0 ? `DV: ${DV} (${displayTable})` : null;
}

/**
 * Resolve the active token for the standalone Ruler tool.
 * @returns {Token|null}
 */
function getTokenForRuler() {
  let token = canvas.tokens.controlled[0];
  if (!token) {
    const ownedTokens = canvas.tokens.ownedTokens.filter(
      (t) =>
        t.actor?.constructor.name === "CPRCharacterActor" ||
        t.actor?.constructor.name === "CPRMookActor"
    );
    token = ownedTokens.length === 1 ? ownedTokens[0] : null;
  }
  return token;
}

/**
 * Custom TokenRuler for Foundry V13/V14 displaying Cyberpunk RED ranged DV along movement waypoints.
 */
class CPRTokenRuler extends foundry.canvas.placeables.tokens.TokenRuler {
  /** @inheritdoc */
  _getWaypointLabelContext(waypoint, state) {
    const context = super._getWaypointLabelContext(waypoint, state);
    if (!context) return context;
    const distance = waypoint.measurement?.distance ?? 0;
    const dvText = getDvLabelForToken(this.token, distance);
    if (dvText) {
      context.units = context.units ? `${context.units} | ${dvText}` : dvText;
    }
    return context;
  }
}

export default function overrideRulerFunctions() {
  // Register the native V13/V14 TokenRuler subclass
  CONFIG.Token.rulerClass = CPRTokenRuler;

  // Support the standalone measurement Ruler tool (foundry.canvas.interaction.Ruler)
  const BaseRuler =
    CONFIG.Canvas?.rulerClass ?? foundry.canvas.interaction.Ruler;
  if (BaseRuler?.prototype?._getWaypointLabelContext) {
    const originalGetWaypointLabelContext =
      BaseRuler.prototype._getWaypointLabelContext;
    BaseRuler.prototype._getWaypointLabelContext = function _getWaypointLabelContext(
      waypoint,
      state
    ) {
      const context = originalGetWaypointLabelContext.call(
        this,
        waypoint,
        state
      );
      if (!context || !this.user?.isSelf) return context;

      const token = getTokenForRuler();
      const distance = waypoint.measurement?.distance ?? 0;
      const dvText = getDvLabelForToken(token, distance);
      if (dvText) {
        context.units = context.units ? `${context.units} | ${dvText}` : dvText;
      }
      return context;
    };
  }
}

const foundryValidate = foundry.abstract.DataModel.prototype.validate;
/**
 * Override for the validate function of Foundry's DataModel.
 * If migration is running, always return true.
 * Otherwise, call the original validate function.
 * @param {object} options
 * @returns {boolean} - The result of the validation.
 */
export function validateOverride(options) {
  if (game.cpr?.MigrationRunner?.needsMigration) return true;
  return foundryValidate.call(this, options);
}