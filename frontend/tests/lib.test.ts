import assert from 'node:assert/strict';
import test from 'node:test';
import { zEnquiryIn, zProductIn } from '../src/api/zod.gen';
import { CENTRE, pixels, place, settle, whole } from '../src/lib/crop';
import { check, errorsFrom } from '../src/lib/forms';
import { sizeRules, toForm, toRecord } from '../src/admin/prices';
import { isRequired } from '../src/admin/required';
import { SECTIONS } from '../src/admin/sections';
import { priceAfter, rupees, toPaise } from '../src/lib/format';

test('prices are shown and read in rupees', () => {
  assert.equal(rupees(3840000), '₹\u00a038,400');
  assert.equal(rupees(3840050), '₹\u00a038,400.50');
  assert.equal(rupees(null), 'Price on request');
  assert.equal(toPaise('₹1,02,400'), 10240000);
  assert.equal(toPaise('38400.5'), 3840050);
  assert.ok(Number.isNaN(toPaise('12abc')));
  assert.equal(toPaise(' '), undefined);
});

test('wrong form fields each get a message', () => {
  const form = check(zEnquiryIn, { kind: 'general', name: '  ', email: 'a@b', consent: false });
  assert.deepEqual(form.errors, {
    name: 'This is required',
    email: 'Enter a valid email address',
    consent: 'This is required',
  });
  const product = { name: 'x', categoryId: crypto.randomUUID(), sizes: [{ size: '12' }] };
  assert.deepEqual(Object.keys(check(zProductIn, product).errors ?? {}), ['sizes[0].quantity']);
  const weight = (weightGrams: unknown) => check(zProductIn, { ...product, sizes: [], weightGrams }).errors?.weightGrams;
  assert.deepEqual([weight(10.5), weight(null), weight(85)], ['Enter a whole number', 'This is required', undefined]);
});

test('errors from the API land on their fields', () => {
  const error = { code: 'VALIDATION_FAILED', message: 'Wrong', field: 'phone', fields: { phone: 'Wrong' } };
  assert.deepEqual(errorsFrom({ error }), { phone: 'Wrong' });
  assert.deepEqual(errorsFrom({ error: { ...error, fields: {} } }), { '': 'Wrong' });
  assert.ok(errorsFrom(undefined)['']);
});

test('an adjusted photo stays in its frame', () => {
  const [square, frame] = [1, 0.8];
  // Filling the frame: nothing empty, and the sides are cut evenly.
  const full = place(CENTRE, square, frame);
  assert.deepEqual([full.width, full.height, full.top], [1.25, 1, 0]);
  assert.ok(Math.abs(full.left + 0.125) < 1e-9);
  // Pulled too far, it stops at the edge of the photo.
  assert.ok(Math.abs(place(settle({ zoom: 1, x: -5, y: 9 }, square, frame), square, frame).left) < 1e-9);
  // Zoomed out too far, it stops when the whole photo is visible.
  const least = settle({ zoom: 0.01, x: 0.5, y: 0.5 }, square, frame);
  assert.equal(least.zoom, whole(square, frame));
  assert.ok(Math.abs(place(least, square, frame).width - 1) < 1e-9);
  // A smaller photo may move inside the frame, but not out of it.
  const low = place(settle({ ...least, y: -9 }, square, frame), square, frame);
  assert.ok(Math.abs(low.top + low.height - 1) < 1e-9);
  // Pixels are kept as they are, and very large photos get smaller.
  assert.deepEqual(pixels(CENTRE, 1000, square, frame), { width: 800, height: 1000 });
  assert.deepEqual(pixels(CENTRE, 8000, square, frame), { width: 2400, height: 3000 });
});

test('an offer in percent becomes a price', () => {
  assert.equal(priceAfter(100000, 20), 80000);
  assert.equal(priceAfter(99900, 15), 84900); // ₹849.15 is shown as ₹849
  assert.equal(priceAfter(200, 50), 100); // small prices keep their paise
  assert.equal(priceAfter(100, 25), 75);
});

test('one price, or a price for each size', () => {
  const sizes = [
    { size: '12', quantity: 2, pricePaise: 100000, salePricePaise: 80000 },
    { size: '14', quantity: 1, pricePaise: 90000, salePricePaise: null },
  ];
  const v = { sized: 'yes', pricing: 'own', sizes, pricePaise: 5, salePricePaise: null, saleEndsAt: 'x', quantity: 9 };
  const own = toRecord(v);
  assert.deepEqual([own.pricePaise, own.salePricePaise, own.saleEndsAt, 'sized' in own], [100000, 80000, 'x', false]); // the lowest today
  const same = toRecord({ ...v, pricing: 'same' });
  assert.deepEqual([same.pricePaise, same.saleEndsAt], [5, null]);
  assert.ok((same.sizes as typeof sizes).every((s) => s.pricePaise === null && s.salePricePaise === null));
  assert.deepEqual([toRecord({ ...v, sized: 'no' }).sizes, toRecord({ ...v, sized: 'no' }).quantity], [[], 9]);
  assert.deepEqual(sizeRules({ ...v, sizes: [{ size: '1', quantity: 1, pricePaise: null }] }), { 'sizes[0].pricePaise': 'Give this size a price' });
  assert.ok(sizeRules({ ...v, sizes: [] }).sizes);
  const mixed = { pricePaise: 5, salePricePaise: 4, sizes: [sizes[0], { size: 'S', quantity: 1, pricePaise: null, salePricePaise: null }] };
  const form = toForm(mixed as unknown as Parameters<typeof toForm>[0]);
  assert.deepEqual([form.pricing, (form.sizes as typeof sizes)[1]!.pricePaise], ['own', 5]);
});

test('stars follow the rules of the API', () => {
  const box = (type: 'text' | 'number' | 'list', name: string) => ({ type, name, label: '', fields: [], add: '', max: 1 }) as Parameters<typeof isRequired>[0];
  const star = (s: Parameters<typeof isRequired>[0], path = s.name) => isRequired(s, {}, zProductIn, path);
  assert.deepEqual([star(box('text', 'name')), star(box('text', 'description')), star(box('number', 'quantity'))], [true, false, true]);
  assert.deepEqual([star(box('text', 'size'), 'sizes[0].size'), star(box('list', 'sizes')), star(box('text', 'unknown'))], [true, false, false]);
  const hero = SECTIONS.hero.fields({ categories: [], collections: [], places: [], arranged: () => {} });
  assert.deepEqual(hero.filter((s) => isRequired(s, {}, SECTIONS.hero.schema, s.name)).map((s) => s.name), ['title']);
});
