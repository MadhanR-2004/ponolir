'use client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { collectionProducts, newArrivals, setCollectionProducts, setNewArrivals } from '@/api/sdk.gen';
import { PieceChooser } from './PieceChooser';
import { Modal, Waiting } from './ui';
import { act, useLoad } from './useLoad';

interface Props {
  /** Empty for the new arrivals */
  collection: { value: string; label: string } | undefined;
  /** Called after the pieces were saved. */
  saved: () => void;
}

/** Chooses and arranges the pieces of a homepage section without leaving it. */
export function PiecesButton(p: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn outline small" onClick={() => setOpen(true)}>
        Choose and arrange the pieces
      </button>
      {/* Outside the form, so nothing pressed in here can send it. */}
      {open && createPortal(<Pieces {...p} close={() => setOpen(false)} />, document.querySelector('.admin') ?? document.body)}
    </>
  );
}

function Pieces({ collection, saved, close }: Props & { close: () => void }) {
  const id = collection?.value;
  const { data, error } = useLoad(() => (id ? collectionProducts({ path: { id } }) : newArrivals()), id ?? '');
  const title = collection?.label ?? 'New arrivals';
  if (!data)
    return (
      <Modal title={title} close={close}>
        <Waiting error={error} />
      </Modal>
    );
  return (
    <PieceChooser
      window={{ title, close }}
      start={data}
      save={async (ids) => {
        const wrong = await act(id ? setCollectionProducts({ path: { id }, body: { ids } }) : setNewArrivals({ body: { ids } }));
        if (!wrong) saved();
        return wrong;
      }}
    />
  );
}
