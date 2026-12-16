import React, { type ErrorInfo, type ReactNode } from "react";

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

function clearSessionWalletCache(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (
        key.startsWith("wagmi.") ||
        key.startsWith("rk-") ||
        key.startsWith("wc@2") ||
        key.toLowerCase().includes("walletconnect")
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in restricted/private browser contexts.
  }
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error("AppErrorBoundary caught an unexpected render error:", error, errorInfo);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleResetAndReload = (): void => {
    clearSessionWalletCache();
    window.location.reload();
  };

  render(): ReactNode {
    const { hasError, error } = this.state;
    if (!hasError) {
      return this.props.children;
    }

    const message =
      error?.message?.trim() || "Terjadi kesalahan tak terduga saat merender antarmuka.";

    return (
      <div
        role="alert"
        className="min-h-screen bg-[#F5F3EE] text-[#1C1B18] flex items-center justify-center p-6"
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          backgroundColor: "#F5F3EE",
          color: "#1C1B18",
        }}
      >
        <div
          className="w-full max-w-md rounded-2xl border border-[#E5E0D5] bg-[#FFFFFF] p-7 shadow-sm"
          style={{
            width: "100%",
            maxWidth: "448px",
            borderRadius: "16px",
            border: "1px solid #E5E0D5",
            padding: "28px",
            backgroundColor: "#FFFFFF",
            color: "#1C1B18",
          }}
        >
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#787368]">
            Pemulihan Aplikasi
          </p>
          <h1 className="font-editorial mt-2 text-2xl text-[#1C1B18]">
            Tampilan mengalami gangguan
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#57534A]">
            Aplikasi berhenti merespons karena error saat render. Anda dapat memuat ulang halaman
            atau mereset cache sesi wallet lokal sebelum memuat ulang.
          </p>

          <div
            className="mt-4 rounded-xl border border-[#ECE8DF] bg-[#FAF8F4] px-3.5 py-2.5 font-mono text-xs text-[#57534A] break-words"
            style={{
              marginTop: "16px",
              borderRadius: "12px",
              border: "1px solid #ECE8DF",
              backgroundColor: "#FAF8F4",
              padding: "10px 14px",
              overflowWrap: "anywhere",
              maxHeight: "140px",
              overflow: "auto",
            }}
          >
            {message}
          </div>

          <div
            className="mt-6 flex flex-col gap-2.5 sm:flex-row"
            style={{ marginTop: "24px", display: "flex", flexWrap: "wrap", gap: "10px" }}
          >
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex flex-1 items-center justify-center rounded-xl bg-[#1C1B18] px-4 py-2.5 text-sm font-medium text-[#F5F3EE] transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: "#1C1B18",
                color: "#F5F3EE",
                border: "1px solid #1C1B18",
                borderRadius: "12px",
                padding: "10px 16px",
                cursor: "pointer",
              }}
            >
              Muat Ulang Halaman
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="inline-flex flex-1 items-center justify-center rounded-xl border border-[#E5E0D5] bg-[#FFFFFF] px-4 py-2.5 text-sm font-medium text-[#1C1B18] transition-colors hover:bg-[#FAF8F4] cursor-pointer"
              style={{
                backgroundColor: "#FFFFFF",
                color: "#1C1B18",
                border: "1px solid #E5E0D5",
                borderRadius: "12px",
                padding: "10px 16px",
                cursor: "pointer",
              }}
            >
              Reset Cache Sesi &amp; Muat Ulang
            </button>
          </div>
        </div>
      </div>
    );
  }
}
