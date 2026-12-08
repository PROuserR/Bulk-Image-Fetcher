/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type StudioThemeId =
  | 'obsidian-atelier'
  | 'midnight-indigo'
  | 'amber-darkroom'
  | 'forest-studio'
  | 'archival-paper'
  | 'gallery-monograph';

export type StudioAccentId =
  | 'preset'
  | 'cobalt'
  | 'sky'
  | 'amber'
  | 'emerald'
  | 'crimson'
  | 'violet';

export type StudioFontPairingId =
  | 'preset'
  | 'atelier-sans'
  | 'editorial-serif'
  | 'swiss-geometric';

export type StudioRadiusStyle = 'sharp' | 'balanced' | 'editorial';
export type StudioDensityStyle = 'studio' | 'compact';

export interface StudioThemeConfig {
  themeId: StudioThemeId;
  accentId: StudioAccentId;
  fontId: StudioFontPairingId;
  radius: StudioRadiusStyle;
  density: StudioDensityStyle;
}

export interface StudioAccentSpec {
  id: Exclude<StudioAccentId, 'preset'>;
  name: string;
  swatchHex: string;
  c400: string;
  c500: string;
  c600: string;
  c700: string;
  c50Light: string;
  c950Dark: string;
}

export interface StudioFontPairingSpec {
  id: Exclude<StudioFontPairingId, 'preset'>;
  name: string;
  subtitle: string;
  displayCss: string;
  sansCss: string;
}

export interface StudioThemePreset {
  id: StudioThemeId;
  name: string;
  mode: 'dark' | 'light';
  tagline: string;
  defaultAccent: Exclude<StudioAccentId, 'preset'>;
  defaultFont: Exclude<StudioFontPairingId, 'preset'>;
  palette: {
    canvas: string;
    surface: string;
    surfaceSubtle: string;
    sidebarBg: string;
    headerBg: string;
    glassBg: string;
    border: string;
    ink: string;
    inkMuted: string;
    glow1: string;
    glow2: string;
  };
}

export const STUDIO_THEME_STORAGE_KEY = 'fv_studio_theme_v1';

export const DEFAULT_STUDIO_THEME_CONFIG: StudioThemeConfig = {
  themeId: 'obsidian-atelier',
  accentId: 'preset',
  fontId: 'preset',
  radius: 'balanced',
  density: 'studio',
};

export const STUDIO_ACCENT_OPTIONS: StudioAccentSpec[] = [
  {
    id: 'cobalt',
    name: 'Cobalt',
    swatchHex: '#3B6CFF',
    c400: '#60A5FA',
    c500: '#3B82F6',
    c600: '#2F6BFF',
    c700: '#1D4ED8',
    c50Light: '#EFF6FF',
    c950Dark: '#172554',
  },
  {
    id: 'sky',
    name: 'Cerulean',
    swatchHex: '#0EA5E9',
    c400: '#38BDF8',
    c500: '#0EA5E9',
    c600: '#0284C7',
    c700: '#0369A1',
    c50Light: '#F0F9FF',
    c950Dark: '#082F49',
  },
  {
    id: 'amber',
    name: 'Amber',
    swatchHex: '#D97706',
    c400: '#FBBF24',
    c500: '#F59E0B',
    c600: '#D97706',
    c700: '#B45309',
    c50Light: '#FFFBEB',
    c950Dark: '#451A03',
  },
  {
    id: 'emerald',
    name: 'Emerald',
    swatchHex: '#059669',
    c400: '#34D399',
    c500: '#10B981',
    c600: '#059669',
    c700: '#047857',
    c50Light: '#ECFDF5',
    c950Dark: '#022C22',
  },
  {
    id: 'crimson',
    name: 'Cinnabar',
    swatchHex: '#E11D48',
    c400: '#FB7185',
    c500: '#F43F5E',
    c600: '#E11D48',
    c700: '#BE123C',
    c50Light: '#FFF1F2',
    c950Dark: '#4C0519',
  },
  {
    id: 'violet',
    name: 'Iris',
    swatchHex: '#7C3AED',
    c400: '#A78BFA',
    c500: '#8B5CF6',
    c600: '#7C3AED',
    c700: '#6D28D9',
    c50Light: '#F5F3FF',
    c950Dark: '#2E1065',
  },
];

