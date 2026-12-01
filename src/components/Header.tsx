import type { WorkflowPage } from '../types/geospatial';

interface HeaderProps {
  currentPage: WorkflowPage;
  onNavigate: (page: WorkflowPage) => void;
  hasAoi: boolean;
  hasPrediction: boolean;
}

export function Header({ currentPage, onNavigate, hasAoi, hasPrediction }: HeaderProps) {
  const navItems: Array<{ id: WorkflowPage; label: string; enabled: boolean }> = [
    { id: 'landing', label: 'Overview', enabled: true },
    { id: 'explorer', label: 'Earth Explorer', enabled: true },
    { id: 'configure', label: 'Configure', enabled: hasAoi },
    { id: 'results', label: 'Results', enabled: hasPrediction },
    { id: 'impact', label: 'Impact', enabled: hasPrediction },
  ];

  const ctaLabel =
    currentPage === 'landing'
      ? 'Earth Explorer'
      : currentPage === 'explorer' && hasAoi
        ? 'Continue Setup'
        : 'New Analysis';

  const handleCtaClick = () => {
    if (currentPage === 'explorer' && hasAoi) {
      onNavigate('configure');
    } else {
      onNavigate('explorer');
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#060B16]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6 py-3.5">
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="font-display text-lg font-bold tracking-tight text-slate-100 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          TerraVision AI
        </button>

        <nav
          aria-label="Workflow navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {navItems.map((item) => {
            const isActive = currentPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={!item.enabled}
                onClick={() => onNavigate(item.id)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'text-cyan-300 font-semibold'
                    : item.enabled
                      ? 'text-slate-300 hover:text-slate-100 cursor-pointer'
                      : 'text-slate-600 cursor-not-allowed'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[15px] h-0.5 bg-cyan-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={handleCtaClick}
          className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {ctaLabel}
        </button>
      </div>
    </header>
  );
}
