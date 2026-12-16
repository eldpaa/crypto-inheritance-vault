import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import NumberFlow from "@number-flow/react";
import {
  useAccount,
  useBalance,
  useReadContract,
  useReadContracts,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { formatEther, formatUnits, isAddress, parseEther, parseUnits } from "viem";
import {
  Activity,
  Calendar,
  Check,
  Coins,
  ExternalLink,
  HeartPulse,
  Lock,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Unlock,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/providers";
import {
  ERC20_ABI,
  FALLBACK_DELAY_SECONDS,
  INHERITANCE_VAULT_ABI,
  NATIVE_TOKEN_ADDRESS,
  VaultStatus,
} from "@/lib/contracts";
import { downloadVaultCalendarICS } from "@/lib/ics";
import {
  bscScanAddressUrl,
  cn,
  formatBps,
  formatDuration,
  shortenAddress,
} from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CasaStepper, type CasaStepItem } from "@/components/ui/casa-stepper";
import {
  AdaptiveCountdown,
  RadialCountdownRing,
} from "@/components/ui/adaptive-countdown";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { HoldButton } from "@/components/ui/hold-button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface VaultCardProps {
  vaultAddress: `0x${string}`;
  mode: "owner" | "heir";
  onRefreshParent?: () => void;
}

interface BeneficiaryInfo {
  walletAddress: `0x${string}`;
  percentageBps: bigint;
  exists: boolean;
}

type VaultSection = "keys" | "heartbeat" | "legacy";

function TokenOptionLabel({
  tokenAddress,
  vaultAddress,
}: {
  tokenAddress: `0x${string}`;
  vaultAddress: `0x${string}`;
}) {
  const isNative = tokenAddress.toLowerCase() === NATIVE_TOKEN_ADDRESS.toLowerCase();
  const { data: symbol } = useReadContract({
    address: tokenAddress,
    abi: ERC20_ABI,
    functionName: "symbol",
    query: { enabled: !isNative },
  });
  const { data: bal } = useReadContract({
    address: tokenAddress,
    abi: ERC20_ABI,
    functionName: "balanceOf",
    args: [vaultAddress],
    query: { enabled: !isNative },
  });
  const { data: decimals } = useReadContract({
    address: tokenAddress,
    abi: ERC20_ABI,
    functionName: "decimals",
    query: { enabled: !isNative },
  });

  if (isNative) return <>Native tBNB</>;
  const dec = Number(decimals ?? 18);
  const formatted = bal !== undefined ? Number(formatUnits(bal, dec)).toFixed(4) : "0";
  return (
    <>
      {symbol || shortenAddress(tokenAddress)} ({formatted})
    </>
  );
}

