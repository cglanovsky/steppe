export const CONFIG = {
  MAP: {
    WIDTH: 160,
    HEIGHT: 160,
    TILE_WIDTH: 128,
    TILE_HEIGHT: 64,
    TILE_HALF_W: 64,
    TILE_HALF_H: 32,
    UNIT_CANVAS_SIZE: 192,
    UNIT_ANCHOR_X: 96,
    UNIT_ANCHOR_Y: 96
  },

  CAMERA: {
    MIN_ZOOM: 0.25,
    MAX_ZOOM: 2.0,
    DEFAULT_ZOOM: 1.0,
    ZOOM_STEP: 0.15,
    KEYBOARD_PAN_SPEED: 600,
    EDGE_PADDING: 128
  },

  WORLD_GEN: {
    INLAND_SEA_COUNT_MIN: 1,
    INLAND_SEA_COUNT_MAX: 3,
    INLAND_SEA_DEFAULT_COUNT: 2,
    INLAND_SEA_RADIUS_MIN: 10,
    INLAND_SEA_RADIUS_MAX: 18,
    POND_COUNT_MIN: 15,
    POND_COUNT_MAX: 25,
    POND_RADIUS_MIN: 1,
    POND_RADIUS_MAX: 4,
    MOUNTAIN_SHARE: 0.03,
    FOOTHILL_SHARE: 0.07,
    PLAIN_RATIO_MIN: 0.87,
    PLAIN_RATIO_MAX: 0.93,
    MIN_CLAN_SEPARATION: 55,
    COASTAL_SETTLEMENTS_MIN: 50,
    COASTAL_SETTLEMENTS_MAX: 70,
    INTERIOR_SETTLEMENTS_MIN: 15,
    INTERIOR_SETTLEMENTS_MAX: 25
  },

  CLANS: {
    PLAYER_ID: 0,
    UNCLAIMED_COLOR: '#7d858c',
    LIST: [
      { id: 0, name: 'Player Clan', isAI: false, color: '#1f9ab0', personality: 'player' },
      { id: 1, name: 'Crimson Horde', isAI: true, color: '#c93b4b', personality: 'honorable' },
      { id: 2, name: 'Plum Horde', isAI: true, color: '#8147ad', personality: 'brutal' }
    ]
  },

  STARTING_ROSTER: {
    mountedWarrior: 4,
    shepherd: 2,
    utilityCart: 1,
    startingWealth: 100,
    tentsTotal: 3,
    tentsUnpacked: 1,
    tentsPacked: 2,
    livestock: 8,
    livestockPerShepherd: 4
  },

  MOVEMENT: {
    MAX_MP: 5,
    COSTS: {
      plain: 1,
      pasture: 1,
      hill: 3,
      mountain: 5
    },
    FORT_HITS: {
      fenced: 2,
      walled: 3
    }
  },

  VISIBILITY: {
    LOS: {
      mountedWarrior: 3,
      shepherd: 3,
      utilityCart: 2,
      packedTent: 2,
      unpackedTent: 2,
      livestock: 2,
      communityDefender: 2
    },
    HILL_LOS_BONUS: 1,
    MOUNTAIN_LOS_BONUS: 2,
    MOUNTAINS_BLOCK_LOS: false,
    FOG_STATES: {
      OPAQUE: 0,
      TRANSPARENT: 1,
      ACTIVE: 2
    }
  },

  UNITS: {
    DISPLAY_PRIORITY: [
      'unpackedTent',
      'utilityCart',
      'mountedWarrior',
      'shepherd',
      'packedTent',
      'livestock',
      'communityDefender'
    ],
    LABELS: {
      mountedWarrior: 'Mounted Warrior',
      shepherd: 'Mounted Shepherd',
      utilityCart: 'Utility Cart',
      packedTent: 'Tent (Packed)',
      unpackedTent: 'Tent (Unpacked)',
      livestock: 'Livestock',
      communityDefender: 'Defender'
    },
    STATS: {
      mountedWarrior: { maxHp: 100, attack: 28, defense: 18 },
      shepherd: { maxHp: 60, attack: 8, defense: 8 },
      utilityCart: { maxHp: 80, attack: 0, defense: 5 },
      packedTent: { maxHp: 90, attack: 0, defense: 6 },
      unpackedTent: { maxHp: 110, attack: 0, defense: 10 },
      livestock: { maxHp: 40, attack: 0, defense: 2 },
      communityDefender: { maxHp: 85, attack: 20, defense: 20 }
    }
  },

  SHEPHERD: {
    EFFECT_RADIUS: 2,
    DISTANCE_MODE: 'chebyshev',
    MAX_CODES: 1296,
    CODE_SCOPE: 'perClan'
  },

  FODDER: {
    MAX: 100,
    DEPLETION_PER_LIVESTOCK: 10,
    REGEN_PER_EMPTY_TURN: 2,
    BIRTH_COOLDOWN_TURNS: 8,
    MAX_BIRTH_PROBABILITY: 0.1,
    LEVELED_PASTURE_MIN: 75,
    LEVELED_PASTURE_MAX: 100,
    STAGES: [
      { id: 0, name: 'Rich', min: 81, max: 100, overlay: null },
      { id: 1, name: 'Lush', min: 61, max: 80, overlay: 'dep_1' },
      { id: 2, name: 'Grazed', min: 36, max: 60, overlay: 'dep_2' },
      { id: 3, name: 'Sparse', min: 1, max: 35, overlay: 'dep_3' },
      { id: 4, name: 'Exhausted', min: 0, max: 0, overlay: 'dep_4' }
    ]
  },

  PRODUCTION: {
    TENT_TOGGLE_TURNS: 1,
    LIVESTOCK_FUEL_PER_UNIT: 2,
    TENT_RECIPES: {
      mountedWarrior: { wealthCost: 40, turns: 3, label: 'Mounted Warrior' },
      shepherd: { wealthCost: 20, turns: 2, label: 'Mounted Shepherd' }
    },
    UTILITY_CART_COST: 60,
    UTILITY_CART_BUILD_TURNS: 4,
    UTILITY_CART_CAPACITY: 500
  },

  COMMUNITIES: {
    TIERS: ['', 'Homestead', 'Village', 'Town', 'City', 'Metropolis'],
    CONLANG_NAME_MIN_TIER: 3,
    WEALTH_REGEN_BY_TIER: [0, 5, 10, 20, 35, 55],
    MAX_WEALTH_BY_TIER: [0, 80, 160, 300, 500, 800],
    MAX_DEFENDERS_BY_TIER: [0, 1, 2, 3, 5, 7],
    DEFENDER_REGEN_CHANCE_BY_TIER: [0, 0.08, 0.12, 0.16, 0.22, 0.3],
    EXPAND_MIN_WEALTH: 40,
    CHANCE_TO_FENCED: 0.04,
    CHANCE_TO_WALLED: 0.025,
    CHANCE_TO_COMMUNITY: 0.015,
    TRIBUTE_RADIUS: 3,
    TRIBUTARY_TURNS: 10
  },

  REPUTATION: {
    MIN: -100,
    MAX: 100,
    HONOR_RESPECT_DELTA: 10,
    HONOR_BETRAY_DELTA: -30,
    BRUTALITY_LEAVE_DELTA: -2,
    BRUTALITY_LEVEL_DELTA: 15
  },

  AI: {
    ROTATE_FODDER_THRESHOLD: 30,
    MIN_LIVESTOCK_TO_EXPAND: 10,
    RAID_MIN_WARRIORS: 2,
    RETREAT_RATIO: 0.6
  },

  CONLANG: {
    VOWELS: ['A', 'E', 'I', 'Ü'],
    CONSONANTS: [
      'B', 'Ç', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N',
      'P', 'R', 'S', 'Ş', 'T', 'Þ', 'V', 'W', 'Y', 'Z'
    ],
    CLUSTERS: [
      'BR', 'ÇR', 'DR', 'FR', 'GR', 'KR', 'PR', 'ŞR', 'TR', 'ÞR',
      'BL', 'FL', 'GL', 'KL', 'PL',
      'ST', 'ŞT', 'SK', 'ŞK', 'SL', 'SN', 'ŞN', 'SM', 'ŞM', 'SP', 'ŞP', 'SW', 'ŞW',
      'TW', 'ÞW'
    ],
    PATTERNS: [
      'CVC-VCVC',
      'CVC-CVC',
      'VCVC-VCVC',
      'CV-CVC',
      'CV-VCVC',
      'V-CVC',
      'V-VCVC'
    ],
    CLUSTER_RATE: 0.4
  },

  STORAGE: {
    PREFIX: 'steppeNomad_',
    SAVE_VERSION: 1,
    MANUAL_SLOTS: 3,
    AUTOSAVE_KEY: 'autosave'
  },

  VICTORY: {
    WEALTH_TARGET: 1500,
    HERD_TARGET: 40,
    HERD_HOLD_TURNS: 10
  },

  DEBUG: {
    ENABLED: true,
    SHOW_PHASE1_TEST_MAP: true
  },

  PLACEHOLDER_COLORS: {
    plain: '#6b9c4a',
    pasture: '#7bb553',
    hill: '#a8925d',
    mountain: '#7c7874',
    water: '#2b5f8c',
    fenced: '#9c7844',
    walled: '#8a8680',
    homestead: '#c7a46b',
    village: '#c48f4d',
    town: '#ba7338',
    city: '#a65132',
    metropolis: '#8a352c'
  }
};
