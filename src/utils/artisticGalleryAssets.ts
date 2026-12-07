'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import prismAtriumImg from '../assets/images/artistic_prism_atrium_1796672768618.jpg';
import silkLightImg from '../assets/images/artistic_silk_light_1796672769185.jpg';
import alpineAlpenglowImg from '../assets/images/inspiring_alpine_alpenglow_1796672769384.jpg';
import courtyardShadowsImg from '../assets/images/inspiring_courtyard_shadows_1796672769763.jpg';
import painterPortraitImg from '../assets/images/editorial_painter_portrait_1796672770346.jpg';
import dancerPortraitImg from '../assets/images/editorial_dancer_portrait_1796672771045.jpg';

export interface ArtisticSampleAsset {
  id: string;
  filename: string;
  subfolder: string;
  title: string;
  alt: string;
  previewUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  lastModifiedOffsetDays: number;
  format: string;
  starred?: boolean;
}

export const HERO_ARTISTIC_ATRIUM = prismAtriumImg.src;
export const BENTO_SILK_LIGHT = silkLightImg.src;
export const EDITORIAL_PAINTER_PORTRAIT = painterPortraitImg.src;
export const EDITORIAL_CERAMICIST_PORTRAIT = dancerPortraitImg.src;

export const ARTISTIC_SAMPLE_COLLECTION: ArtisticSampleAsset[] = [
  {
    id: 'art_prism_atrium',
    filename: 'dichroic_atrium_sunbeams.jpg',
    subfolder: 'Light & Glass',
    title: 'Dichroic Glass Atrium',
    alt: 'Contemporary glass atrium flooded with golden-hour sunbeams and iridescent suspended glass ribbons',
    previewUrl: prismAtriumImg.src,
    width: 1400,
    height: 1050,
    sizeBytes: 1_940_200,
    lastModifiedOffsetDays: 1,
    format: 'JPG',
    starred: true,
  },
  {
    id: 'art_silk_light',
    filename: 'indigo_ochre_drapery.jpg',
    subfolder: 'Light & Glass',
    title: 'Kinetic Silk Study',
    alt: 'Translucent indigo and warm ochre silk banners suspended in a sunlit minimalist plaster gallery',
    previewUrl: silkLightImg.src,
    width: 1400,
    height: 1050,
    sizeBytes: 1_685_400,
    lastModifiedOffsetDays: 2,
    format: 'JPG',
    starred: true,
  },
  {
    id: 'art_alpine_alpenglow',
    filename: 'dolomite_dawn_mist.jpg',
    subfolder: 'Horizons',
    title: 'Alpenglow Above Clouds',
    alt: 'Dolomite peaks emerging above luminous silver valley mist under golden sunrise alpenglow',
    previewUrl: alpineAlpenglowImg.src,
    width: 1600,
    height: 900,
    sizeBytes: 2_120_800,
    lastModifiedOffsetDays: 3,
    format: 'JPG',
    starred: true,
  },
  {
    id: 'art_courtyard_shadows',
    filename: 'limestone_spiral_pool.jpg',
    subfolder: 'Architecture',
    title: 'Courtyard Geometry',
    alt: 'Curving Mediterranean limestone staircase bathed in afternoon sunlight beside a calm cerulean pool',
    previewUrl: courtyardShadowsImg.src,
    width: 1400,
    height: 1050,
    sizeBytes: 1_760_500,
    lastModifiedOffsetDays: 4,
    format: 'JPG',
  },
  {
    id: 'art_painter_portrait',
    filename: 'atelier_painter_study.jpg',
    subfolder: 'Atelier Portraits',
    title: 'Sunlight in the Atelier',
    alt: 'Fine-art editorial portrait of a painter in a sunlit stone studio beside oil canvases',
    previewUrl: painterPortraitImg.src,
    width: 1050,
    height: 1400,
    sizeBytes: 1_510_300,
    lastModifiedOffsetDays: 5,
    format: 'JPG',
    starred: true,
  },
  {
    id: 'art_dancer_portrait',
    filename: 'timber_loft_ceramicist.jpg',
    subfolder: 'Atelier Portraits',
    title: 'Quiet Craft in Warm Light',
    alt: 'Chiaroscuro editorial portrait of an artisan bathed in golden window light inside a timber studio',
    previewUrl: dancerPortraitImg.src,
    width: 1050,
    height: 1400,
    sizeBytes: 1_480_900,
    lastModifiedOffsetDays: 6,
    format: 'JPG',
  },
];
