'use client';
import Link from 'next/link';
import { Crud } from '@/admin/Crud';
import { STATUS_NAMES, STATUS_OPTIONS } from '@/admin/options';
import { addPages, deletePages, editPages, listPages } from '@/api/sdk.gen';
import { zPageIn } from '@/api/zod.gen';

export default function Pages() {
  return (
    <Crud
      title="Pages"
      one="page"
      intro="Care, shipping, privacy and other pages. The footer shows a link only when its page is in the shop."
      schema={zPageIn}
      load={listPages}
      add={(body) => addPages({ body })}
      edit={(id, body) => editPages({ path: { id }, body })}
      remove={(id) => deletePages({ path: { id } })}
      start={{ status: 'draft', body: '' }}
      label={(r) => r.title}
      columns={[
        { name: 'Address', show: (r) => `/pages/${r.slug}` },
        {
          name: 'Status',
          show: (r) => <span className={`tag ${r.status === 'published' ? 'good' : ''}`}>{STATUS_NAMES[r.status]}</span>,
        },
      ]}
      more={(r) =>
        r.status === 'published' && (
          <Link href={`/pages/${r.slug}`} target="_blank" className="btn outline small">
            See it
          </Link>
        )
      }
      fields={() => [
        { type: 'text', name: 'title', label: 'Title' },
        {
          type: 'textarea',
          name: 'body',
          label: 'Text',
          rows: 14,
          keepEmpty: true,
          hint: 'Leave an empty line between paragraphs. Start a line with ## for a heading, or - for a list.',
        },
        { type: 'select', name: 'status', label: 'Status', options: STATUS_OPTIONS },
      ]}
    />
  );
}