export const STUDIO_FONT_PAIRINGS: StudioFontPairingSpec[] = [
  {
    id: 'atelier-sans',
    name: 'Atelier Sans',
    subtitle: 'Bricolage + Jakarta',
    displayCss: "var(--font-bricolage), 'Bricolage Grotesque', system-ui, sans-serif",
    sansCss: "var(--font-jakarta), 'Plus Jakarta Sans', system-ui, sans-serif",
  },
  {
    id: 'editorial-serif',
    name: 'Monograph Serif',
    subtitle: 'Fraunces + Jakarta',
    displayCss: "var(--font-fraunces), 'Fraunces', Georgia, serif",
    sansCss: "var(--font-jakarta), 'Plus Jakarta Sans', system-ui, sans-serif",
  },
  {
    id: 'swiss-geometric',
    name: 'Swiss Geometric',
    subtitle: 'Manrope Precision',
    displayCss: "var(--font-manrope), 'Manrope', system-ui, sans-serif",
    sansCss: "var(--font-manrope), 'Manrope', system-ui, sans-serif",
  },
];

export const STUDIO_THEME_PRESETS: StudioThemePreset[] = [
  {
    id: 'obsidian-atelier',
    name: 'Obsidian Atelier',
    mode: 'dark',
    tagline: 'Charcoal darkroom, cobalt focus',
    defaultAccent: 'cobalt',
    defaultFont: 'atelier-sans',
    palette: {
      canvas: '#09090B',
      surface: '#111114',
      surfaceSubtle: '#18181D',
      sidebarBg: 'rgba(11, 11, 14, 0.95)',
      headerBg: 'rgba(9, 9, 11, 0.85)',
      glassBg: 'rgba(17, 17, 20, 0.84)',
      border: 'rgba(255, 255, 255, 0.08)',
      ink: '#F4F4F6',
      inkMuted: '#8E909C',
      glow1: 'rgba(59, 108, 255, 0.11)',
      glow2: 'rgba(139, 92, 246, 0.045)',
    },
  },
  {
    id: 'midnight-indigo',
    name: 'Midnight Cobalt',
    mode: 'dark',
    tagline: 'Astral slate, cerulean contrast',
    defaultAccent: 'sky',
    defaultFont: 'swiss-geometric',
    palette: {
      canvas: '#070B14',
      surface: '#0E1422',
      surfaceSubtle: '#151E32',
      sidebarBg: 'rgba(9, 14, 26, 0.96)',
      headerBg: 'rgba(7, 11, 20, 0.86)',
      glassBg: 'rgba(14, 20, 34, 0.86)',
      border: 'rgba(148, 163, 184, 0.14)',
      ink: '#F1F5F9',
      inkMuted: '#94A3B8',
      glow1: 'rgba(14, 165, 233, 0.13)',
      glow2: 'rgba(59, 130, 246, 0.055)',
    },
  },
  {
    id: 'amber-darkroom',
    name: 'Safelight Darkroom',
    mode: 'dark',
    tagline: 'Warm carbon, amber safelight',
    defaultAccent: 'amber',
    defaultFont: 'editorial-serif',
    palette: {
      canvas: '#0D0A08',
      surface: '#16120F',
      surfaceSubtle: '#201A15',
      sidebarBg: 'rgba(16, 12, 10, 0.96)',
      headerBg: 'rgba(13, 10, 8, 0.86)',
      glassBg: 'rgba(22, 18, 15, 0.86)',
      border: 'rgba(245, 215, 180, 0.10)',
      ink: '#F7F3EE',
      inkMuted: '#A89F96',
      glow1: 'rgba(217, 119, 6, 0.11)',
      glow2: 'rgba(245, 158, 11, 0.04)',
    },
  },
  {
    id: 'forest-studio',
    name: 'Botanical Obsidian',
    mode: 'dark',
    tagline: 'Moss carbon, emerald restraint',
    defaultAccent: 'emerald',
    defaultFont: 'atelier-sans',
    palette: {
      canvas: '#070D0B',
      surface: '#0F1815',
      surfaceSubtle: '#16231F',
      sidebarBg: 'rgba(9, 16, 14, 0.96)',
      headerBg: 'rgba(7, 13, 11, 0.86)',
      glassBg: 'rgba(15, 24, 21, 0.86)',
      border: 'rgba(167, 243, 208, 0.10)',
      ink: '#F0F5F2',
      inkMuted: '#8CA39A',
      glow1: 'rgba(16, 185, 129, 0.11)',
      glow2: 'rgba(20, 184, 166, 0.04)',
    },
  },
  {
    id: 'archival-paper',
    name: 'Archival Paper',
    mode: 'light',
    tagline: 'Stone canvas, white frames',
    defaultAccent: 'cobalt',
    defaultFont: 'atelier-sans',
    palette: {
      canvas: '#F6F6F4',
      surface: '#FFFFFF',
      surfaceSubtle: '#EEEEEC',
      sidebarBg: 'rgba(246, 246, 244, 0.96)',
      headerBg: 'rgba(246, 246, 244, 0.86)',
      glassBg: 'rgba(255, 255, 255, 0.88)',
      border: '#E2E2DF',
      ink: '#111113',
      inkMuted: '#64646D',
      glow1: 'rgba(47, 107, 255, 0.055)',
      glow2: 'rgba(255, 255, 255, 0.45)',
    },
  },
  {
    id: 'gallery-monograph',
    name: 'Gallery Monograph',
    mode: 'light',
    tagline: 'Warm linen, serif & cinnabar',
    defaultAccent: 'crimson',
    defaultFont: 'editorial-serif',
    palette: {
      canvas: '#F4F1EA',
      surface: '#FDFBF7',
      surfaceSubtle: '#ECE6DA',
      sidebarBg: 'rgba(244, 241, 234, 0.96)',
      headerBg: 'rgba(244, 241, 234, 0.88)',
      glassBg: 'rgba(253, 251, 247, 0.90)',
      border: '#E2DBD0',
      ink: '#171512',
      inkMuted: '#6E675C',
      glow1: 'rgba(225, 29, 72, 0.05)',
      glow2: 'rgba(253, 251, 247, 0.5)',
    },
  },
];

