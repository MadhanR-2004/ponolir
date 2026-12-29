'use client';
import { type Panel, RecordForm } from '@/admin/RecordForm';
import { Head, Waiting } from '@/admin/ui';
import { useLoad } from '@/admin/useLoad';
import { editSettings, settings } from '@/api/sdk.gen';
import { zSettingsIn } from './schema';

const PANELS: Panel[] = [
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
      { type: 'textarea', name: 'shippingText', label: 'Shipping and returns' },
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
              { type: 'text', name: 'label', label: 'Words' },
              { type: 'text', name: 'url', label: 'Goes to' },
            ],
          },
        ],
      },
    ],
  },
];

export default function Settings() {
  const { data, error } = useLoad(settings);
  if (!data) return <Waiting error={error} />;
  return (
    <>
      <Head title="Settings" />
      <RecordForm panels={PANELS} schema={zSettingsIn} initial={{ ...data }} save={(body) => editSettings({ body })} />
    </>
  );
}
