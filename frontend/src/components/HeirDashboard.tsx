import { useEffect, useMemo, useRef, useState } from "react";
import { useAccount, useReadContract } from "wagmi";
import { isAddress } from "viem";
import { RefreshCw, Search, ShieldCheck, Wallet } from "lucide-react";
import { useLanguage } from "@/providers";
import { FACTORY_ADDRESS, INHERITANCE_VAULT_FACTORY_ABI } from "@/lib/contracts";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { VaultCard } from "@/components/VaultCard";

export function HeirDashboard() {
  const { t } = useLanguage();
  const { address, isConnected } = useAccount();

  const [manualInput, setManualInput] = useState("");
  const [inspectedVault, setInspectedVault] = useState<`0x${string}` | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshTimerRef = useRef<number | null>(null);

  const {
    data: beneficiaryVaults,
    isLoading,
    isFetching,
    refetch,
  } = useReadContract({
    address: FACTORY_ADDRESS,
    abi: INHERITANCE_VAULT_FACTORY_ABI,
    functionName: "getVaultsByBeneficiary",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(address) },
  });

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);

  const handleRefresh = () => {
    setIsRefreshing(true);
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
    }
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      setIsRefreshing(false);
    }, 550);
    if (address) {
      refetch();
    }
  };

  const allDisplayVaults = useMemo(() => {
    const list = [...(beneficiaryVaults ?? [])];
    if (
      inspectedVault &&
      !list.some((v) => v.toLowerCase() === inspectedVault.toLowerCase())
    ) {
      list.unshift(inspectedVault);
    }
    return list;
  }, [beneficiaryVaults, inspectedVault]);

  const handleInspect = (e: React.FormEvent) => {
    e.preventDefault();
    if (isAddress(manualInput.trim())) {
      setInspectedVault(manualInput.trim() as `0x${string}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Compact Symmetrical Vault Inspector */}
      <Card className="mx-auto max-w-2xl">
        <CardHeader className="text-center">
          <CardTitle>{t.heirInspectTitle}</CardTitle>
          <CardDescription className="mx-auto max-w-lg">
            {t.heirInspectDesc}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleInspect} className="flex flex-col gap-2.5 sm:flex-row">
            <Input
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder={t.inspectPlaceholder}
              className="font-mono text-xs"
            />
            <Button
              type="submit"
              variant="primary"
              disabled={!isAddress(manualInput.trim())}
              className="shrink-0"
            >
              <Search className="size-3.5 stroke-[1.6]" />
              <span>{t.inspectBtn}</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {!isConnected && !inspectedVault ? (
        <Card className="mx-auto max-w-2xl py-10 text-center">
          <CardHeader className="items-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[#E5E0D5] bg-[#FAF8F4] text-[#1C1B18]">
              <Wallet className="size-5 stroke-[1.5]" />
            </div>
            <CardTitle>{t.connectPromptTitle}</CardTitle>
            <CardDescription className="mx-auto max-w-md pt-1">
              {t.connectPromptBody}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : Boolean(address) && isLoading ? (
        <Card className="mx-auto max-w-xl py-10 text-center">
          <p className="text-sm text-[#787368]">{t.loadingVaults}</p>
        </Card>
      ) : allDisplayVaults.length === 0 ? (
        <Card className="mx-auto max-w-xl py-10 text-center">
          <CardHeader className="items-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[#E5E0D5] bg-[#FAF8F4] text-[#1C1B18]">
              <ShieldCheck className="size-5 stroke-[1.5]" />
            </div>
            <CardTitle>{t.noHeirVaultsTitle}</CardTitle>
            <CardDescription className="mx-auto max-w-md pt-1">
              {t.noHeirVaultsBody}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center justify-between px-1">
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-[#787368]">
              {allDisplayVaults.length} {t.tabHeir}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={handleRefresh}>
              <RefreshCw
                className={cn(
                  "size-3.5 stroke-[1.5]",
                  (isRefreshing || isFetching) && "animate-spin"
                )}
              />
              <span>{t.refresh}</span>
            </Button>
          </div>

          <div className="space-y-6">
            {allDisplayVaults.map((vaultAddr) => (
              <VaultCard
                key={vaultAddr}
                vaultAddress={vaultAddr}
                mode="heir"
                onRefreshParent={() => {
                  if (address) refetch();
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
