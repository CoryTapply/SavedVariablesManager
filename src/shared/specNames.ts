/** WoW class tokens as the game (and EllesmereUI's `chars[*].class`) writes them. */
export type ClassToken =
  | 'WARRIOR'
  | 'PALADIN'
  | 'HUNTER'
  | 'ROGUE'
  | 'PRIEST'
  | 'DEATHKNIGHT'
  | 'SHAMAN'
  | 'MAGE'
  | 'WARLOCK'
  | 'MONK'
  | 'DRUID'
  | 'DEMONHUNTER'
  | 'EVOKER'

export const CLASS_LABELS: Record<ClassToken, string> = {
  WARRIOR: 'Warrior',
  PALADIN: 'Paladin',
  HUNTER: 'Hunter',
  ROGUE: 'Rogue',
  PRIEST: 'Priest',
  DEATHKNIGHT: 'Death Knight',
  SHAMAN: 'Shaman',
  MAGE: 'Mage',
  WARLOCK: 'Warlock',
  MONK: 'Monk',
  DRUID: 'Druid',
  DEMONHUNTER: 'Demon Hunter',
  EVOKER: 'Evoker'
}

/** Blizzard's class colors, for the spec picker's class headings. */
export const CLASS_COLORS: Record<ClassToken, string> = {
  WARRIOR: '#C69B6D',
  PALADIN: '#F48CBA',
  HUNTER: '#AAD372',
  ROGUE: '#FFF468',
  PRIEST: '#FFFFFF',
  DEATHKNIGHT: '#C41E3A',
  SHAMAN: '#0070DD',
  MAGE: '#3FC7EB',
  WARLOCK: '#8788EE',
  MONK: '#00FF98',
  DRUID: '#FF7C0A',
  DEMONHUNTER: '#A330C9',
  EVOKER: '#33937F'
}

export interface SpecInfo {
  classToken: ClassToken
  /** Spec name, or null for the single class-wide "spec" that Classic Era clients report. */
  name: string | null
}

/**
 * Spec IDs EllesmereUI keys its per-spec data by. Retail IDs are Blizzard's standard ones; the
 * 148x Classic Era ones were confirmed against `chars[*].lastSpec` + `class` in real
 * EllesmereUI.lua files (1483 was never seen, so it's left out rather than guessed).
 */
export const SPEC_INFO: Record<number, SpecInfo> = {
  62: { classToken: 'MAGE', name: 'Arcane' },
  63: { classToken: 'MAGE', name: 'Fire' },
  64: { classToken: 'MAGE', name: 'Frost' },
  65: { classToken: 'PALADIN', name: 'Holy' },
  66: { classToken: 'PALADIN', name: 'Protection' },
  70: { classToken: 'PALADIN', name: 'Retribution' },
  71: { classToken: 'WARRIOR', name: 'Arms' },
  72: { classToken: 'WARRIOR', name: 'Fury' },
  73: { classToken: 'WARRIOR', name: 'Protection' },
  102: { classToken: 'DRUID', name: 'Balance' },
  103: { classToken: 'DRUID', name: 'Feral' },
  104: { classToken: 'DRUID', name: 'Guardian' },
  105: { classToken: 'DRUID', name: 'Restoration' },
  250: { classToken: 'DEATHKNIGHT', name: 'Blood' },
  251: { classToken: 'DEATHKNIGHT', name: 'Frost' },
  252: { classToken: 'DEATHKNIGHT', name: 'Unholy' },
  253: { classToken: 'HUNTER', name: 'Beast Mastery' },
  254: { classToken: 'HUNTER', name: 'Marksmanship' },
  255: { classToken: 'HUNTER', name: 'Survival' },
  256: { classToken: 'PRIEST', name: 'Discipline' },
  257: { classToken: 'PRIEST', name: 'Holy' },
  258: { classToken: 'PRIEST', name: 'Shadow' },
  259: { classToken: 'ROGUE', name: 'Assassination' },
  260: { classToken: 'ROGUE', name: 'Outlaw' },
  261: { classToken: 'ROGUE', name: 'Subtlety' },
  262: { classToken: 'SHAMAN', name: 'Elemental' },
  263: { classToken: 'SHAMAN', name: 'Enhancement' },
  264: { classToken: 'SHAMAN', name: 'Restoration' },
  265: { classToken: 'WARLOCK', name: 'Affliction' },
  266: { classToken: 'WARLOCK', name: 'Demonology' },
  267: { classToken: 'WARLOCK', name: 'Destruction' },
  268: { classToken: 'MONK', name: 'Brewmaster' },
  269: { classToken: 'MONK', name: 'Windwalker' },
  270: { classToken: 'MONK', name: 'Mistweaver' },
  577: { classToken: 'DEMONHUNTER', name: 'Havoc' },
  581: { classToken: 'DEMONHUNTER', name: 'Vengeance' },
  1480: { classToken: 'DEMONHUNTER', name: 'Devourer' },
  1467: { classToken: 'EVOKER', name: 'Devastation' },
  1468: { classToken: 'EVOKER', name: 'Preservation' },
  1473: { classToken: 'EVOKER', name: 'Augmentation' },
  1482: { classToken: 'MAGE', name: null },
  1484: { classToken: 'DRUID', name: null },
  1485: { classToken: 'HUNTER', name: null },
  1486: { classToken: 'PALADIN', name: null },
  1487: { classToken: 'PRIEST', name: null },
  1488: { classToken: 'ROGUE', name: null },
  1489: { classToken: 'SHAMAN', name: null },
  1490: { classToken: 'WARLOCK', name: null },
  1491: { classToken: 'WARRIOR', name: null }
}

export function isClassToken(value: string): value is ClassToken {
  return value in CLASS_LABELS
}
