const CloseUnlinkedSheetOnDelete = () => {
  /**
   * When deleting an unlinked token while the sheet is open, close any associated
   * ApplicationV2 sheets to prevent orphaned data errors.
   *
   * @public
   * @memberof hookEvents
   * @param {TokenDocument} tokenDocument - The token document being deleted
   */
  Hooks.on("deleteToken", (tokenDocument) => {
    if (tokenDocument.actorLink) return;

    const tokenId = tokenDocument.id;
    const actorId = tokenDocument.actor?.id;

    // Close the synthetic actor's sheet directly if rendered
    if (tokenDocument.actor?.sheet?.rendered) {
      tokenDocument.actor.sheet.close();
    }

    // Also check all rendered ApplicationV2 instances referencing this unlinked token
    for (const app of foundry.applications.instances.values()) {
      if (
        app.token?.id === tokenId ||
        (actorId && app.document?.id === actorId && app.token?.id === tokenId)
      ) {
        app.close();
      }
    }
  });
};

export default CloseUnlinkedSheetOnDelete;