export function VaultCard({ vaultAddress, mode, onRefreshParent }: VaultCardProps) {
  const { t, lang } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const { address: userAddress } = useAccount();

  const [section, setSection] = useState<VaultSection>(
    mode === "heir" ? "legacy" : "heartbeat"
  );
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [selectedToken, setSelectedToken] = useState<`0x${string}`>(NATIVE_TOKEN_ADDRESS);

  // Top-up dialog states
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [topUpMode, setTopUpMode] = useState<"native" | "erc20">("native");
  const [nativeTopUpAmount, setNativeTopUpAmount] = useState("0.01");
  const [erc20Address, setErc20Address] = useState("");
  const [erc20Amount, setErc20Amount] = useState("100");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => {
      window.clearInterval(id);
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);

  const vaultReads = useReadContracts({
    allowFailure: true,
    contracts: [
      { address: vaultAddress, abi: INHERITANCE_VAULT_ABI, functionName: "owner" },
      { address: vaultAddress, abi: INHERITANCE_VAULT_ABI, functionName: "fallbackWallet" },
      { address: vaultAddress, abi: INHERITANCE_VAULT_ABI, functionName: "heartbeatInterval" },
      { address: vaultAddress, abi: INHERITANCE_VAULT_ABI, functionName: "gracePeriodDuration" },
      { address: vaultAddress, abi: INHERITANCE_VAULT_ABI, functionName: "streamingDuration" },
      { address: vaultAddress, abi: INHERITANCE_VAULT_ABI, functionName: "minApprovalsRequired" },
      { address: vaultAddress, abi: INHERITANCE_VAULT_ABI, functionName: "status" },
      { address: vaultAddress, abi: INHERITANCE_VAULT_ABI, functionName: "lastActiveTimestamp" },
      { address: vaultAddress, abi: INHERITANCE_VAULT_ABI, functionName: "claimStartTime" },
      { address: vaultAddress, abi: INHERITANCE_VAULT_ABI, functionName: "approvalCount" },
      { address: vaultAddress, abi: INHERITANCE_VAULT_ABI, functionName: "getBeneficiaries" },
      { address: vaultAddress, abi: INHERITANCE_VAULT_ABI, functionName: "getTrackedTokens" },
      { address: vaultAddress, abi: INHERITANCE_VAULT_ABI, functionName: "consensusReachedAt" },
    ],
  });

  const { data: nativeBalance, refetch: refetchNativeBalance } = useBalance({
    address: vaultAddress,
  });

  const { data: userHeirInfo, refetch: refetchUserHeir } = useReadContract({
    address: vaultAddress,
    abi: INHERITANCE_VAULT_ABI,
    functionName: "beneficiaries",
    args: userAddress ? [userAddress] : undefined,
    query: { enabled: Boolean(userAddress) },
  });

  const { data: userHasApproved, refetch: refetchUserApproved } = useReadContract({
    address: vaultAddress,
    abi: INHERITANCE_VAULT_ABI,
    functionName: "hasApprovedClaim",
    args: userAddress ? [userAddress] : undefined,
    query: { enabled: Boolean(userAddress) },
  });

  const { data: claimableData, refetch: refetchClaimable } = useReadContract({
    address: vaultAddress,
    abi: INHERITANCE_VAULT_ABI,
    functionName: "getClaimableAmount",
    args: userAddress ? [userAddress, selectedToken] : undefined,
    query: { enabled: Boolean(userAddress) },
  });

  const isSelectedNative =
    selectedToken.toLowerCase() === NATIVE_TOKEN_ADDRESS.toLowerCase();

  const { data: selectedTokenDecimals } = useReadContract({
    address: selectedToken,
    abi: ERC20_ABI,
    functionName: "decimals",
    query: { enabled: !isSelectedNative },
  });

  const { data: selectedTokenSymbol } = useReadContract({
    address: selectedToken,
    abi: ERC20_ABI,
    functionName: "symbol",
    query: { enabled: !isSelectedNative },
  });

  const validErc20Input = isAddress(erc20Address);
  const { data: erc20Decimals } = useReadContract({
    address: validErc20Input ? (erc20Address as `0x${string}`) : undefined,
    abi: ERC20_ABI,
    functionName: "decimals",
    query: { enabled: validErc20Input },
  });

  const { data: erc20Allowance, refetch: refetchAllowance } = useReadContract({
    address: validErc20Input ? (erc20Address as `0x${string}`) : undefined,
    abi: ERC20_ABI,
    functionName: "allowance",
    args: userAddress ? [userAddress, vaultAddress] : undefined,
    query: { enabled: validErc20Input && Boolean(userAddress) },
  });

  const { writeContract, data: txHash, isPending } = useWriteContract();
  const { isLoading: isConfirming, isSuccess: isConfirmed } =
    useWaitForTransactionReceipt({ hash: txHash });

  const refetchAll = () => {
    vaultReads.refetch();
    refetchNativeBalance();
    refetchUserHeir();
    refetchUserApproved();
    refetchClaimable();
    refetchAllowance();
    onRefreshParent?.();
  };

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
    }
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      setIsRefreshing(false);
    }, 550);
    refetchAll();
  };

  useEffect(() => {
    if (isConfirmed) {
      refetchAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConfirmed]);

  const results = vaultReads.data;
  const vaultOwner = results?.[0]?.result as `0x${string}` | undefined;
  const fallbackWallet = results?.[1]?.result as `0x${string}` | undefined;
  const heartbeatInterval = Number((results?.[2]?.result as bigint | undefined) ?? 0n);
  const gracePeriodDuration = Number((results?.[3]?.result as bigint | undefined) ?? 0n);
  const streamingDuration = Number((results?.[4]?.result as bigint | undefined) ?? 0n);
  const minApprovalsRequired = Number((results?.[5]?.result as bigint | undefined) ?? 1n);
  const storedStatus = Number((results?.[6]?.result as number | undefined) ?? 0);
  const lastActiveTimestamp = Number((results?.[7]?.result as bigint | undefined) ?? 0n);
  const claimStartTime = Number((results?.[8]?.result as bigint | undefined) ?? 0n);
  const approvalCount = Number((results?.[9]?.result as bigint | undefined) ?? 0n);
  const beneficiaryList = (results?.[10]?.result as BeneficiaryInfo[] | undefined) ?? [];
  const trackedTokens = (results?.[11]?.result as `0x${string}`[] | undefined) ?? [];
  const consensusReachedAtEntry = results?.[12];
  const hasConsensusReachedAt = consensusReachedAtEntry?.status === "success";
  const consensusReachedAt =
    consensusReachedAtEntry?.status === "success"
      ? Number(consensusReachedAtEntry.result ?? 0n)
      : 0;

  const effectiveStatus = useMemo(() => {
    if (storedStatus === VaultStatus.Terminated || storedStatus === VaultStatus.Claimable) {
      return storedStatus;
    }
    if (lastActiveTimestamp === 0) return storedStatus;
    if (nowSec >= lastActiveTimestamp + heartbeatInterval + gracePeriodDuration) {
      return VaultStatus.Claimable;
    }
    if (nowSec >= lastActiveTimestamp + heartbeatInterval) {
      return VaultStatus.GracePeriod;
    }
    return VaultStatus.Active;
  }, [storedStatus, lastActiveTimestamp, heartbeatInterval, gracePeriodDuration, nowSec]);

  const isOwner =
    Boolean(userAddress && vaultOwner) &&
    userAddress!.toLowerCase() === vaultOwner!.toLowerCase();
  const isFallback =
    Boolean(userAddress && fallbackWallet) &&
    userAddress!.toLowerCase() === fallbackWallet!.toLowerCase();
  const isHeir = Boolean(userHeirInfo?.[2]);

  const statusMeta = useMemo(() => {
    if (effectiveStatus === VaultStatus.Active) {
      return { label: t.statusActive, variant: "active" as const, dot: "bg-[#156E66]", ring: "#156E66" };
    }
    if (effectiveStatus === VaultStatus.GracePeriod) {
      return { label: t.statusGrace, variant: "warning" as const, dot: "bg-[#B45309]", ring: "#D97706" };
    }
    if (effectiveStatus === VaultStatus.Claimable) {
      return { label: t.statusClaimable, variant: "claimable" as const, dot: "bg-[#1C1B18]", ring: "#1C1B18" };
    }
    return { label: t.statusTerminated, variant: "terminated" as const, dot: "bg-[#8D877B]", ring: "#A39E93" };
  }, [effectiveStatus, t]);

  const secondsToGrace = Math.max(0, lastActiveTimestamp + heartbeatInterval - nowSec);
  const secondsToClaimable = Math.max(
    0,
    lastActiveTimestamp + heartbeatInterval + gracePeriodDuration - nowSec
  );

  const activeCountdownSeconds =
    effectiveStatus === VaultStatus.Active
      ? secondsToGrace
      : effectiveStatus === VaultStatus.GracePeriod
      ? secondsToClaimable
      : 0;

  const ringData = useMemo(() => {
    const isId = lang === "id";
    if (effectiveStatus === VaultStatus.Claimable) {
      return {
        progress: 1,
        value: 0,
        unit: isId ? "SIAP KLAIM" : "UNLOCKED",
        staticLabel: isId ? "TERBUKA" : "OPEN",
      };
    }
    if (effectiveStatus === VaultStatus.Terminated) {
      return { progress: 0.05, value: 0, unit: isId ? "SELESAI" : "ENDED", staticLabel: "—" };
    }
    const total =
      effectiveStatus === VaultStatus.Active
        ? Math.max(1, heartbeatInterval)
        : Math.max(1, gracePeriodDuration);
    const rem = activeCountdownSeconds;
    const progress = rem / total;

    if (rem >= 86400) {
      return {
        progress,
        value: Math.ceil(rem / 86400),
        unit: isId ? "HARI" : "DAYS",
        staticLabel: undefined,
      };
    }
    if (rem >= 3600) {
      return {
        progress,
        value: Math.ceil(rem / 3600),
        unit: isId ? "JAM" : "HOURS",
        staticLabel: undefined,
      };
    }
    if (rem >= 60) {
      return {
        progress,
        value: Math.floor(rem / 60),
        unit: isId ? "MENIT" : "MINS",
        staticLabel: undefined,
      };
    }
    return {
      progress,
      value: rem,
      unit: isId ? "DETIK" : "SECS",
      staticLabel: undefined,
    };
  }, [effectiveStatus, heartbeatInterval, gracePeriodDuration, activeCountdownSeconds, lang]);

  const consensusReached = approvalCount >= minApprovalsRequired;

  const fallbackUnlockTimestamp = useMemo(() => {
    const baseStart =
      claimStartTime > 0
        ? claimStartTime
        : lastActiveTimestamp + heartbeatInterval + gracePeriodDuration;
    const baseFallbackUnlock = baseStart + FALLBACK_DELAY_SECONDS;
    const timelyStreamingConsensus = hasConsensusReachedAt
      ? streamingDuration > 0 &&
        consensusReached &&
        consensusReachedAt > 0 &&
        consensusReachedAt < baseFallbackUnlock
      : streamingDuration > 0 && consensusReached;
    if (timelyStreamingConsensus) {
      return baseFallbackUnlock + streamingDuration;
    }
    return baseFallbackUnlock;
  }, [
    claimStartTime,
    lastActiveTimestamp,
    heartbeatInterval,
    gracePeriodDuration,
    streamingDuration,
    consensusReached,
    hasConsensusReachedAt,
    consensusReachedAt,
  ]);

  const secondsToFallback = Math.max(0, fallbackUnlockTimestamp - nowSec);
  const txBusy = isPending || isConfirming;

  const submitVaultTx = (
    fnName: string,
    args: readonly unknown[] = [],
    value: bigint = 0n,
    successMsg?: string,
    onDone?: () => void
  ) => {
    writeContract(
      {
        address: vaultAddress,
        abi: INHERITANCE_VAULT_ABI,
        functionName: fnName as never,
        args: args as never,
        value,
      },
      {
        onSuccess: () => {
          toast.success(successMsg || t.toastTxSubmitted);
          onDone?.();
        },
        onError: (err) => toast.error(err.message.split("\n")[0] || t.toastTxError),
      }
    );
  };

  const parsedErc20Amount = useMemo(() => {
    try {
      const dec = Number(erc20Decimals ?? 18);
      return parseUnits((erc20Amount || "0").trim() || "0", dec);
    } catch {
      return 0n;
    }
  }, [erc20Amount, erc20Decimals]);

  const needsAllowance =
    validErc20Input && parsedErc20Amount > 0n && (erc20Allowance ?? 0n) < parsedErc20Amount;

  const handleApproveErc20 = () => {
    if (!validErc20Input || parsedErc20Amount <= 0n) return;
    writeContract(
      {
        address: erc20Address as `0x${string}`,
        abi: ERC20_ABI,
        functionName: "approve",
        args: [vaultAddress, parsedErc20Amount],
      },
      {
        onSuccess: () => toast.info(t.toastTxSubmitted),
        onError: (err) => toast.error(err.message.split("\n")[0] || t.toastTxError),
      }
    );
  };

  const assetDecimals = isSelectedNative ? 18 : Number(selectedTokenDecimals ?? 18);
  const assetSymbol = isSelectedNative ? "tBNB" : selectedTokenSymbol || "TOKEN";
  const grossClaimable = claimableData?.[0] ?? 0n;
  const feeClaimable = claimableData?.[1] ?? 0n;
  const netClaimable = claimableData?.[2] ?? 0n;

  const numericNativeBalance = nativeBalance
    ? Number(formatEther(nativeBalance.value))
    : 0;

  const steps: CasaStepItem<VaultSection>[] = [
    { id: "keys", num: "01", title: t.stepKeysTitle, subtitle: t.stepKeysSub },
    { id: "heartbeat", num: "02", title: t.stepHeartbeatTitle, subtitle: t.stepHeartbeatSub },
    { id: "legacy", num: "03", title: t.stepLegacyTitle, subtitle: t.stepLegacySub },
  ];

  if (vaultReads.isLoading) {
    return (
      <Card className="p-8">
        <div className="h-44 animate-pulse rounded-2xl bg-[#FAF8F4]" />
      </Card>
    );
  }

  return (
    <Card className="p-0">
      {/* Symmetrical Top Vault Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 px-6 pb-5 pt-6 sm:flex-nowrap sm:px-8">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={statusMeta.variant}>
              <span className={cn("h-1.5 w-1.5 rounded-full", statusMeta.dot)} />
              {statusMeta.label}
            </Badge>
            <Badge variant="neutral">
              {streamingDuration === 0
                ? t.modeLumpLabel
                : `${t.modeStreamLabel} · ${formatDuration(streamingDuration)}`}
            </Badge>
            {isOwner && <Badge variant="neutral">{t.roleOwner}</Badge>}
            {isHeir && <Badge variant="neutral">{t.roleHeir}</Badge>}
            {isFallback && <Badge variant="neutral">{t.roleFallback}</Badge>}
          </div>

          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2 className="font-editorial text-3xl text-[#1C1B18]">
              {t.vaultAddressLabel}
            </h2>
            <a
              href={bscScanAddressUrl(vaultAddress)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-xs text-[#787368] transition-colors hover:text-[#1C1B18]"
            >
              <span>{shortenAddress(vaultAddress, 6)}</span>
              <ExternalLink className="size-3 stroke-[1.5]" />
            </a>
          </div>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-3">
          <div className="text-right">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#8D877B]">
              {t.nativeBalanceLabel}
            </p>
            <div className="mt-0.5 flex items-baseline justify-end gap-1 font-mono">
              <NumberFlow
                value={numericNativeBalance}
                format={{ minimumFractionDigits: 4, maximumFractionDigits: 4 }}
                className="text-2xl font-semibold tracking-tight text-[#1C1B18] tabular-nums"
              />
              <span className="text-xs font-normal text-[#787368]">tBNB</span>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleManualRefresh}
            aria-label={t.refresh}
          >
            <RefreshCw
              className={cn(
                "size-4 stroke-[1.5]",
                (isRefreshing || vaultReads.isFetching) && "animate-spin"
              )}
            />
          </Button>
        </div>
      </div>

      {/* Casa 01 · 02 · 03 Animated Progress Underline Stepper */}
      <div className="px-6 sm:px-8">
        <CasaStepper
          steps={steps}
          activeId={section}
          onChange={setSection}
          layoutId={`vault-stepper-line-${vaultAddress}`}
        />
      </div>

      {/* Focused, Airy, Symmetrical 50/50 Stage (stable min-height avoids scroll jump) */}
      <div className="p-6 sm:p-8 md:min-h-[340px]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={section}
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* ==================== 01. VAULT & KEYS ==================== */}
            {section === "keys" && (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {/* Left Column: Protected Assets & Top Up */}
                <div className="flex flex-col justify-between space-y-5 rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] p-5">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#57534A]">
                        <Coins className="size-3.5 stroke-[1.6]" />
                        {t.nativeBalanceLabel}
                      </span>
                      <span className="font-mono text-xs text-[#787368]">BSC Testnet</span>
                    </div>

                    <div className="rounded-xl border border-[#E5E0D5] bg-white px-4 py-3.5">
                      <div className="flex items-baseline justify-between">
                        <span className="text-xs text-[#787368]">Native tBNB</span>
                        <span className="font-mono text-lg font-semibold text-[#1C1B18] tabular-nums">
                          {numericNativeBalance.toFixed(4)} tBNB
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-medium text-[#57534A]">
                        {t.trackedTokensLabel} ({trackedTokens.length})
                      </p>
                      {trackedTokens.length === 0 ? (
                        <p className="text-xs leading-relaxed text-[#8D877B]">
                          {t.noTrackedTokens}
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {trackedTokens.map((tok) => (
                            <span
                              key={tok}
                              className="inline-flex items-center rounded-full border border-[#E5E0D5] bg-white px-3 py-1 font-mono text-xs text-[#1C1B18]"
                            >
                              <TokenOptionLabel
                                tokenAddress={tok}
                                vaultAddress={vaultAddress}
                              />
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {mode === "owner" && isOwner && effectiveStatus < VaultStatus.Claimable && (
                    <Dialog open={topUpOpen} onOpenChange={setTopUpOpen}>
                      <DialogTrigger asChild>
                        <Button type="button" variant="primary" className="w-full">
                          <PlusCircle className="size-4 stroke-[1.6]" />
                          <span>{t.topUpBtn}</span>
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>{t.topUpTitle}</DialogTitle>
                          <DialogDescription>{t.topUpDesc}</DialogDescription>
                        </DialogHeader>
                        <div className="mt-5 space-y-4">
                          <SegmentedControl
                            layoutId={`topup-mode-${vaultAddress}`}
                            size="sm"
                            value={topUpMode}
                            onChange={setTopUpMode}
                            options={[
                              { value: "native", label: t.topUpNativeTab },
                              { value: "erc20", label: t.topUpErc20Tab },
                            ]}
                          />

                          {topUpMode === "native" ? (
                            <div className="space-y-3.5">
                              <div className="space-y-1.5">
                                <label className="text-xs font-medium text-[#57534A]">
                                  {t.amountLabel} (tBNB)
                                </label>
                                <Input
                                  type="number"
                                  min="0"
                                  step="0.001"
                                  value={nativeTopUpAmount}
                                  onChange={(e) => setNativeTopUpAmount(e.target.value)}
                                  className="font-mono"
                                />
                              </div>
                              <Button
                                type="button"
                                variant="primary"
                                className="w-full"
                                disabled={txBusy || Number(nativeTopUpAmount) <= 0}
                                onClick={() =>
                                  submitVaultTx(
                                    "deposit",
                                    [],
                                    parseEther(nativeTopUpAmount || "0"),
                                    t.toastTopUpSuccess,
                                    () => setTopUpOpen(false)
                                  )
                                }
                              >
                                {t.depositNativeBtn}
                              </Button>
                            </div>
                          ) : (
                            <div className="space-y-3.5">
                              <div className="space-y-1.5">
                                <label className="text-xs font-medium text-[#57534A]">
                                  {t.tokenAddressLabel}
                                </label>
                                <Input
                                  value={erc20Address}
                                  onChange={(e) => setErc20Address(e.target.value.trim())}
                                  placeholder="0x..."
                                  className="font-mono text-xs"
                                />
                              </div>
                              <div className="space-y-1.5">
                                <label className="text-xs font-medium text-[#57534A]">
                                  {t.amountLabel}
                                </label>
                                <Input
                                  type="number"
                                  min="0"
                                  value={erc20Amount}
                                  onChange={(e) => setErc20Amount(e.target.value)}
                                  className="font-mono"
                                />
                              </div>

                              {needsAllowance ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="w-full"
                                  disabled={txBusy}
                                  onClick={handleApproveErc20}
                                >
                                  {t.approveTokenBtn}
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  variant="primary"
                                  className="w-full"
                                  disabled={txBusy || !validErc20Input || parsedErc20Amount <= 0n}
                                  onClick={() =>
                                    submitVaultTx(
                                      "depositERC20",
                                      [erc20Address as `0x${string}`, parsedErc20Amount],
                                      0n,
                                      t.toastTopUpSuccess,
                                      () => setTopUpOpen(false)
                                    )
                                  }
                                >
                                  {t.depositTokenBtn}
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      </DialogContent>
                    </Dialog>
                  )}
                </div>

                {/* Right Column: Heirs & Fallback Keys */}
                <div className="flex flex-col justify-between space-y-4 rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] p-5">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#57534A]">
                        <Users className="size-3.5 stroke-[1.6]" />
                        {t.keyHeirLabel} ({approvalCount}/{minApprovalsRequired})
                      </span>
                      <span className="text-xs text-[#787368]">
                        {beneficiaryList.length} {t.roleHeir}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {beneficiaryList.map((b) => (
                        <div
                          key={b.walletAddress}
                          className="flex items-center justify-between rounded-xl border border-[#E5E0D5] bg-white px-3.5 py-2.5 text-xs"
                        >
                          <span className="font-mono text-[#57534A]">
                            {shortenAddress(b.walletAddress, 6)}
                          </span>
                          <span className="font-mono font-semibold text-[#1C1B18] tabular-nums">
                            {formatBps(b.percentageBps)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-[#E5E0D5] bg-white px-3.5 py-2.5 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[#57534A]">
                      <ShieldCheck className="size-3.5 stroke-[1.5] text-[#156E66]" />
                      {t.keyFallbackLabel}
                    </span>
                    <span className="font-mono text-[#1C1B18]">
                      {shortenAddress(fallbackWallet, 5)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== 02. HEARTBEAT ==================== */}
            {section === "heartbeat" && (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {/* Left Column: Calm Radial Countdown Ring + Adaptive NumberFlow */}
                <div className="flex flex-col justify-between rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] p-6">
                  <div className="flex items-center gap-5">
                    <RadialCountdownRing
                      progress={ringData.progress}
                      value={ringData.value}
                      unitLabel={ringData.unit}
                      staticLabel={ringData.staticLabel}
                      strokeColor={statusMeta.ring}
                      size={112}
                    />
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8D877B]">
                        {effectiveStatus === VaultStatus.Active
                          ? t.nextGraceIn
                          : effectiveStatus === VaultStatus.GracePeriod
                          ? t.unlocksIn
                          : t.unlockedAt}
                      </p>

                      {effectiveStatus === VaultStatus.Active ||
                      effectiveStatus === VaultStatus.GracePeriod ? (
                        <AdaptiveCountdown totalSeconds={activeCountdownSeconds} />
                      ) : (
                        <p className="font-mono text-base font-semibold text-[#1C1B18]">
                          {claimStartTime > 0
                            ? new Date(claimStartTime * 1000).toLocaleDateString()
                            : statusMeta.label}
                        </p>
                      )}

                      <p className="text-xs text-[#787368]">
                        {formatDuration(heartbeatInterval)} / {formatDuration(gracePeriodDuration)}
                      </p>
                    </div>
                  </div>

                  <p className="mt-5 border-t border-[#E5E0D5] pt-4 text-xs leading-relaxed text-[#726D63]">
                    {effectiveStatus === VaultStatus.Active
                      ? t.heartbeatActiveNote
                      : effectiveStatus === VaultStatus.GracePeriod
                      ? t.heartbeatGraceNote
                      : effectiveStatus === VaultStatus.Claimable
                      ? t.heartbeatClaimableNote
                      : t.heartbeatTerminatedNote}
                  </p>
                </div>

                {/* Right Column: Casa Key Health Rows + Ping & Calendar Actions */}
                <div className="flex flex-col justify-between space-y-5">
                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#57534A]">
                      {t.keyHealthHeading}
                    </p>

                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#1C1B18]">
                          {t.keyOwnerLabel}
                        </p>
                        <p className="truncate text-xs text-[#787368]">{t.keyOwnerSub}</p>
                      </div>
                      <Badge
                        variant={
                          effectiveStatus === VaultStatus.Active
                            ? "active"
                            : effectiveStatus === VaultStatus.GracePeriod
                            ? "warning"
                            : "neutral"
                        }
                      >
                        {effectiveStatus === VaultStatus.Active
                          ? t.keyHealthyBadge
                          : effectiveStatus === VaultStatus.GracePeriod
                          ? t.keyGraceBadge
                          : statusMeta.label}
                      </Badge>
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#1C1B18]">
                          {t.keyHeirLabel} ({approvalCount} / {minApprovalsRequired})
                        </p>
                        <p className="truncate text-xs text-[#787368]">
                          {consensusReached ? t.consensusReady : t.consensusPending}
                        </p>
                      </div>
                      <Badge variant={consensusReached ? "active" : "neutral"}>
                        {t.keyArmedBadge}
                      </Badge>
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#1C1B18]">
                          {t.keyFallbackLabel}
                        </p>
                        <p className="truncate font-mono text-xs text-[#787368]">
                          {shortenAddress(fallbackWallet, 6)}
                        </p>
                      </div>
                      <Badge variant="neutral">{t.keyStandbyBadge}</Badge>
                    </div>
                  </div>

                  {mode === "owner" && isOwner && effectiveStatus !== VaultStatus.Terminated && (
                    <div className="flex flex-wrap items-center gap-2.5">
                      {effectiveStatus < VaultStatus.Claimable && (
                        <Button
                          type="button"
                          variant={
                            effectiveStatus === VaultStatus.GracePeriod ? "jade" : "primary"
                          }
                          size="lg"
                          className="flex-1"
                          disabled={txBusy}
                          onClick={() => submitVaultTx("ping", [], 0n, t.toastPingSuccess)}
                        >
                          <HeartPulse className="size-4 stroke-[1.6]" />
                          <span>{txBusy ? t.pingingBtn : t.pingBtn}</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        onClick={() => {
                          downloadVaultCalendarICS({
                            vaultAddress,
                            lastActiveTimestamp,
                            heartbeatInterval,
                            gracePeriodDuration,
                          });
                          toast.success(t.toastIcsExported);
                        }}
                      >
                        <Calendar className="size-4 stroke-[1.5]" />
                        <span>{t.exportIcsBtn}</span>
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== 03. LEGACY & VETO ==================== */}
            {section === "legacy" && (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {/* Left Column: Casa Vertical Dashed Safeguard Path */}
                <div className="rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] p-5">
                  <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-[#57534A]">
                    {t.safeguardPathHeading}
                  </p>

                  <div className="relative space-y-4 pl-6 before:absolute before:bottom-3 before:left-[7px] before:top-3 before:w-[1.5px] before:border-l before:border-dashed before:border-[#D4CFC3]">
                    {[
                      {
                        done: true,
                        title: t.pathStep1Title,
                        sub: t.pathStep1Sub,
                      },
                      {
                        done: effectiveStatus >= VaultStatus.GracePeriod,
                        title: t.pathStep2Title,
                        sub: t.pathStep2Sub,
                      },
                      {
                        done: effectiveStatus >= VaultStatus.Claimable && consensusReached,
                        title: t.pathStep3Title,
                        sub: `${approvalCount} / ${minApprovalsRequired} · ${t.pathStep3Sub}`,
                      },
                      {
                        done: effectiveStatus === VaultStatus.Terminated,
                        title: t.pathStep4Title,
                        sub: t.pathStep4Sub,
                      },
                    ].map((node) => (
                      <div key={node.title} className="relative">
                        <span
                          className={cn(
                            "absolute -left-6 top-0.5 flex h-4 w-4 items-center justify-center rounded-full border",
                            node.done
                              ? "border-[#156E66] bg-[#156E66] text-white"
                              : "border-[#CFC9BB] bg-white"
                          )}
                        >
                          {node.done && <Check className="size-2.5 stroke-[2.5]" />}
                        </span>
                        <p className="text-sm font-medium text-[#1C1B18]">{node.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#787368]">
                          {node.sub}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right Column: Owner Master Veto OR Heir Claim / Fallback */}
                <div className="flex flex-col justify-between space-y-4">
                  {mode === "owner" && isOwner ? (
                    <div className="flex h-full flex-col justify-between space-y-5 rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] p-5">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#57534A]">
                            <Lock className="size-3.5 stroke-[1.6]" />
                            {t.revokeTitle}
                          </span>
                          <span className="font-mono text-xs text-[#787368]">0% Fee</span>
                        </div>
                        <p className="text-xs leading-relaxed text-[#726D63]">
                          {t.revokeDesc}
                        </p>
                      </div>

                      {effectiveStatus !== VaultStatus.Terminated ? (
                        <HoldButton
                          label={t.revokeHoldLabel}
                          disabled={txBusy}
                          onComplete={() =>
                            submitVaultTx("emergencyRevoke", [], 0n, t.revokeSuccess)
                          }
                        />
                      ) : (
                        <Badge variant="terminated" className="w-fit">
                          {t.statusTerminated}
                        </Badge>
                      )}
                    </div>
                  ) : (
                    <div className="flex h-full flex-col justify-between space-y-4 rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] p-5">
                      {effectiveStatus !== VaultStatus.Claimable ? (
                        <div className="my-auto space-y-2 text-center py-4">
                          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border border-[#E5E0D5] bg-white text-[#57534A]">
                            <Lock className="size-4 stroke-[1.5]" />
                          </div>
                          <p className="text-sm font-semibold text-[#1C1B18]">
                            {t.awaitingUnlockTitle}
                          </p>
                          <p className="mx-auto max-w-xs text-xs leading-relaxed text-[#787368]">
                            {t.awaitingUnlockBody}
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {storedStatus !== VaultStatus.Claimable && (
                            <Button
                              type="button"
                              variant="outline"
                              className="w-full"
                              disabled={txBusy}
                              onClick={() =>
                                submitVaultTx(
                                  "checkAndUpdateStatus",
                                  [],
                                  0n,
                                  t.toastSyncSuccess
                                )
                              }
                            >
                              <Unlock className="size-4 stroke-[1.5]" />
                              <span>{t.syncStatusBtn}</span>
                            </Button>
                          )}

                          {isHeir && (
                            <div className="space-y-3.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1C1B18]">
                                  <Activity className="size-3.5 stroke-[1.5] text-[#156E66]" />
                                  {t.consensusProgress}: {approvalCount}/{minApprovalsRequired}
                                </span>
                                {userHasApproved ? (
                                  <Badge variant="active">
                                    <Check className="size-3 stroke-[2]" />
                                    {t.approvedBadge}
                                  </Badge>
                                ) : (
                                  <Button
                                    type="button"
                                    variant="jade"
                                    size="sm"
                                    disabled={txBusy}
                                    onClick={() =>
                                      submitVaultTx(
                                        "approveClaim",
                                        [],
                                        0n,
                                        t.toastApproveSuccess
                                      )
                                    }
                                  >
                                    {t.approveClaimBtn}
                                  </Button>
                                )}
                              </div>

                              <div className="space-y-1.5">
                                <label className="text-xs font-medium text-[#57534A]">
                                  {t.assetSelectorLabel}
                                </label>
                                <Select
                                  value={selectedToken}
                                  onValueChange={(v) => setSelectedToken(v as `0x${string}`)}
                                >
                                  <SelectTrigger aria-label={t.assetSelectorLabel}>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value={NATIVE_TOKEN_ADDRESS}>
                                      Native tBNB
                                    </SelectItem>
                                    {trackedTokens.map((tok) => (
                                      <SelectItem key={tok} value={tok} className="font-mono text-xs">
                                        {shortenAddress(tok, 6)}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>

                              <div className="space-y-1.5 rounded-xl border border-[#E5E0D5] bg-white p-3.5 text-xs">
                                <div className="flex justify-between text-[#787368]">
                                  <span>{t.grossLabel}</span>
                                  <span className="font-mono text-[#1C1B18] tabular-nums">
                                    {Number(
                                      formatUnits(grossClaimable, assetDecimals)
                                    ).toFixed(4)}{" "}
                                    {assetSymbol}
                                  </span>
                                </div>
                                <div className="flex justify-between text-[#787368]">
                                  <span>{t.feeLabel}</span>
                                  <span className="font-mono text-[#57534A] tabular-nums">
                                    -
                                    {Number(
                                      formatUnits(feeClaimable, assetDecimals)
                                    ).toFixed(4)}{" "}
                                    {assetSymbol}
                                  </span>
                                </div>
                                <div className="flex justify-between border-t border-[#ECE8DF] pt-1.5 font-semibold text-[#1C1B18]">
                                  <span>{t.netLabel}</span>
                                  <span className="font-mono tabular-nums">
                                    {Number(
                                      formatUnits(netClaimable, assetDecimals)
                                    ).toFixed(4)}{" "}
                                    {assetSymbol}
                                  </span>
                                </div>
                              </div>

                              <Button
                                type="button"
                                variant="primary"
                                className="w-full"
                                disabled={
                                  txBusy || !consensusReached || grossClaimable === 0n
                                }
                                onClick={() =>
                                  submitVaultTx(
                                    streamingDuration > 0 ? "streamWithdraw" : "claim",
                                    [selectedToken],
                                    0n,
                                    t.toastClaimSuccess
                                  )
                                }
                              >
                                {grossClaimable === 0n
                                  ? t.nothingToClaim
                                  : streamingDuration > 0
                                  ? t.streamWithdrawBtn
                                  : t.claimBtn}
                              </Button>
                            </div>
                          )}

                          {isFallback && (
                            <div className="space-y-3 border-t border-[#E5E0D5] pt-3.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-[#1C1B18]">
                                  {t.fallbackPanelTitle}
                                </span>
                                <Badge variant={secondsToFallback === 0 ? "active" : "neutral"}>
                                  {secondsToFallback === 0
                                    ? t.fallbackReady
                                    : t.fallbackLockedUntil}
                                </Badge>
                              </div>
                              {secondsToFallback > 0 && (
                                <AdaptiveCountdown totalSeconds={secondsToFallback} />
                              )}
                              <Button
                                type="button"
                                variant="outline"
                                className="w-full"
                                disabled={txBusy || secondsToFallback > 0}
                                onClick={() =>
                                  submitVaultTx(
                                    "claimFallback",
                                    [selectedToken],
                                    0n,
                                    t.toastClaimSuccess
                                  )
                                }
                              >
                                {t.claimFallbackBtn} ({assetSymbol})
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </Card>
  );
}
