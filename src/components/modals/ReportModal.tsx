import { useState } from 'react';
import { api } from '../../lib/api.ts';
import { Modal } from '../ui/Modal.tsx';

export interface ReportTarget {
  targetType: 'user' | 'post' | 'comment' | 'message' | 'group' | 'community' | 'file';
  targetId: string;
  targetSummary: string;
}

interface ReportModalProps {
  target: ReportTarget | null;
  onClose: () => void;
  onToast: (message: string, tone: 'success' | 'error' | 'info') => void;
}

const CATEGORIES = [
  { value: 'spam', label: 'Spam ou conteúdo enganoso' },
  { value: 'assedio', label: 'Assédio ou intimidação' },
  { value: 'discurso_odio', label: 'Discurso de ódio ou ameaças' },
  { value: 'fraude', label: 'Fraude ou esquema financeiro' },
  { value: 'violencia', label: 'Violência ou conteúdo perigoso' },
  { value: 'dados_pessoais', label: 'Divulgação de dados pessoais' },
  { value: 'seguranca_menores', label: 'Segurança de menores' },
  { value: 'outro', label: 'Outro motivo' },
] as const;

export function ReportModal({ target, onClose, onToast }: ReportModalProps) {
  const [category, setCategory] = useState<string>('spam');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setError('');
    setSubmitting(true);
    try {
      await api.post('/api/reports', {
        targetType: target.targetType,
        targetId: target.targetId,
        targetSummary: target.targetSummary,
        category,
        description,
      });
      onToast('Denúncia submetida para revisão manual da moderação.', 'success');
      setDescription('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao submeter denúncia.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={Boolean(target)} onClose={onClose} title="Denunciar conteúdo ou conta" maxWidth="max-w-md">
      {target && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-xs text-[#4B4778] dark:text-[#686399] rounded-lg bg-[#F0F2FF] dark:bg-[#0B092A] p-3 border border-[#D4D8F7] dark:border-[#312875]">
            Alvo selecionado: <strong className="text-[#120E3A] dark:text-[#F4F3FF]">{target.targetSummary}</strong>
          </p>

          {error && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3 py-2 text-xs text-red-700 dark:text-red-200">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="rep-cat" className="block text-sm font-medium mb-1.5">
              Categoria da denúncia
            </label>
            <select
              id="rep-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] px-3 py-2.5 text-sm min-h-[44px]"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="rep-desc" className="block text-sm font-medium mb-1.5">
              Descreva brevemente o problema
            </label>
            <textarea
              id="rep-desc"
              rows={3}
              required
              minLength={6}
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Indique o contexto relevante para a equipa de moderação."
              className="w-full rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] bg-white dark:bg-[#0B092A] px-3 py-2.5 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] text-sm font-medium min-h-[44px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-sm font-semibold min-h-[44px] disabled:opacity-60"
            >
              {submitting ? 'A enviar…' : 'Enviar denúncia'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
