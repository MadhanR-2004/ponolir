import assert from 'node:assert/strict';
import test from 'node:test';
import { zEnquiryIn, zProductIn } from '../src/api/zod.gen';
import { check, errorsFrom } from '../src/lib/forms';
import { metalName, rupees, toPaise } from '../src/lib/format';

test('prices are shown and read in rupees', () => {
  assert.equal(rupees(3840000), '₹\u00a038,400');
  assert.equal(rupees(3840050), '₹\u00a038,400.50');
  assert.equal(rupees(null), 'Price on request');
  assert.equal(toPaise('₹1,02,400'), 10240000);
  assert.equal(toPaise('38400.5'), 3840050);
  assert.ok(Number.isNaN(toPaise('12abc')));
  assert.equal(toPaise(' '), undefined);
  assert.equal(metalName('gold', '22K'), '22K Gold');
});

test('wrong form fields each get a message', () => {
  const form = check(zEnquiryIn, { kind: 'general', name: '  ', email: 'a@b', consent: false });
  assert.deepEqual(form.errors, {
    name: 'This is required',
    email: 'Enter a valid email address',
    consent: 'This is required',
  });
  const product = { name: 'x', categoryId: crypto.randomUUID(), metal: 'gold', sizes: [{ size: '12' }] };
  assert.deepEqual(Object.keys(check(zProductIn, product).errors ?? {}), ['sizes[0].quantity']);
});

test('errors from the API land on their fields', () => {
  const error = { code: 'VALIDATION_FAILED', message: 'Wrong', field: 'phone', fields: { phone: 'Wrong' } };
  assert.deepEqual(errorsFrom({ error }), { phone: 'Wrong' });
  assert.deepEqual(errorsFrom({ error: { ...error, fields: {} } }), { '': 'Wrong' });
  assert.ok(errorsFrom(undefined)['']);
});
