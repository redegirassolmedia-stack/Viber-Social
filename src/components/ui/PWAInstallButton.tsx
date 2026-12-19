import { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWA.ts';
import { Modal } from './Modal.tsx';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export function PWAInstallButton({ compact = false, className = '' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-2 rounded-lg border border-[#B9C0F0] dark:border-[#4638A3] px-3 py-2 text-xs font-medium text-[#120E3A] dark:text-[#F4F3FF] hover:bg-[#E8ECFF] dark:hover:bg-[#241C6E] transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${className}`}
      >
        {isIOS ? <Smartphone className="h-4 w-4 text-[#5B18F5] dark:text-[#38BDF8]" /> : <Download className="h-4 w-4 text-[#5B18F5] dark:text-[#38BDF8]" />}
        {compact ? 'Instalar app' : 'Instalar como app'}
      </button>

      <Modal open={showGuide} onClose={() => setShowGuide(false)} title="Instalar Viber Social no dispositivo" maxWidth="max-w-md">
        <div className="space-y-4 text-sm text-[#4B4778] dark:text-[#837EB0] leading-relaxed">
          {isIOS ? (
            <p>
              No Safari (iPhone ou iPad), toque no botão <strong className="text-[#120E3A] dark:text-[#F4F3FF]">Partilhar</strong> na barra inferior e escolha <strong className="text-[#120E3A] dark:text-[#F4F3FF]">Adicionar ao ecrã principal</strong>.
            </p>
          ) : (
            <p>
              Pode instalar o Viber Social opcionalmente no seu computador ou telemóvel. No Chrome, Edge ou Brave, abra o menu do navegador (ou o ícone de instalação na barra de endereço) e selecione <strong className="text-[#120E3A] dark:text-[#F4F3FF]">Instalar Viber Social</strong>.
            </p>
          )}
          <p className="text-xs">
            Por privacidade, apenas a estrutura pública da aplicação é guardada em cache local. Mensagens privadas nunca ficam em cache público.
          </p>
          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="w-full rounded-lg bg-[#5B18F5] hover:bg-[#4A12CC] dark:bg-[#6A1BFF] dark:text-[#FFFFFF] text-white py-2.5 px-4 text-sm font-semibold transition-colors min-h-[44px]"
          >
            Compreendi
          </button>
        </div>
      </Modal>
    </>
  );
}
