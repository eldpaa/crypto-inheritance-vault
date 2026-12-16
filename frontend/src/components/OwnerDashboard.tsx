import { useEffect, useRef, useState } from "react";
import { useAccount, useReadContract } from "wagmi";
import { Plus, RefreshCw, Shield, Wallet } from "lucide-react";
import { useLanguage } from "@/providers";
import { FACTORY_ADDRESS, INHERITANCE_VAULT_FACTORY_ABI } from "@/lib/contracts";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { VaultCard } from "@/components/VaultCard";

interface OwnerDashboardProps {
  onGoCreate: () => void;
}

export function OwnerDashboard({ onGoCreate }: OwnerDashboardProps) {
  const { t } = useLanguage();
  const { address, isConnected } = useAccount();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshTimerRef = useRef<number | null>(null);

  const {
    data: vaults,
    isLoading,
    isFetching,
    refetch,
  } = useReadContract({
    address: FACTORY_ADDRESS,
    abi: INHERITANCE_VAULT_FACTORY_ABI,
    functionName: "getVaultsByOwner",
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
    refetch();
  };

  if (!isConnected) {
    return (
      <Card className="mx-auto max-w-xl py-10 text-center">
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
    );
  }

  if (isLoading) {
    return (
      <Card className="mx-auto max-w-xl py-10 text-center">
        <p className="text-sm text-[#787368]">{t.loadingVaults}</p>
      </Card>
    );
  }

  const ownedList = vaults ?? [];

  if (ownedList.length === 0) {
    return (
      <Card className="mx-auto max-w-xl py-10 text-center">
        <CardHeader className="items-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[#E5E0D5] bg-[#FAF8F4] text-[#1C1B18]">
            <Shield className="size-5 stroke-[1.5]" />
          </div>
          <CardTitle>{t.noOwnedVaultsTitle}</CardTitle>
          <CardDescription className="mx-auto max-w-md pt-1">
            {t.noOwnedVaultsBody}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center">
          <Button type="button" variant="primary" size="lg" onClick={onGoCreate}>
            <Plus className="size-4 stroke-[1.6]" />
            <span>{t.goToCreate}</span>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between px-1">
        <p className="text-xs font-medium uppercase tracking-[0.12em] text-[#787368]">
          {ownedList.length} {t.tabMyVaults}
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
        {[...ownedList].reverse().map((vaultAddr) => (
          <VaultCard
            key={vaultAddr}
            vaultAddress={vaultAddr}
            mode="owner"
            onRefreshParent={() => refetch()}
          />
        ))}
      </div>
    </div>
  );
}
