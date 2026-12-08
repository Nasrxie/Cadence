import { ThemeMode } from '../types/cadence';

export interface ThemeMeta {
  id: ThemeMode;
  name: string;
  shortName: string;
  description: string;
  isDark: boolean;
  surfaceHex: string;
  cardHex: string;
  signalHex: string;
  calmHex: string;
}

export const CADENCE_THEMES: ThemeMeta[] = [
  {
    id: 'alabaster',
    name: 'Warm Alabaster',
    shortName: 'Alabaster',
    description: 'Archival paper & terracotta',
    isDark: false,
    surfaceHex: '#F7F6F2',
    cardHex: '#FFFFFF',
    signalHex: '#C85A32',
    calmHex: '#4A6B5D',
  },
  {
    id: 'linen',
    name: 'Sage Linen',
    shortName: 'Linen',
    description: 'Botanical mineral & deep moss',
    isDark: false,
    surfaceHex: '#F2F4F0',
    cardHex: '#FAFBF8',
    signalHex: '#B85D3B',
    calmHex: '#3B5C4E',
  },
  {
    id: 'parchment',
    name: 'Kyoto Parchment',
    shortName: 'Parchment',
    description: 'Warm washi & burnt umber',
    isDark: false,
    surfaceHex: '#F5EFE4',
    cardHex: '#FDFBF6',
    signalHex: '#BF5830',
    calmHex: '#546B50',
  },
  {
    id: 'obsidian',
    name: 'Matte Obsidian',
    shortName: 'Obsidian',
    description: 'Deep charcoal & warm ember',
    isDark: true,
    surfaceHex: '#0D0D0C',
    cardHex: '#161614',
    signalHex: '#DF6E45',
    calmHex: '#6B9483',
  },
  {
    id: 'slate',
    name: 'Nocturne Slate',
    shortName: 'Slate',
    description: 'Midnight mineral & copper',
    isDark: true,
    surfaceHex: '#0E1216',
    cardHex: '#151B22',
    signalHex: '#D97A4A',
    calmHex: '#6E9D90',
  },
  {
    id: 'manor',
    name: 'Haunting Adeline',
    shortName: 'Adeline',
    description: 'Manor nocturne · crimson & aged gold',
    isDark: true,
    surfaceHex: '#09080A',
    cardHex: '#121013',
    signalHex: '#C4233C',
    calmHex: '#B89658',
  },
];

export function normalizeTheme(raw: unknown): ThemeMode {
  if (raw === 'light') return 'alabaster';
  if (raw === 'dark') return 'obsidian';
  if (
    raw === 'alabaster' ||
    raw === 'linen' ||
    raw === 'parchment' ||
    raw === 'obsidian' ||
    raw === 'slate' ||
    raw === 'manor'
  ) {
    return raw;
  }
  return 'alabaster';
}

export function getThemeMeta(id: ThemeMode): ThemeMeta {
  return CADENCE_THEMES.find((t) => t.id === id) || CADENCE_THEMES[0];
}
