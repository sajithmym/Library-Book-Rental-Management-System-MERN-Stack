import { useEffect, useRef } from 'react';
import { Button } from './Button';

export function ConfirmDialog({
  title,
  text,
  confirm,
  close,
}: {
  title: string;
  text: string;
  confirm: () => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      if (element?.open) element.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-heading"
      aria-describedby="confirm-description"
      className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-panel border border-line bg-surface p-6 backdrop:bg-content/40"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <h2 id="confirm-heading" className="font-heading text-2xl">
        {title}
      </h2>
      <p id="confirm-description" className="mt-2 text-muted">
        {text}
      </p>
      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={close} autoFocus>
          Cancel
        </Button>
        <Button variant="danger" onClick={confirm}>
          Discard
        </Button>
      </div>
    </dialog>
  );
}
