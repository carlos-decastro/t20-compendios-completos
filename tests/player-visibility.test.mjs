import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_VISIBILITY_CONFIG,
  normalizeVisibilityConfig,
  canPlayerViewCategory,
  canPlayerAccessPack,
  getNpcRollPrivacy
} from "../scripts/features/player-visibility.js";

test("normalizeVisibilityConfig merges defaults and sanitizes invalid values", () => {
  const clean = normalizeVisibilityConfig({
    npcRollDetail: "invalid-mode",
    hideNpcRollOutcomes: 1,
    browserCategories: { ameacas: true, magias: false },
    blockedPacks: [" t20-compendios-completos.ameacas ", "", "t20-compendios-completos.ameacas"]
  });

  assert.equal(clean.npcRollDetail, DEFAULT_VISIBILITY_CONFIG.npcRollDetail);
  assert.equal(clean.hideNpcRollOutcomes, true);
  assert.equal(clean.respectPackOwnership, true);
  assert.equal(clean.browserCategories.ameacas, true);
  assert.equal(clean.browserCategories.magias, false);
  assert.equal(clean.browserCategories.poderes, true);
  assert.deepEqual(clean.blockedPacks, ["t20-compendios-completos.ameacas"]);
});

test("getNpcRollPrivacy hides NPC roll details only for non-GM users on NPC actors", () => {
  const cfgModifiers = normalizeVisibilityConfig({ npcRollDetail: "hideModifiers", hideNpcRollOutcomes: false });
  const cfgFormula = normalizeVisibilityConfig({ npcRollDetail: "hideFormula", hideNpcRollOutcomes: true });

  // GM always sees everything
  assert.deepEqual(getNpcRollPrivacy(cfgFormula, { isGM: true, isNpc: true }), {
    hideModifiers: false,
    hideFormula: false,
    hideOutcomes: false
  });

  // Player viewing Character roll sees everything
  assert.deepEqual(getNpcRollPrivacy(cfgFormula, { isGM: false, isNpc: false }), {
    hideModifiers: false,
    hideFormula: false,
    hideOutcomes: false
  });

  // Player viewing NPC roll with hideModifiers
  assert.deepEqual(getNpcRollPrivacy(cfgModifiers, { isGM: false, isNpc: true }), {
    hideModifiers: true,
    hideFormula: false,
    hideOutcomes: false
  });

  // Player viewing NPC roll with hideFormula + hideNpcRollOutcomes
  assert.deepEqual(getNpcRollPrivacy(cfgFormula, { isGM: false, isNpc: true }), {
    hideModifiers: true,
    hideFormula: true,
    hideOutcomes: true
  });
});

test("canPlayerViewCategory enforces category visibility for players while allowing GM", () => {
  const cfg = normalizeVisibilityConfig();
  assert.equal(canPlayerViewCategory("ameacas", cfg, { isGM: false }), false);
  assert.equal(canPlayerViewCategory("ameacas", cfg, { isGM: true }), true);
  assert.equal(canPlayerViewCategory("magias", cfg, { isGM: false }), true);
});

test("canPlayerAccessPack respects Foundry ownership and explicit blockedPacks", () => {
  const cfg = normalizeVisibilityConfig({
    respectPackOwnership: true,
    blockedPacks: ["t20-compendios-completos.itens-magicos"]
  });

  const hiddenPack = { collection: "t20-compendios-completos.ameacas", visible: false, ownership: { PLAYER: "NONE" } };
  const blockedPack = { collection: "t20-compendios-completos.itens-magicos", visible: true, ownership: { PLAYER: "OBSERVER" } };
  const openPack = { collection: "t20-compendios-completos.magias", visible: true, ownership: { PLAYER: "OBSERVER" } };

  // GM always has access
  assert.equal(canPlayerAccessPack(hiddenPack, cfg, { isGM: true }), true);
  assert.equal(canPlayerAccessPack(blockedPack, cfg, { isGM: true }), true);

  // Player is blocked by Foundry ownership or explicit block list
  assert.equal(canPlayerAccessPack(hiddenPack, cfg, { isGM: false }), false);
  assert.equal(canPlayerAccessPack(blockedPack, cfg, { isGM: false }), false);
  assert.equal(canPlayerAccessPack(openPack, cfg, { isGM: false }), true);

  // When respectPackOwnership is false, Foundry visibility is ignored (but explicit block still holds)
  const cfgIgnoreOwn = normalizeVisibilityConfig({ respectPackOwnership: false, blockedPacks: cfg.blockedPacks });
  assert.equal(canPlayerAccessPack(hiddenPack, cfgIgnoreOwn, { isGM: false }), true);
  assert.equal(canPlayerAccessPack(blockedPack, cfgIgnoreOwn, { isGM: false }), false);
});