export const VALID_THEME_IDS = new Set<string>(STUDIO_THEME_PRESETS.map((p) => p.id));
export const VALID_ACCENT_IDS = new Set<string>(['preset', ...STUDIO_ACCENT_OPTIONS.map((a) => a.id)]);
export const VALID_FONT_IDS = new Set<string>(['preset', ...STUDIO_FONT_PAIRINGS.map((f) => f.id)]);
export const VALID_RADIUS_STYLES = new Set<string>(['sharp', 'balanced', 'editorial']);
export const VALID_DENSITY_STYLES = new Set<string>(['studio', 'compact']);

export function resolveStudioThemePreset(themeId?: string | null): StudioThemePreset {
  return (
    STUDIO_THEME_PRESETS.find((p) => p.id === themeId) ||
    STUDIO_THEME_PRESETS[0]
  );
}

export function resolveEffectiveAccent(
  preset: StudioThemePreset,
  accentId: StudioAccentId
): StudioAccentSpec {
  const effectiveId = accentId === 'preset' ? preset.defaultAccent : accentId;
  return (
    STUDIO_ACCENT_OPTIONS.find((a) => a.id === effectiveId) ||
    STUDIO_ACCENT_OPTIONS[0]
  );
}

export function resolveEffectiveFontPairing(
  preset: StudioThemePreset,
  fontId: StudioFontPairingId
): StudioFontPairingSpec {
  const effectiveId = fontId === 'preset' ? preset.defaultFont : fontId;
  return (
    STUDIO_FONT_PAIRINGS.find((f) => f.id === effectiveId) ||
    STUDIO_FONT_PAIRINGS[0]
  );
}

const RADIUS_VALUES: Record<StudioRadiusStyle, { surface: string; control: string }> = {
  sharp: { surface: '0.5rem', control: '0.375rem' },
  balanced: { surface: '1rem', control: '0.75rem' },
  editorial: { surface: '1.35rem', control: '0.95rem' },
};

