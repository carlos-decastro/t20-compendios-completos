const MODULE_ID = "t20-compendios-completos";
const SETTING_KEY = "playerVisibilityConfig";

export const BROWSER_CATEGORY_LABELS = [
  { id: "classes", label: "Classes", icon: "fa-solid fa-shield-halved" },
  { id: "racas", label: "Raças", icon: "fa-solid fa-masks-theater" },
  { id: "origens", label: "Origens", icon: "fa-solid fa-compass" },
  { id: "divindades", label: "Divindades", icon: "fa-solid fa-sun" },
  { id: "poderes", label: "Poderes", icon: "fa-solid fa-star" },
  { id: "magias", label: "Magias", icon: "fa-solid fa-wand-sparkles" },
  { id: "equipamentos", label: "Equipamentos", icon: "fa-solid fa-suitcase" },
  { id: "efeitos", label: "Efeitos & Ações", icon: "fa-solid fa-bolt" },
  { id: "ameacas", label: "Ameaças", icon: "fa-solid fa-skull" }
];

export const DEFAULT_VISIBILITY_CONFIG = {
  npcRollDetail: "full",
  hideNpcRollOutcomes: false,
  respectPackOwnership: true,
  browserCategories: {
    classes: true,
    racas: true,
    origens: true,
    divindades: true,
    poderes: true,
    magias: true,
    equipamentos: true,
    efeitos: true,
    ameacas: false
  },
  blockedPacks: []
};

export function normalizeVisibilityConfig(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  const validModes = new Set(["full", "hideModifiers", "hideFormula"]);
  const npcRollDetail = validModes.has(src.npcRollDetail)
    ? src.npcRollDetail
    : DEFAULT_VISIBILITY_CONFIG.npcRollDetail;

  const browserCategories = { ...DEFAULT_VISIBILITY_CONFIG.browserCategories };
  if (src.browserCategories && typeof src.browserCategories === "object") {
    for (const key of Object.keys(browserCategories)) {
      if (typeof src.browserCategories[key] === "boolean") {
        browserCategories[key] = src.browserCategories[key];
      }
    }
  }

  const blockedPacks = Array.isArray(src.blockedPacks)
    ? [...new Set(src.blockedPacks.map((id) => String(id || "").trim()).filter(Boolean))]
    : [];

  return {
    npcRollDetail,
    hideNpcRollOutcomes: Boolean(src.hideNpcRollOutcomes),
    respectPackOwnership: src.respectPackOwnership !== false,
    browserCategories,
    blockedPacks
  };
}

export function getPlayerVisibilityConfig() {
  try {
    const raw = game?.settings?.get?.(MODULE_ID, SETTING_KEY);
    return normalizeVisibilityConfig(raw);
  } catch {
    return normalizeVisibilityConfig();
  }
}

export function canPlayerViewCategory(categoryId, config = getPlayerVisibilityConfig(), { isGM = Boolean(game?.user?.isGM) } = {}) {
  if (isGM) return true;
  const normalized = normalizeVisibilityConfig(config);
  if (!(categoryId in normalized.browserCategories)) return true;
  return normalized.browserCategories[categoryId] !== false;
}

export function canPlayerAccessPack(pack, config = getPlayerVisibilityConfig(), { isGM = Boolean(game?.user?.isGM) } = {}) {
  if (isGM) return true;
  if (!pack) return false;

  const normalized = normalizeVisibilityConfig(config);
  const collection = pack.collection || pack.metadata?.id || "";
  if (collection && normalized.blockedPacks.includes(collection)) return false;

  if (normalized.respectPackOwnership) {
    if (pack.visible === false) return false;
    const playerOwnership = pack.ownership?.PLAYER ?? pack.metadata?.ownership?.PLAYER;
    if (playerOwnership === "NONE" && pack.visible !== true) return false;
  }

  return true;
}

export function getNpcRollPrivacy(config = getPlayerVisibilityConfig(), { isGM = Boolean(game?.user?.isGM), isNpc = false } = {}) {
  if (isGM || !isNpc) {
    return { hideModifiers: false, hideFormula: false, hideOutcomes: false };
  }
  const normalized = normalizeVisibilityConfig(config);
  return {
    hideModifiers: normalized.npcRollDetail === "hideModifiers" || normalized.npcRollDetail === "hideFormula",
    hideFormula: normalized.npcRollDetail === "hideFormula",
    hideOutcomes: Boolean(normalized.hideNpcRollOutcomes)
  };
}

function getPackPlayerOwnership(pack) {
  const configured = pack?.ownership?.PLAYER;
  if (configured) return configured;
  const meta = pack?.metadata?.ownership?.PLAYER;
  if (meta) return meta;
  return pack?.visible === false ? "NONE" : "OBSERVER";
}

let _visibilityMenuClass = null;

