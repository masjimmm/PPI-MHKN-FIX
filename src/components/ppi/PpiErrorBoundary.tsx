import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class PpiErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'Terjadi kendala saat memuat data aplikasi.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('PpiErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4">
          <div className="glass-card max-w-md w-full p-6 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#F04452]/12 text-[#F04452] flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-extrabold text-[#064B78] font-display">
                Terjadi Gangguan Sementara
              </h2>
              <p className="text-xs text-[#78909C] leading-relaxed">
                Aplikasi menangkap kesalahan saat memproses data. Silakan muat ulang halaman untuk melanjutkan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="glass-btn-primary px-5 py-2.5 text-xs font-bold mx-auto"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
