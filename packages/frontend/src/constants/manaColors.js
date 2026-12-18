// Enum for mana colors
export const ManaColor = {
  WHITE: 'white',
  BLUE: 'blue',
  BLACK: 'black',
  RED: 'red',
  GREEN: 'green',
  COLORLESS: 'colorless', // aka "any"
  MULTICOLOR: 'multicolor', // spells with 2+ distinct colors
}

// Order for display (single colors only)
export const MANA_COLOR_ORDER = [
  ManaColor.WHITE,
  ManaColor.BLUE,
  ManaColor.BLACK,
  ManaColor.RED,
  ManaColor.GREEN,
  ManaColor.COLORLESS,
];

// Canonical single-letter mana symbols used in costs.
export const MANA_SYMBOL_TO_COLOR = /** @type {Readonly<Record<string, string>>} */ (Object.freeze({
  W: ManaColor.WHITE,
  U: ManaColor.BLUE,
  B: ManaColor.BLACK,
  R: ManaColor.RED,
  G: ManaColor.GREEN,
}))

// Reverse lookup for generating shorthand symbols from a color key.
export const MANA_COLOR_TO_SYMBOL = Object.freeze({
  [ManaColor.WHITE]: 'W',
  [ManaColor.BLUE]: 'U',
  [ManaColor.BLACK]: 'B',
  [ManaColor.RED]: 'R',
  [ManaColor.GREEN]: 'G',
})

export const MANA_COLOR_LABELS = Object.freeze({
  [ManaColor.WHITE]: 'White',
  [ManaColor.BLUE]: 'Blue',
  [ManaColor.BLACK]: 'Black',
  [ManaColor.RED]: 'Red',
  [ManaColor.GREEN]: 'Green',
  [ManaColor.COLORLESS]: 'Colorless',
  [ManaColor.MULTICOLOR]: 'Multicolor',
})

export const NO_MANA_COST_GROUP_KEY = 'none'

// Grouped display order: no-cost first, then mono colors, then multicolor, then pure colorless.
export const MANA_COLOR_GROUP_ORDER = [
  NO_MANA_COST_GROUP_KEY,
  ...MANA_COLOR_ORDER.filter((c) => c !== ManaColor.COLORLESS),
  ManaColor.MULTICOLOR,
  ManaColor.COLORLESS,
]

export const MANA_COLOR_GROUP_LABELS = /** @type {Readonly<Record<string, string>>} */ (Object.freeze({
  ...MANA_COLOR_LABELS,
  [NO_MANA_COST_GROUP_KEY]: 'No Mana Cost',
}))

// TODO: Set up as environment variables and fetch from backend when we deploy.
// Card backgrounds keyed by computed mana color bucket.
export const MANA_BACKGROUND_IMAGES = /** @type {Readonly<Record<string, string>>} */ (Object.freeze({
  [ManaColor.WHITE]: 'https://images.renaissancegame.com/midjourney/v1/07481332-c0d4-4486-986a-cb2e3af39493/2/218b785914f2f28557f775a17091a5b07d374559f87ea0050546a9c840b68174/original.png',
  [ManaColor.BLUE]: 'https://images.renaissancegame.com/midjourney/v1/7ca5c69c-dde3-4679-9748-364731197e2c/0/0b1e9f646c8c0cfa503f9707e953c3d22e4b6035971c620caff34109c2bb1268/original.png',
  [ManaColor.BLACK]: 'https://images.renaissancegame.com/midjourney/v1/4237a317-3992-4143-8f42-e14f1e6f31a3/1/63401df6b2ea1fb0f0281e62cc1b94da89024bd31c9db8c203b3438f7c6c8e12/original.png',
  [ManaColor.RED]: 'https://images.renaissancegame.com/midjourney/v1/c729224d-bdb9-4b98-917b-532559f0ff8d/2/200cbb5843ae46f9abb98c3d2b9a930997d464753b36b5712ab9af3e73732def/original.png',
  [ManaColor.GREEN]: 'https://images.renaissancegame.com/midjourney/v1/ef9d4393-a021-41bb-a0ae-2707e2f27311/3/b93812bb10915d418eeb38fdba0a1e91e89b9d4d050e6803ed5d762049dcfb3d/original.png',
  [ManaColor.COLORLESS]: 'https://images.renaissancegame.com/midjourney/v1/78dc5c7f-dd89-428d-b554-c789c0779d5e/3/603a907faebd21364df5f348c05a2e15407921ae0282ecc3a2d2dcfca597a6ba/original.png',
  [ManaColor.MULTICOLOR]: 'https://images.renaissancegame.com/midjourney/v1/9ca88cee-e4fb-4489-88e4-024c0cf59caf/2/43c5acb7c16453f8e58b6a48c5ecfbdc0c068dbee355804313fef56a07d77cb2/original.png',
}))

// All keys used for per-mana-color background image overrides.
export const MANA_BACKGROUND_KEYS = Object.keys(MANA_BACKGROUND_IMAGES)