import LOGGER from "./cpr-logger.js";

/**
 * CPR-C utilities that are used in sheets (Native DOM implementation for Foundry V13/V14)
 */
export default class CPRSheetUtils {
  /**
   * Dynamically adjusts the width of all elements with the specified class
   * within the provided HTML context so they match the widest element.
   *
   * @param {HTMLElement} html - The native HTMLElement context
   * @param {String} cssClass - The CSS selector to target
   */
  static setCssClassWidth(html, cssClass) {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;

    const typeTags = Array.from(root.querySelectorAll(cssClass));
    if (typeTags.length === 0) return;

    const clonedElements = typeTags.map((el) => {
      const clone = el.cloneNode(true);
      clone.style.position = "absolute";
      clone.style.visibility = "hidden";
      clone.style.display = "block";
      clone.style.width = "auto";
      document.body.appendChild(clone);
      return clone;
    });

    const maxWidth = Math.max(
      ...clonedElements.map((el) => el.getBoundingClientRect().width)
    );

    clonedElements.forEach((el) => el.remove());

    if (maxWidth > 0) {
      const rootFontSize = parseFloat(
        window.getComputedStyle(document.documentElement).fontSize
      );
      const maxWidthInRem = maxWidth / rootFontSize;

      typeTags.forEach((el) => {
        // eslint-disable-next-line no-param-reassign
        el.style.width = `${maxWidthInRem}rem`;
      });
    }
  }

  /**
   * Dynamically adjusts the font size of the input element to fit its contents.
   *
   * @param {HTMLElement} inputElement - The DOM input field
   */
  static adjustFontSizeToFit(inputElement) {
    const input = inputElement instanceof HTMLElement ? inputElement : inputElement?.[0];

    if (!input || !input.style) {
      LOGGER.warn(
        "adjustFontSizeToFit | CPRSheetUtils | No input element found or input element has no style property."
      );
      return;
    }

    const minFontSize = 0.5;
    const maxFontSize = 2;
    const step = 0.1;

    let fontSize = maxFontSize;
    input.style.fontSize = `${fontSize}rem`;

    while (fontSize > minFontSize && input.scrollWidth > input.clientWidth) {
      fontSize -= step;
      input.style.fontSize = `${fontSize}rem`;
    }

    if (input.scrollWidth > input.clientWidth) {
      input.style.fontSize = `${minFontSize}rem`;
    }
  }
}