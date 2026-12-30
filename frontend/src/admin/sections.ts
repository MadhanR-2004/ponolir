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
import { SHAPES, type Shape } from './shapes';

export interface Choices {
  categories: Option[];
  collections: Option[];
  places: Option[];
  /** Called when the pieces of a section were changed, to draw the preview again. */
  arranged: () => void;
}

const eyebrow: FieldSpec = { type: 'text', name: 'eyebrow', label: 'Small line above the title', more: true };
const title: FieldSpec = {
  type: 'textarea',
  name: 'title',
  label: 'Title',
  rows: 2,
  tools: 'title',
  hint: 'Select words and press Italic to slant them. A new line here is a new line on the page.',
};
const text: FieldSpec = { type: 'textarea', name: 'text', label: 'Text' };
const image = (shape: Shape): FieldSpec => ({ type: 'image', name: 'image', label: 'Photo', shape });
const colour = (usual: string): FieldSpec => ({ type: 'colour', name: 'background', label: 'Background colour', options: BACKGROUND_OPTIONS, usual });
const limit: FieldSpec = { type: 'number', name: 'limit', label: 'How many pieces to show', hint: 'From 1 to 12. The shop shows 4 in a row.' };
const link = (c: Choices, name: string, label: string, more = true): FieldSpec => ({
  more,
  type: 'group',
  name,
  label,
  fields: [
    { type: 'text', name: 'label', label: 'Words to click' },
    { type: 'place', name: 'url', label: 'Opens', options: c.places },
  ],
});

/** Every kind of homepage section: its name, its boxes, its rules, and what a new one starts with. */
export const SECTIONS: Record<
  SectionType,
  { name: string; about: string; schema: typeof zHero | typeof zTicker | typeof zCategoryGrid | typeof zProductRail | typeof zOffers | typeof zStory | typeof zImageBand | typeof zOccasions | typeof zCommitments; fields: (c: Choices) => FieldSpec[]; start: Values }
> = {
  hero: {
    name: 'Large opening photo',
    about: 'The first thing visitors see: one large photo with a title and a button',
    schema: zHero,
    start: { title: '', topLine: [], bottomLine: [] },
    fields: (c) => [
      image(SHAPES.hero),
      title,
      text,
      link(c, 'primary', 'Button', false),
      eyebrow,
      link(c, 'secondary', 'Second link'),
      { more: true, type: 'lines', name: 'topLine', label: 'Words along the top', hint: 'One on each line, up to 2', max: 2 },
      { more: true, type: 'lines', name: 'bottomLine', label: 'Words along the bottom', hint: 'One on each line, up to 4', max: 4 },
      {
        more: true,
        type: 'group',
        name: 'card',
        label: 'Small card in the corner',
        hint: 'Leave every box empty for no card.',
        fields: [
          { type: 'text', name: 'title', label: 'Title' },
          { type: 'text', name: 'length', label: 'Second line', keepEmpty: true, hint: 'For example 02 : 15' },
          { type: 'place', name: 'url', label: 'Opens', options: c.places },
          image(SHAPES.square),
        ],
      },
    ],
  },
  ticker: {
    name: 'Moving line of words',
    about: 'Short words that slide across the page',
    schema: zTicker,
    start: { items: [], dark: false },
    fields: () => [
      { type: 'lines', name: 'items', label: 'Words', hint: 'One on each line, up to 20', max: 20 },
      { type: 'toggle', name: 'dark', label: 'Dark background' },
      { ...colour('pearl'), when: (v) => !v.dark },
    ],
  },
  category_grid: {
    name: 'Categories',
    about: 'Photos of the categories you tick, each opening its own page',
    schema: zCategoryGrid,
    start: { title: 'Shop by *category*', categoryIds: [] },
    fields: (c) => [
      title,
      eyebrow,
      link(c, 'link', 'Link on the right'),
      { type: 'ticks', name: 'categoryIds', label: 'Categories to show', hint: 'A category without pieces is left out by itself', options: c.categories },
      colour('sage'),
    ],
  },
  product_rail: {
    name: 'Row of pieces',
    about: 'New arrivals or a collection, with the pieces you choose',
    schema: zProductRail,
    start: { title: '', limit: 4, background: 'pearl' },
    fields: (c) => [
      title,
      eyebrow,
      { type: 'select', name: 'collectionId', label: 'Which pieces', empty: 'New arrivals', options: c.collections, hint: 'New arrivals, or a collection you made under Collections' },
      {
        type: 'pieces', name: 'pieces', label: 'The pieces and their order', of: 'collectionId', collections: c.collections, saved: c.arranged,
        hint: 'These are saved on their own, and customers see the change at once.',
      },
      limit,
      link(c, 'link', 'Link on the right'),
      colour('pearl'),
    ],
  },
  offers: {
    name: 'Pieces on offer',
    about: 'Pieces with an offer price, chosen by themselves',
    schema: zOffers,
    start: { title: 'Pieces on *offer*', limit: 4 },
    fields: (c) => [
      title,
      limit,
      eyebrow,
      link(c, 'link', 'Link on the right'),
      colour('sandal'),
      { more: true, type: 'text', name: 'note', label: 'Small print' },
    ],
  },
  story: {
    name: 'Story with two photos',
    about: 'A text with one or two photos beside it',
    schema: zStory,
    start: { title: '', images: [] },
    fields: (c) => [{ type: 'photos', name: 'images', label: 'Photos', max: 2, shape: SHAPES.story }, title, text, link(c, 'link', 'Link', false), colour('blush'), eyebrow],
  },
  image_band: {
    name: 'Wide photo with a title',
    about: 'One photo across the whole page with a short title on it',
    schema: zImageBand,
    start: { title: '' },
    fields: () => [image(SHAPES.band), title, eyebrow],
  },
  occasions: {
    name: 'Occasions',
    about: 'Photos that open pieces for everyday, gifting or bridal',
    schema: zOccasions,
    start: { title: 'Shop by *moment*', tiles: [] },
    fields: () => [
      title,
      eyebrow,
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
          image(SHAPES.occasion),
        ],
      },
      colour('pearl'),
    ],
  },
  commitments: {
    name: 'Numbered promises',
    about: 'A numbered list of what you promise your customers',
    schema: zCommitments,
    start: { title: '', items: [] },
    fields: () => [
      image(SHAPES.collection),
      title,
      text,
      eyebrow,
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
      colour('sage'),
    ],
  },
};
