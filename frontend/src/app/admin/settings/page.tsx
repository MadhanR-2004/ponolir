'use client';
import { type Panel, RecordForm } from '@/admin/RecordForm';
import type { Option } from '@/admin/fields';
import { placeOptions } from '@/admin/options';
import { Head, Waiting } from '@/admin/ui';
import { useLoad } from '@/admin/useLoad';
import { editSettings, listCategories, listCollections, listPages, settings } from '@/api/sdk.gen';
import { zIndianState } from '@/api/zod.gen';
import { zSettingsIn } from './schema';

const STATES: Option[] = zIndianState.options.map((s) => ({ value: s, label: s }));

const panels = (places: Option[]): Panel[] => [
  {
    title: 'The shop',
    fields: [
      { type: 'text', name: 'storeName', label: 'Shop name' },
      { type: 'text', name: 'companyName', label: 'Company name', hint: 'Shown at the bottom of the homepage' },
      { type: 'text', name: 'tagline', label: 'Line under the name in the footer' },
      { type: 'text', name: 'phone', label: 'Phone' },
      { type: 'text', name: 'email', label: 'Email' },
      { type: 'text', name: 'newsletterText', label: 'Words above the newsletter box' },
    ],
  },
  {
    title: 'On every product',
    fields: [
      { type: 'text', name: 'priceNote', label: 'Line under the price' },
      { type: 'lines', name: 'trustLine', label: 'Promises under the buttons', hint: 'One on each line, up to 6', max: 6 },
      { type: 'textarea', name: 'materialText', label: 'Material', hint: 'What your pieces are made of. An empty line starts a new paragraph' },
      { type: 'textarea', name: 'shippingText', label: 'Shipping' },
    ],
  },
  {
    title: 'Orders',
    fields: [
      { type: 'money', name: 'shippingFeePaise', label: 'Shipping in rupees', hint: 'For every state, except your own if you choose it below. 0 means free' },
      { type: 'select', name: 'homeState', label: 'Your own state', options: STATES, empty: 'The same price everywhere', hint: 'Choose it to give your own state another price' },
      { type: 'money', name: 'homeShippingFeePaise', label: 'Shipping inside your own state', hint: '0 means free', must: true, when: (v) => !!v.homeState },
      { type: 'money', name: 'freeShippingAbovePaise', label: 'Free shipping from', hint: 'Orders of this amount or more ship free. Empty: no such limit' },
      { type: 'number', name: 'gstRate', label: 'GST in percent', hint: 'Already inside your prices. Ask your accountant. 0 shows no GST on orders' },
      { type: 'text', name: 'hsnCode', label: 'HSN code', hint: '4 to 8 digits, from your accountant' },
      { type: 'text', name: 'gstin', label: 'GST number of the shop' },
    ],
  },
  {
    title: 'Footer links',
    fields: [
      {
        type: 'list',
        name: 'footerMenu',
        label: 'Columns',
        add: 'Add column',
        max: 6,
        fields: [
          { type: 'text', name: 'heading', label: 'Heading', hint: 'Empty: these links go on the bottom line' },
          {
            type: 'list',
            name: 'links',
            label: 'Links',
            add: 'Add link',
            max: 12,
            fields: [
              { type: 'text', name: 'label', label: 'Words to click' },
              { type: 'place', name: 'url', label: 'Opens', options: places },
            ],
          },
        ],
      },
    ],
  },
];

export default function Settings() {
  const { data, error } = useLoad(async () => {
    const [now, categories, collections, pages] = await Promise.all([settings(), listCategories(), listCollections(), listPages()]);
    if (!now.data || !categories.data || !collections.data || !pages.data)
      return { error: now.error ?? categories.error ?? collections.error ?? pages.error ?? {} };
    return { data: { now: now.data, places: placeOptions(categories.data, collections.data, pages.data) } };
  });
  if (!data) return <Waiting error={error} />;
  return (
    <>
      <Head title="Settings" />
      <RecordForm panels={panels(data.places)} schema={zSettingsIn} initial={{ ...data.now }} save={(body) => editSettings({ body })} />
    </>
  );
}
