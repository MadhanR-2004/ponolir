import type { SectionType } from '@/api/types.gen';
import {
  zCategoryGrid,
  zCommitments,
  zHero,
  zImageBand,
  zOccasions,
  zOffers,
  zProductRail,
  zStory,
  zTicker,
} from '@/api/zod.gen';
import type { FieldSpec, Option, Values } from './fields';
import { BACKGROUND_OPTIONS, OCCASION_OPTIONS } from './options';

export interface Choices {
  categories: Option[];
  collections: Option[];
}

const eyebrow: FieldSpec = { type: 'text', name: 'eyebrow', label: 'Small line above the title' };
const title: FieldSpec = {
  type: 'textarea',
  name: 'title',
  label: 'Title',
  rows: 2,
  hint: 'Put *stars* around words for italics. A new line here is a new line on the page.',
};
const text: FieldSpec = { type: 'textarea', name: 'text', label: 'Text' };
const image: FieldSpec = { type: 'image', name: 'image', label: 'Photo' };
const limit: FieldSpec = { type: 'number', name: 'limit', label: 'How many pieces to show', hint: 'From 1 to 12' };
const link = (name: string, label: string): FieldSpec => ({
  type: 'group',
  name,
  label,
  hint: 'Leave both boxes empty for no link.',
  fields: [
    { type: 'text', name: 'label', label: 'Words' },
    { type: 'text', name: 'url', label: 'Goes to', hint: 'For example /shop/rings, /new-arrivals or /pages/care' },
  ],
});

/** Every kind of homepage section: its name, its boxes, its rules, and what a new one starts with. */
export const SECTIONS: Record<
  SectionType,
  { name: string; schema: typeof zHero | typeof zTicker | typeof zCategoryGrid | typeof zProductRail | typeof zOffers | typeof zStory | typeof zImageBand | typeof zOccasions | typeof zCommitments; fields: (c: Choices) => FieldSpec[]; start: Values }
> = {
  hero: {
    name: 'Large opening photo',
    schema: zHero,
    start: { title: '', topLine: [], bottomLine: [] },
    fields: () => [
      image,
      eyebrow,
      title,
      text,
      link('primary', 'Main button'),
      link('secondary', 'Second link'),
      { type: 'lines', name: 'topLine', label: 'Words along the top', hint: 'One on each line, up to 2', max: 2 },
      { type: 'lines', name: 'bottomLine', label: 'Words along the bottom', hint: 'One on each line, up to 4', max: 4 },
      {
        type: 'group',
        name: 'card',
        label: 'Small video card',
        hint: 'Leave every box empty for no card.',
        fields: [
          { type: 'text', name: 'title', label: 'Title' },
          { type: 'text', name: 'length', label: 'Length', keepEmpty: true, hint: 'For example 02 : 15' },
          { type: 'text', name: 'url', label: 'Goes to' },
          image,
        ],
      },
    ],
  },
  ticker: {
    name: 'Moving line of words',
    schema: zTicker,
    start: { items: [], dark: false },
    fields: () => [
      { type: 'lines', name: 'items', label: 'Words', hint: 'One on each line, up to 20', max: 20 },
      { type: 'toggle', name: 'dark', label: 'Dark background' },
    ],
  },
  category_grid: {
    name: 'Categories',
    schema: zCategoryGrid,
    start: { title: 'Shop by *category*', categoryIds: [] },
    fields: (c) => [
      eyebrow,
      title,
      link('link', 'Link on the right'),
      { type: 'ticks', name: 'categoryIds', label: 'Categories to show', options: c.categories },
    ],
  },
  product_rail: {
    name: 'Row of pieces',
    schema: zProductRail,
    start: { title: '', limit: 4, background: 'pearl' },
    fields: (c) => [
      eyebrow,
      title,
      { type: 'select', name: 'collectionId', label: 'Which pieces', empty: 'New arrivals', options: c.collections },
      limit,
      link('link', 'Link on the right'),
      { type: 'select', name: 'background', label: 'Background', options: BACKGROUND_OPTIONS },
    ],
  },
  offers: {
    name: 'Pieces on offer',
    schema: zOffers,
    start: { title: 'Pieces on *offer*', limit: 4 },
    fields: () => [
      eyebrow,
      title,
      limit,
      link('link', 'Link on the right'),
      { type: 'text', name: 'note', label: 'Small print' },
    ],
  },
  story: {
    name: 'Story with two photos',
    schema: zStory,
    start: { title: '', images: [] },
    fields: () => [eyebrow, title, text, link('link', 'Link'), { type: 'photos', name: 'images', label: 'Photos', max: 2 }],
  },
  image_band: { name: 'Wide photo with a title', schema: zImageBand, start: { title: '' }, fields: () => [image, eyebrow, title] },
  occasions: {
    name: 'Occasions',
    schema: zOccasions,
    start: { title: 'Shop by *moment*', tiles: [] },
    fields: () => [
      eyebrow,
      title,
      {
        type: 'list',
        name: 'tiles',
        label: 'Occasions to show',
        add: 'Add occasion',
        max: 3,
        fields: [
          { type: 'select', name: 'occasion', label: 'Occasion', options: OCCASION_OPTIONS },
          { type: 'text', name: 'title', label: 'Title' },
          { type: 'text', name: 'linkLabel', label: 'Words of the link' },
          image,
        ],
      },
    ],
  },
  commitments: {
    name: 'Numbered promises',
    schema: zCommitments,
    start: { title: '', items: [] },
    fields: () => [
      image,
      eyebrow,
      title,
      text,
      {
        type: 'list',
        name: 'items',
        label: 'Promises',
        add: 'Add promise',
        max: 5,
        fields: [
          { type: 'text', name: 'title', label: 'Title' },
          { type: 'textarea', name: 'text', label: 'Text', keepEmpty: true, rows: 2 },
        ],
      },
    ],
  },
};
