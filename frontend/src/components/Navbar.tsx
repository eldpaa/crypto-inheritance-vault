import { ConnectButton } from "@rainbow-me/rainbowkit";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronDown, Shield, Wallet } from "lucide-react";
import { useLanguage } from "@/providers";

export type NavTab = "vaults" | "create" | "heir";

interface NavbarProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
}

/**
 * Steady, symmetrical 3-zone Casa floating white pill header (no Dynamic Island).
 * Desktop grid: [1fr_auto_1fr] keeps center navigation mathematically balanced.
 */
export function Navbar({ activeTab, onTabChange }: NavbarProps) {
  const { lang, setLang, t } = useLanguage();
  const shouldReduceMotion = useReducedMotion();

  const navItems: { value: NavTab; label: string }[] = [
    { value: "vaults", label: t.tabMyVaults },
    { value: "create", label: t.tabCreate },
    { value: "heir", label: t.tabHeir },
  ];

  return (
    <header className="sticky top-4 z-40 mx-auto w-full max-w-5xl px-4">
      <nav className="flex h-14 items-center justify-between gap-3 rounded-full border border-[#E5E0D5] bg-white/88 px-3.5 shadow-[0_4px_24px_rgba(28,27,24,0.05)] backdrop-blur-md md:grid md:grid-cols-[1fr_auto_1fr]">
        {/* Left Identity */}
        <div className="flex min-w-0 items-center gap-2.5 pl-1">
          <button
            type="button"
            onClick={() => onTabChange("vaults")}
            className="flex min-w-0 items-center gap-2.5 cursor-pointer focus-visible:outline-none"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1C1B18] text-[#F5F3EE]">
              <Shield className="size-4 stroke-[1.6]" />
            </div>
            <span className="font-editorial truncate text-xl tracking-tight text-[#1C1B18]">
              {t.appTitle}
            </span>
          </button>
        </div>

        {/* Center Unified Navigation (Desktop) */}
        <div
          role="tablist"
          aria-label="Primary navigation"
          className="hidden items-center gap-1 rounded-full bg-[#F2EFE8] p-1 md:inline-flex"
        >
          {navItems.map((item) => {
            const active = activeTab === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onTabChange(item.value)}
                className={`relative z-10 inline-flex h-8 items-center justify-center rounded-full px-4 text-xs font-medium whitespace-nowrap transition-[color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] cursor-pointer focus-visible:outline-none ${
                  active
                    ? "text-[#1C1B18]"
                    : "text-[#787368] hover:text-[#1C1B18]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="casa-main-nav-pill"
                    transition={
                      shouldReduceMotion
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 300, damping: 30, mass: 0.9 }
                    }
                    className="absolute inset-0 -z-10 rounded-full bg-white shadow-[0_1px_4px_rgba(28,27,24,0.08)]"
                  />
                )}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right Controls (GPU-Composited Zero-Shift EN/ID + Fixed-Width Wallet Pill) */}
        <div className="flex shrink-0 items-center justify-end gap-2">
          <div
            role="tablist"
            aria-label="Language"
            className="relative grid h-8 w-[68px] shrink-0 grid-cols-2 items-center rounded-full border border-[#E5E0D5] bg-[#EFECE5]/85 p-0.5 select-none"
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute left-0.5 top-0.5 h-[26px] w-[31px] rounded-full bg-white shadow-[0_1px_4px_rgba(28,27,24,0.09)] transition-transform duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
                lang === "en" ? "translate-x-0" : "translate-x-[31px]"
              }`}
            />
            {(["en", "id"] as const).map((code) => {
              const active = lang === code;
              return (
                <button
                  key={code}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setLang(code)}
                  className={`relative z-10 flex h-full w-full items-center justify-center rounded-full text-[11px] font-medium uppercase tracking-wide transition-colors duration-150 active:scale-[0.96] cursor-pointer focus-visible:outline-none ${
                    active ? "text-[#1C1B18]" : "text-[#666157] hover:text-[#1C1B18]"
                  }`}
                >
                  {code.toUpperCase()}
                </button>
              );
            })}
          </div>

          <div id="wallet-connect-wrapper" className="flex shrink-0 items-center">
            <ConnectButton.Custom>
              {({
                account,
                chain,
                openAccountModal,
                openChainModal,
                openConnectModal,
                mounted,
              }) => {
                const connected = mounted && account && chain;

                if (!connected) {
                  return (
                    <button
                      type="button"
                      onClick={openConnectModal}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-[#1C1B18] px-3.5 text-xs font-medium text-[#F5F3EE] shadow-[0_2px_8px_rgba(28,27,24,0.12)] transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#312F2A] active:scale-[0.97] cursor-pointer whitespace-nowrap sm:w-[164px] sm:px-4"
                    >
                      <Wallet className="size-3.5 shrink-0 stroke-[1.6]" />
                      <span className="sm:hidden">{t.connectShort}</span>
                      <span className="hidden sm:inline">{t.connectWallet}</span>
                    </button>
                  );
                }

                if (chain.unsupported) {
                  return (
                    <button
                      type="button"
                      onClick={openChainModal}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-rose-700/25 bg-rose-50 px-3.5 text-xs font-medium text-rose-800 transition-[transform,background-color] duration-150 hover:bg-rose-100/70 active:scale-[0.97] cursor-pointer whitespace-nowrap"
                    >
                      <span>{t.wrongNetwork}</span>
                    </button>
                  );
                }

                return (
                  <button
                    type="button"
                    onClick={openAccountModal}
                    title={account.displayName}
                    className="inline-flex h-9 items-center gap-2 rounded-full border border-[#E5E0D5] bg-[#FAF8F4] px-3.5 text-xs font-medium text-[#1C1B18] transition-[transform,background-color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#EFECE5] active:scale-[0.97] cursor-pointer whitespace-nowrap"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[#156E66]" />
                    <span className="font-mono tracking-tight">{account.displayName}</span>
                    <ChevronDown className="hidden size-3 stroke-[1.5] text-[#787368] sm:inline-block" />
                  </button>
                );
              }}
            </ConnectButton.Custom>
          </div>
        </div>
      </nav>

      {/* Symmetrical Mobile Navigation Strip (< md) */}
      <div className="mt-2.5 flex justify-center md:hidden">
        <div
          role="tablist"
          aria-label="Mobile navigation"
          className="inline-flex items-center gap-1 rounded-full border border-[#E5E0D5] bg-white/90 p-1 shadow-[0_2px_12px_rgba(28,27,24,0.04)] backdrop-blur-md"
        >
          {navItems.map((item) => {
            const active = activeTab === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onTabChange(item.value)}
                className={`relative z-10 inline-flex h-8 items-center justify-center rounded-full px-3.5 text-xs font-medium whitespace-nowrap transition-colors active:scale-[0.97] cursor-pointer ${
                  active ? "text-[#1C1B18]" : "text-[#787368]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="casa-mobile-nav-pill"
                    transition={
                      shouldReduceMotion
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 300, damping: 30, mass: 0.9 }
                    }
                    className="absolute inset-0 -z-10 rounded-full bg-[#EFECE5]"
                  />
                )}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
