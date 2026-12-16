import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useReadContract } from "wagmi";
import { ExternalLink } from "lucide-react";
import { useLanguage } from "@/providers";
import { FACTORY_ADDRESS, INHERITANCE_VAULT_FACTORY_ABI } from "@/lib/contracts";
import { bscScanAddressUrl, shortenAddress } from "@/lib/utils";
import { Navbar, type NavTab } from "@/components/Navbar";
import { OwnerDashboard } from "@/components/OwnerDashboard";
import { CreateVaultForm } from "@/components/CreateVaultForm";
import { HeirDashboard } from "@/components/HeirDashboard";

export function App() {
  const { t } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<NavTab>("vaults");

  const { data: totalVaults } = useReadContract({
    address: FACTORY_ADDRESS,
    abi: INHERITANCE_VAULT_FACTORY_ABI,
    functionName: "totalVaults",
  });

  return (
    <div className="relative flex min-h-screen flex-col bg-[#F5F3EE] text-[#1C1B18]">
      <Navbar activeTab={activeTab} onTabChange={setActiveTab} />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-24 pt-12 sm:pt-14">
        {/* Centered Symmetrical Casa Editorial Hero */}
        <section className="mx-auto mb-10 max-w-2xl text-center">
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#5F5A50]">
            {t.heroEyebrow}
          </p>
          <h1 className="font-editorial mt-3 text-4xl leading-[1.06] tracking-tight text-[#1C1B18] sm:text-5xl">
            {t.heroTitle}
          </h1>
          <p className="mx-auto mt-3.5 max-w-xl text-sm leading-relaxed text-[#5F5A50]">
            {t.heroSubtitle}
          </p>

          {/* Quiet Symmetrical Protocol Trust Strip (replaces bulky 3-card stat grid) */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-y border-[#E5E0D5] py-3 text-xs text-[#5F5A50]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#156E66]" />
              <span className="font-medium text-[#1C1B18]">{t.networkBadge}</span>
            </span>

            <span className="hidden text-[#D6D1C5] sm:inline">·</span>

            <a
              href={bscScanAddressUrl(FACTORY_ADDRESS)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 transition-colors hover:text-[#1C1B18]"
            >
              <span>{t.statFactory}:</span>
              <span className="font-mono text-[#1C1B18]">
                {shortenAddress(FACTORY_ADDRESS, 5)}
              </span>
              <ExternalLink className="size-3 stroke-[1.5]" />
            </a>

            <span className="hidden text-[#D6D1C5] sm:inline">·</span>

            <span className="inline-flex items-center gap-1.5">
              <span>{t.statVaults}:</span>
              <strong className="font-mono font-semibold text-[#1C1B18] tabular-nums">
                {totalVaults !== undefined ? totalVaults.toString() : "—"}
              </strong>
            </span>

            <span className="hidden text-[#D6D1C5] sm:inline">·</span>

            <span>{t.statFeeValue}</span>
          </div>
        </section>

        {/* Weighted Main Stage Transition */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            {activeTab === "vaults" && (
              <OwnerDashboard onGoCreate={() => setActiveTab("create")} />
            )}
            {activeTab === "create" && (
              <CreateVaultForm onCreatedSuccess={() => setActiveTab("vaults")} />
            )}
            {activeTab === "heir" && <HeirDashboard />}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="border-t border-[#E5E0D5] py-7">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 text-xs text-[#787368]">
          <span>Inheritance Vault · Trustless Self-Custody Legacy</span>
          <a
            href={bscScanAddressUrl(FACTORY_ADDRESS)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 transition-colors hover:text-[#1C1B18]"
          >
            <span className="font-mono">{shortenAddress(FACTORY_ADDRESS, 6)}</span>
            <ExternalLink className="size-3 stroke-[1.5]" />
          </a>
        </div>
      </footer>
    </div>
  );
}

export default App;
