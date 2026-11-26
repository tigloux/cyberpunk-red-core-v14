/**
 * CPR-C utilities that are used for Text manipulation.
 */
export default class CPRTextUtils {
  /**
   * Strip out html markup from a string using native DOM parsing.
   *
   * @static
   * @param {String} html - the html string to convert into plain text
   * @returns {Handlebars.SafeString}
   */
  static stripHTML(html) {
    const div = document.createElement("div");
    div.innerHTML = html ?? "";
    return new Handlebars.SafeString(div.textContent ?? "");
  }

  /**
   * Sanitize a string with EnrichedText and HTML.
   *
   * @param {string} str - The enriched text to be sanitized.
   * @returns {string} The sanitized text with HTML tags removed and @UUID references replaced.
   */
  static sanitizeEnrichedText(str) {
    if (typeof str !== "string") {
      return "";
    }

    // Strip any UUID references from the string
    const uuidRegex = /@UUID\[[^\]]+\]{([^}]+)}/g;
    const strippedUuids = str.replace(
      uuidRegex,
      (match, capturedText) => capturedText
    );
    // Then strip any HTML
    const sanitizedText = this.stripHTML(strippedUuids).toString();

    return sanitizedText;
  }

  /**
   * Title case string values.
   *
   * @param {string} str - The text to be title cased.
   * @returns {string} The text with the correct title casing.
   */
  static toTitleCase(str) {
    return str.toLowerCase().replace(/\b\w/g, (s) => s.toUpperCase());
  }
}