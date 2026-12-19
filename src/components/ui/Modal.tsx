import { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
}

export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidth = 'max-w-lg',
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#130F42] border border-[#D4D8F7] dark:border-[#312875] text-[#120E3A] dark:text-[#F4F3FF] max-h-[88vh] flex flex-col`}
      >
        <div className="sm:hidden w-10 h-1 rounded-full bg-[#B9C0F0] dark:bg-[#4638A3] mx-auto mt-3" />
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#D4D8F7] dark:border-[#312875]">
          <h2 className="font-display text-lg font-semibold truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-[#4B4778] dark:text-[#686399] hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
