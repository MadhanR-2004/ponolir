'use client';
import Link from 'next/link';
import { Waiting } from '@/admin/ui';
import { useLoad } from '@/admin/useLoad';
import { preview } from '@/api/sdk.gen';
import { Sections } from '@/components/Sections';

export default function Preview() {
  const { data, error } = useLoad(preview);
  return (
    <>
      <div className="preview-bar">
        <span>Preview, with every change that is not published yet</span>
        <Link href="/admin/homepage" className="underlined">
          Back to editing
        </Link>
      </div>
      {data ? <Sections sections={data} /> : <Waiting error={error} />}
    </>
  );
}