function buildPlayerVisibilityConfigApp() {
  if (_visibilityMenuClass) return _visibilityMenuClass;
  const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

  class PlayerVisibilityConfigApp extends HandlebarsApplicationMixin(ApplicationV2) {
    static DEFAULT_OPTIONS = {
      id: "t20-player-visibility-config",
      classes: ["t20pf2e-visibility-config", "t20-arton-dialog"],
      tag: "form",
      window: {
        title: "Visibilidade & Permissões dos Jogadores",
        icon: "fa-solid fa-eye-slash",
        resizable: true
      },
      position: {
        width: 680,
        height: 660
      },
      form: {
        handler: PlayerVisibilityConfigApp._onSubmit,
        submitOnChange: false,
        closeOnSubmit: true
      },
      actions: {
        resetDefaults: PlayerVisibilityConfigApp._onResetDefaults
      }
    };

    static PARTS = {
      main: {
        template: `modules/${MODULE_ID}/templates/apps/player-visibility-config.hbs`
      }
    };

    async _prepareContext() {
      const config = getPlayerVisibilityConfig();
      const blockedSet = new Set(config.blockedPacks);

      const categories = BROWSER_CATEGORY_LABELS.map((cat) => ({
        ...cat,
        allowed: config.browserCategories[cat.id] !== false
      }));

      const packs = [...(game.packs?.values?.() || [])]
        .filter((p) => ["Item", "JournalEntry", "Actor"].includes(p.documentName))
        .sort((a, b) => {
          const aOwn = a.metadata?.packageName === MODULE_ID ? 0 : 1;
          const bOwn = b.metadata?.packageName === MODULE_ID ? 0 : 1;
          if (aOwn !== bOwn) return aOwn - bOwn;
          return (a.title || a.collection).localeCompare(b.title || b.collection, "pt-BR");
        })
        .map((p) => ({
          collection: p.collection,
          title: p.title || p.metadata?.label || p.collection,
          packageName: p.metadata?.packageName || "",
          docType: p.documentName,
          ownership: getPackPlayerOwnership(p),
          allowedInBrowser: !blockedSet.has(p.collection)
        }));

      return {
        config,
        categories,
        packs,
        ownershipChoices: [
          { value: "NONE", label: "Nenhum (Oculto)" },
          { value: "LIMITED", label: "Limitado" },
          { value: "OBSERVER", label: "Observador" }
        ]
      };
    }

    static async _onResetDefaults() {
      await game.settings.set(MODULE_ID, SETTING_KEY, normalizeVisibilityConfig(DEFAULT_VISIBILITY_CONFIG));
      ui.notifications.info("Configurações de visibilidade restauradas para o padrão.");
      this.render({ force: true });
    }

    static async _onSubmit(_event, form) {
      if (!game.user?.isGM) return;
      const fd = new FormData(form);

      const browserCategories = {};
      for (const cat of BROWSER_CATEGORY_LABELS) {
        browserCategories[cat.id] = fd.get(`cat_${cat.id}`) === "on";
      }

      const blockedPacks = [];
      const ownershipUpdates = [];
      for (const pack of game.packs?.values?.() || []) {
        if (!["Item", "JournalEntry", "Actor"].includes(pack.documentName)) continue;
        const col = pack.collection;
        if (fd.get(`pack_allow_${col}`) !== "on") {
          blockedPacks.push(col);
        }
        const nextOwnership = fd.get(`pack_own_${col}`);
        const currentOwnership = getPackPlayerOwnership(pack);
        if (nextOwnership && nextOwnership !== currentOwnership && typeof pack.configure === "function") {
          ownershipUpdates.push({ pack, nextOwnership });
        }
      }

      const nextConfig = normalizeVisibilityConfig({
        npcRollDetail: fd.get("npcRollDetail") || "full",
        hideNpcRollOutcomes: fd.get("hideNpcRollOutcomes") === "on",
        respectPackOwnership: fd.get("respectPackOwnership") === "on",
        browserCategories,
        blockedPacks
      });

      await game.settings.set(MODULE_ID, SETTING_KEY, nextConfig);

      for (const { pack, nextOwnership } of ownershipUpdates) {
        try {
          const mergedOwnership = {
            ...(pack.ownership || pack.metadata?.ownership || {}),
            PLAYER: nextOwnership
          };
          await pack.configure({ ownership: mergedOwnership });
        } catch (err) {
          console.warn(`${MODULE_ID} | Failed to update ownership for ${pack.collection}:`, err);
        }
      }

      ui.notifications.info("Permissões e visibilidade dos jogadores salvas com sucesso.");
    }
  }

  _visibilityMenuClass = PlayerVisibilityConfigApp;
  return _visibilityMenuClass;
}

export function registerPlayerVisibilitySettings({ onChange } = {}) {
  game.settings.register(MODULE_ID, SETTING_KEY, {
    name: "T20COMP.Settings.PlayerVisibilityName",
    hint: "T20COMP.Settings.PlayerVisibilityHint",
    scope: "world",
    config: false,
    type: Object,
    default: DEFAULT_VISIBILITY_CONFIG,
    onChange: () => {
      if (typeof onChange === "function") onChange();
    }
  });

  game.settings.registerMenu(MODULE_ID, "playerVisibilityMenu", {
    name: "T20COMP.Settings.PlayerVisibilityMenuName",
    label: "T20COMP.Settings.PlayerVisibilityMenuLabel",
    hint: "T20COMP.Settings.PlayerVisibilityMenuHint",
    icon: "fa-solid fa-eye-slash",
    type: buildPlayerVisibilityConfigApp(),
    restricted: true
  });

  Hooks.on("updateSetting", (setting) => {
    if (setting?.key === "core.compendiumConfiguration") {
      if (typeof onChange === "function") onChange();
    }
  });
}