export function resolveEffectiveStudioTheme(config: StudioThemeConfig): {
  preset: StudioThemePreset;
  accent: StudioAccentSpec;
  fontPairing: StudioFontPairingSpec;
  mode: 'dark' | 'light';
  cssVars: Record<string, string>;
} {
  const preset = resolveStudioThemePreset(config.themeId);
  const accent = resolveEffectiveAccent(preset, config.accentId);
  const fontPairing = resolveEffectiveFontPairing(preset, config.fontId);
  const radius = RADIUS_VALUES[config.radius] || RADIUS_VALUES.balanced;

  const cssVars: Record<string, string> = {
    'color-scheme': preset.mode,
    '--fv-canvas': preset.palette.canvas,
    '--fv-surface': preset.palette.surface,
    '--fv-surface-subtle': preset.palette.surfaceSubtle,
    '--fv-sidebar-bg': preset.palette.sidebarBg,
    '--fv-header-bg': preset.palette.headerBg,
    '--fv-glass-bg': preset.palette.glassBg,
    '--fv-border': preset.palette.border,
    '--fv-ink': preset.palette.ink,
    '--fv-ink-muted': preset.palette.inkMuted,
    '--fv-glow-1': preset.palette.glow1,
    '--fv-glow-2': preset.palette.glow2,
    '--fv-accent': accent.c600,
    '--fv-accent-bright': accent.c500,
    '--fv-accent-soft': accent.c400,
    '--fv-radius-surface': radius.surface,
    '--fv-radius-control': radius.control,
    '--fv-font-display': fontPairing.displayCss,
    '--fv-font-sans': fontPairing.sansCss,
    // Override Tailwind v4 blue accent tokens cleanly across all studio components
    '--color-blue-50': accent.c50Light,
    '--color-blue-400': accent.c400,
    '--color-blue-500': accent.c500,
    '--color-blue-600': accent.c600,
    '--color-blue-700': accent.c700,
    '--color-blue-950': accent.c950Dark,
  };

  return {
    preset,
    accent,
    fontPairing,
    mode: preset.mode,
    cssVars,
  };
}

/**
 * Toggles smoothly between calibrated Dark and Light theme presets while preserving
 * explicit font/radius/density choices.
 */
export function toggleLightDarkThemeConfig(current: StudioThemeConfig): StudioThemeConfig {
  const currentPreset = resolveStudioThemePreset(current.themeId);
  if (currentPreset.mode === 'dark') {
    const targetLight: StudioThemeId =
      currentPreset.id === 'amber-darkroom' ? 'gallery-monograph' : 'archival-paper';
    return { ...current, themeId: targetLight };
  }
  const targetDark: StudioThemeId =
    currentPreset.id === 'gallery-monograph' ? 'amber-darkroom' : 'obsidian-atelier';
  return { ...current, themeId: targetDark };
}

export function sanitizeStudioThemeConfig(raw: unknown): StudioThemeConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_STUDIO_THEME_CONFIG };
  const obj = raw as Record<string, unknown>;
  return {
    themeId: VALID_THEME_IDS.has(String(obj.themeId))
      ? (obj.themeId as StudioThemeId)
      : DEFAULT_STUDIO_THEME_CONFIG.themeId,
    accentId: VALID_ACCENT_IDS.has(String(obj.accentId))
      ? (obj.accentId as StudioAccentId)
      : DEFAULT_STUDIO_THEME_CONFIG.accentId,
    fontId: VALID_FONT_IDS.has(String(obj.fontId))
      ? (obj.fontId as StudioFontPairingId)
      : DEFAULT_STUDIO_THEME_CONFIG.fontId,
    radius: VALID_RADIUS_STYLES.has(String(obj.radius))
      ? (obj.radius as StudioRadiusStyle)
      : DEFAULT_STUDIO_THEME_CONFIG.radius,
    density: VALID_DENSITY_STYLES.has(String(obj.density))
      ? (obj.density as StudioDensityStyle)
      : DEFAULT_STUDIO_THEME_CONFIG.density,
  };
}

export function readStudioThemeConfig(storage?: Pick<Storage, 'getItem'> | null): StudioThemeConfig {
  if (!storage) return { ...DEFAULT_STUDIO_THEME_CONFIG };
  try {
    const raw = storage.getItem(STUDIO_THEME_STORAGE_KEY);
    if (raw) {
      return sanitizeStudioThemeConfig(JSON.parse(raw));
    }
    const legacy = storage.getItem('theme');
    if (legacy === 'light') {
      return { ...DEFAULT_STUDIO_THEME_CONFIG, themeId: 'archival-paper' };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_STUDIO_THEME_CONFIG };
}

export function writeStudioThemeConfig(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  config: StudioThemeConfig
): void {
  if (!storage) return;
  try {
    const clean = sanitizeStudioThemeConfig(config);
    const preset = resolveStudioThemePreset(clean.themeId);
    storage.setItem(STUDIO_THEME_STORAGE_KEY, JSON.stringify(clean));
    storage.setItem('theme', preset.mode);
  } catch {
    // ignore storage errors
  }
}
