import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  useAccount,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import {
  isAddress,
  isAddressEqual,
  parseEther,
  parseEventLogs,
  zeroAddress,
} from "viem";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/providers";
import {
  FACTORY_ADDRESS,
  INHERITANCE_VAULT_FACTORY_ABI,
  MAX_BENEFICIARIES,
  MAX_DURATION_SECONDS,
} from "@/lib/contracts";
import { downloadVaultCalendarICS } from "@/lib/ics";
import {
  bscScanAddressUrl,
  cn,
  formatDuration,
  shortenAddress,
} from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CasaStepper, type CasaStepItem } from "@/components/ui/casa-stepper";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type TimeUnit = "minutes" | "hours" | "days";
type HeartbeatPreset = "90d" | "180d" | "365d" | "custom";
type DistMode = "lumpsum" | "streaming";
type StreamPreset = "1y" | "5y" | "custom";
type WizardStep = "timer" | "heirs" | "review";

interface HeirRow {
  id: string;
  address: string;
  percent: string;
}

const BPS_DENOMINATOR = 10_000;

const UNIT_MULTIPLIER: Record<TimeUnit, number> = {
  minutes: 60,
  hours: 3600,
  days: 86400,
};

const HEARTBEAT_PRESET_SECONDS: Record<Exclude<HeartbeatPreset, "custom">, number> = {
  "90d": 90 * UNIT_MULTIPLIER.days,
  "180d": 180 * UNIT_MULTIPLIER.days,
  "365d": 365 * UNIT_MULTIPLIER.days,
};

const STREAM_PRESET_SECONDS: Record<Exclude<StreamPreset, "custom">, number> = {
  "1y": 365 * UNIT_MULTIPLIER.days,
  "5y": 5 * 365 * UNIT_MULTIPLIER.days,
};

function parseDurationSeconds(rawValue: string, unit: TimeUnit): number {
  const val = Math.max(0, Number(rawValue) || 0);
  return Math.floor(val * UNIT_MULTIPLIER[unit]);
}

function isValidNonZeroAddress(addr: string): boolean {
  return isAddress(addr) && !isAddressEqual(addr, zeroAddress);
}

interface DurationInputProps {
  value: string;
  onValueChange: (value: string) => void;
  unit: TimeUnit;
  onUnitChange: (unit: TimeUnit) => void;
  ariaLabel: string;
  unitLabels: Record<TimeUnit, string>;
  inputId?: string;
  className?: string;
}

function DurationInput({
  value,
  onValueChange,
  unit,
  onUnitChange,
  ariaLabel,
  unitLabels,
  inputId,
  className,
}: DurationInputProps) {
  return (
    <div className={className}>
      <Input
        id={inputId}
        aria-label={inputId ? undefined : ariaLabel}
        type="number"
        min="1"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        className="font-mono"
      />
      <Select value={unit} onValueChange={(v) => onUnitChange(v as TimeUnit)}>
        <SelectTrigger aria-label={ariaLabel}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="minutes">{unitLabels.minutes}</SelectItem>
          <SelectItem value="hours">{unitLabels.hours}</SelectItem>
          <SelectItem value="days">{unitLabels.days}</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}

interface CreateVaultFormProps {
  onCreatedSuccess: () => void;
}

export function CreateVaultForm({ onCreatedSuccess }: CreateVaultFormProps) {
  const { t } = useLanguage();
  const shouldReduceMotion = useReducedMotion();
  const { address: connectedAddress, isConnected } = useAccount();

  const [step, setStep] = useState<WizardStep>("timer");

  const [initialDeposit, setInitialDeposit] = useState("0.01");
  const [hbPreset, setHbPreset] = useState<HeartbeatPreset>("180d");
  const [hbCustomValue, setHbCustomValue] = useState("2");
  const [hbCustomUnit, setHbCustomUnit] = useState<TimeUnit>("minutes");

  const [graceValue, setGraceValue] = useState("30");
  const [graceUnit, setGraceUnit] = useState<TimeUnit>("days");

  const [distMode, setDistMode] = useState<DistMode>("lumpsum");
  const [streamPreset, setStreamPreset] = useState<StreamPreset>("5y");
  const [streamCustomValue, setStreamCustomValue] = useState("5");
  const [streamCustomUnit, setStreamCustomUnit] = useState<TimeUnit>("minutes");

  const nextHeirIdRef = useRef(3);
  const processedTxHashRef = useRef<string | null>(null);
  const createSuccessTitleRef = useRef(t.createSuccessTitle);
  createSuccessTitleRef.current = t.createSuccessTitle;

  const [fallbackWallet, setFallbackWallet] = useState("");
  const [heirs, setHeirs] = useState<HeirRow[]>([
    { id: "heir-1", address: "", percent: "60" },
    { id: "heir-2", address: "", percent: "40" },
  ]);
  const [minApprovals, setMinApprovals] = useState(2);

  const [deployedVault, setDeployedVault] = useState<{
    address: string;
    lastActive: number;
    heartbeatSec: number;
    graceSec: number;
  } | null>(null);

  const { writeContract, data: txHash, isPending, reset } = useWriteContract();
  const {
    data: receipt,
    isLoading: isConfirming,
    isSuccess: isConfirmed,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    query: {
      enabled: !deployedVault,
      staleTime: Infinity,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  });

  const heartbeatSeconds =
    hbPreset === "custom"
      ? parseDurationSeconds(hbCustomValue, hbCustomUnit)
      : HEARTBEAT_PRESET_SECONDS[hbPreset];

  const graceSeconds = parseDurationSeconds(graceValue, graceUnit);

  const streamingSeconds =
    distMode === "lumpsum"
      ? 0
      : streamPreset === "custom"
        ? parseDurationSeconds(streamCustomValue, streamCustomUnit)
        : STREAM_PRESET_SECONDS[streamPreset];

  useEffect(() => {
    if (!isConfirmed || !receipt) return;
    if (processedTxHashRef.current === receipt.transactionHash) return;

    const factoryLogs = receipt.logs.filter(
      (log) => log.address.toLowerCase() === FACTORY_ADDRESS.toLowerCase()
    );
    const [vaultCreatedLog] = parseEventLogs({
      abi: INHERITANCE_VAULT_FACTORY_ABI,
      eventName: "VaultCreated",
      logs: factoryLogs,
    });
    if (!vaultCreatedLog) return;

    processedTxHashRef.current = receipt.transactionHash;
    setDeployedVault({
      address: vaultCreatedLog.args.vault,
      lastActive: Math.floor(Date.now() / 1000),
      heartbeatSec: Number(vaultCreatedLog.args.heartbeatInterval),
      graceSec: Number(vaultCreatedLog.args.gracePeriodDuration),
    });
    toast.success(createSuccessTitleRef.current);
  }, [isConfirmed, receipt]);

  const { heirBpsList, totalBps, allHeirBpsValid } = useMemo(() => {
    const bpsList: number[] = [];
    let sum = 0;
    let allValid = true;
    for (const h of heirs) {
      const numeric = Number(h.percent);
      const bps = Number.isFinite(numeric) ? Math.round(numeric * 100) : Number.NaN;
      bpsList.push(bps);
      if (Number.isFinite(bps)) {
        sum += bps;
      }
      if (!Number.isFinite(bps) || bps <= 0) {
        allValid = false;
      }
    }
    return { heirBpsList: bpsList, totalBps: sum, allHeirBpsValid: allValid };
  }, [heirs]);

  const allocationComplete = totalBps === BPS_DENOMINATOR && allHeirBpsValid;
  const allocatedPercentDisplay = useMemo(() => {
    const pct = totalBps / 100;
    return totalBps % 100 === 0
      ? String(pct)
      : pct.toFixed(2).replace(/\.?0+$/, "");
  }, [totalBps]);

  const validationError = useMemo(() => {
    if (
      Number.isNaN(heartbeatSeconds) ||
      Number.isNaN(graceSeconds) ||
      heartbeatSeconds <= 0 ||
      graceSeconds <= 0
    ) {
      return t.errInvalidDurations;
    }
    if (
      distMode === "streaming" &&
      (Number.isNaN(streamingSeconds) || streamingSeconds <= 0)
    ) {
      return t.errInvalidDurations;
    }
    if (
      heartbeatSeconds > MAX_DURATION_SECONDS ||
      graceSeconds > MAX_DURATION_SECONDS ||
      (distMode === "streaming" && streamingSeconds > MAX_DURATION_SECONDS)
    ) {
      return t.errMaxDuration;
    }
    if (!isValidNonZeroAddress(fallbackWallet)) {
      return t.errInvalidAddress;
    }
    const ownerLower = connectedAddress?.toLowerCase();
    if (ownerLower && fallbackWallet.toLowerCase() === ownerLower) {
      return t.errFallbackAsOwner;
    }
    if (heirs.length === 0) return t.errInvalidAddress;
    if (heirs.length > MAX_BENEFICIARIES) return t.errTooManyHeirs;

    const seen = new Set<string>();
    for (let i = 0; i < heirs.length; i++) {
      const h = heirs[i];
      if (!isValidNonZeroAddress(h.address)) {
        return t.errInvalidAddress;
      }
      const lower = h.address.toLowerCase();
      if (ownerLower && lower === ownerLower) {
        return t.errOwnerAsHeir;
      }
      if (seen.has(lower)) return t.errDuplicateHeir;
      seen.add(lower);

      const bps = heirBpsList[i];
      if (!Number.isFinite(bps) || bps <= 0) {
        return t.errZeroHeirPercent;
      }
    }
    if (totalBps !== BPS_DENOMINATOR) return t.errPercentSum;
    return null;
  }, [
    heartbeatSeconds,
    graceSeconds,
    distMode,
    streamingSeconds,
    fallbackWallet,
    heirs,
    heirBpsList,
    totalBps,
    connectedAddress,
    t,
  ]);

  const applyTestnetDemo = () => {
    setHbPreset("custom");
    setHbCustomValue("2");
    setHbCustomUnit("minutes");
    setGraceValue("1");
    setGraceUnit("minutes");
    if (distMode === "streaming") {
      setStreamPreset("custom");
      setStreamCustomValue("5");
      setStreamCustomUnit("minutes");
    }
    toast.success(t.quickTestnetApplied);
  };

  const addHeirRow = () => {
    if (heirs.length >= MAX_BENEFICIARIES) return;
    const nextId = `heir-${nextHeirIdRef.current++}`;
    setHeirs((prev) =>
      prev.length >= MAX_BENEFICIARIES
        ? prev
        : [...prev, { id: nextId, address: "", percent: "0" }]
    );
  };

  const removeHeirRow = (id: string) => {
    if (heirs.length <= 1) return;
    const next = heirs.filter((h) => h.id !== id);
    if (next.length === heirs.length) return;
    setHeirs(next);
    setMinApprovals((curr) => Math.min(curr, next.length));
  };

  const updateHeir = (id: string, field: "address" | "percent", value: string) => {
    setHeirs((prev) => {
      const idx = prev.findIndex((h) => h.id === id);
      if (idx === -1 || prev[idx][field] === value) return prev;
      const next = prev.slice();
      next[idx] = { ...prev[idx], [field]: value };
      return next;
    });
  };

  const handleDeploy = () => {
    if (validationError || !isConnected) return;

    const beneficiaryAddresses = heirs.map((h) => h.address as `0x${string}`);
    const percentagesBps = heirBpsList.map((bps) => BigInt(bps));
    const depositWei = parseEther((initialDeposit || "0").trim() || "0");

    writeContract(
      {
        address: FACTORY_ADDRESS,
        abi: INHERITANCE_VAULT_FACTORY_ABI,
        functionName: "createVault",
        args: [
          fallbackWallet as `0x${string}`,
          BigInt(heartbeatSeconds),
          BigInt(graceSeconds),
          BigInt(streamingSeconds),
          BigInt(minApprovals),
          beneficiaryAddresses,
          percentagesBps,
        ],
        value: depositWei,
      },
      {
        onSuccess: () => toast.info(t.toastTxSubmitted),
        onError: (err) => toast.error(err.message.split("\n")[0] || t.toastTxError),
      }
    );
  };

  const unitLabels: Record<TimeUnit, string> = {
    minutes: t.unitMinutes,
    hours: t.unitHours,
    days: t.unitDays,
  };

  const wizardSteps: CasaStepItem<WizardStep>[] = [
    { id: "timer", num: "01", title: t.wizardStep1Title, subtitle: t.wizardStep1Sub },
    { id: "heirs", num: "02", title: t.wizardStep2Title, subtitle: t.wizardStep2Sub },
    { id: "review", num: "03", title: t.wizardStep3Title, subtitle: t.wizardStep3Sub },
  ];

  const showReviewValidationError =
    Boolean(validationError) &&
    (isConnected ||
      !allocationComplete ||
      fallbackWallet.length > 0 ||
      heirs.some((h) => h.address.length > 0));

  if (deployedVault) {
    return (
      <Card className="mx-auto max-w-2xl p-8">
        <CardHeader className="items-center text-center">
          <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#156E66]/20 bg-[#E8F5F1] text-[#156E66]">
            <CheckCircle2 className="size-6 stroke-[1.6]" />
          </div>
          <CardTitle>{t.createSuccessTitle}</CardTitle>
          <CardDescription className="max-w-md pt-1">
            {t.createSuccessBody}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-col gap-1 rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-[#8D877B]">
                {t.vaultAddressLabel}
              </p>
              <p className="mt-0.5 font-mono text-sm font-medium text-[#1C1B18]">
                {deployedVault.address}
              </p>
            </div>
            <a
              href={bscScanAddressUrl(deployedVault.address)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#57534A] hover:text-[#1C1B18]"
            >
              <span>BscScan</span>
              <ExternalLink className="size-3.5 stroke-[1.5]" />
            </a>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button
              type="button"
              variant="jade"
              size="lg"
              onClick={() => {
                downloadVaultCalendarICS({
                  vaultAddress: deployedVault.address,
                  lastActiveTimestamp: deployedVault.lastActive,
                  heartbeatInterval: deployedVault.heartbeatSec,
                  gracePeriodDuration: deployedVault.graceSec,
                });
                toast.success(t.toastIcsExported);
              }}
            >
              <Calendar className="size-4 stroke-[1.5]" />
              <span>{t.exportIcsBtn}</span>
            </Button>

            <Button type="button" variant="primary" size="lg" onClick={onCreatedSuccess}>
              <span>{t.viewMyVaultsBtn}</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                processedTxHashRef.current = null;
                setDeployedVault(null);
                setStep("timer");
                reset();
              }}
            >
              <span>{t.createAnotherBtn}</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mx-auto max-w-3xl p-0">
      <div className="px-6 pt-6 sm:px-8 sm:pt-7">
        <CasaStepper
          steps={wizardSteps}
          activeId={step}
          onChange={setStep}
          layoutId="create-vault-wizard-line"
        />
      </div>

      {/* Focused Step Body (uniform min-height prevents height collapse & scroll jump) */}
      <div className="flex flex-col p-6 sm:min-h-[668px] sm:p-8">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-1 flex-col"
          >
            {step === "timer" && (
              <div className="flex flex-1 flex-col justify-between gap-5">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-editorial text-3xl text-[#1C1B18]">
                        {t.createDepositTimerTitle}
                      </h2>
                      <p className="mt-1 text-sm text-[#787368]">
                        {t.createDepositTimerDesc}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={applyTestnetDemo}
                    >
                      <Sparkles className="size-3.5 stroke-[1.5] text-[#156E66]" />
                      <span>{t.quickTestnetDemo}</span>
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label htmlFor="iv-initial-deposit" className="text-xs font-medium text-[#57534A]">
                        {t.initialDepositLabel}
                      </label>
                      <Input
                        id="iv-initial-deposit"
                        type="number"
                        min="0"
                        step="0.001"
                        value={initialDeposit}
                        onChange={(e) => setInitialDeposit(e.target.value)}
                        placeholder="0.01"
                        className="font-mono"
                      />
                      <p className="text-xs text-[#666157]">{t.initialDepositHint}</p>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="iv-grace-value" className="text-xs font-medium text-[#57534A]">
                        {t.gracePeriodLabel}
                      </label>
                      <DurationInput
                        inputId="iv-grace-value"
                        value={graceValue}
                        onValueChange={setGraceValue}
                        unit={graceUnit}
                        onUnitChange={setGraceUnit}
                        ariaLabel={t.gracePeriodLabel}
                        unitLabels={unitLabels}
                        className="grid grid-cols-2 gap-2"
                      />
                    </div>
                  </div>

                  <div className="space-y-2 rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] px-4 py-3.5">
                    <label className="block text-xs font-medium text-[#57534A]">
                      {t.heartbeatLabel}
                    </label>
                    <div className="flex min-h-10 flex-wrap items-center gap-3">
                      <SegmentedControl
                        layoutId="hb-preset-pill"
                        size="sm"
                        value={hbPreset}
                        onChange={setHbPreset}
                        options={[
                          { value: "90d", label: t.preset90d },
                          { value: "180d", label: t.preset180d },
                          { value: "365d", label: t.preset365d },
                          { value: "custom", label: t.presetCustom },
                        ]}
                      />
                      {hbPreset === "custom" && (
                        <DurationInput
                          value={hbCustomValue}
                          onValueChange={setHbCustomValue}
                          unit={hbCustomUnit}
                          onUnitChange={setHbCustomUnit}
                          ariaLabel={t.heartbeatLabel}
                          unitLabels={unitLabels}
                          className="grid w-56 grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-2"
                        />
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] px-4 py-3.5">
                    <label className="block text-xs font-medium text-[#57534A]">
                      {t.distributionModeLabel}
                    </label>
                    <div>
                      <SegmentedControl
                        layoutId="dist-mode-pill"
                        size="sm"
                        value={distMode}
                        onChange={setDistMode}
                        options={[
                          { value: "lumpsum", label: t.modeLumpSum },
                          { value: "streaming", label: t.modeStreaming },
                        ]}
                      />
                    </div>

                    {distMode === "streaming" && (
                      <div className="space-y-1.5 pt-1">
                        <label className="block text-xs font-medium text-[#57534A]">
                          {t.streamingDurationLabel}
                        </label>
                        <div className="flex min-h-10 flex-wrap items-center gap-3">
                          <SegmentedControl
                            layoutId="stream-preset-pill"
                            size="sm"
                            value={streamPreset}
                            onChange={setStreamPreset}
                            options={[
                              { value: "1y", label: t.preset1y },
                              { value: "5y", label: t.preset5y },
                              { value: "custom", label: t.presetCustom },
                            ]}
                          />
                          {streamPreset === "custom" && (
                            <DurationInput
                              value={streamCustomValue}
                              onValueChange={setStreamCustomValue}
                              unit={streamCustomUnit}
                              onUnitChange={setStreamCustomUnit}
                              ariaLabel={t.streamingDurationLabel}
                              unitLabels={unitLabels}
                              className="grid w-56 grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-2"
                            />
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex justify-end border-t border-[#ECE8DF] pt-5">
                  <Button type="button" variant="primary" size="lg" onClick={() => setStep("heirs")}>
                    <span>{t.btnContinue}</span>
                    <ArrowRight className="size-4 stroke-[1.6]" />
                  </Button>
                </div>
              </div>
            )}

            {step === "heirs" && (
              <div className="flex flex-1 flex-col justify-between gap-6">
                <div className="space-y-6">
                  <div>
                    <h2 className="font-editorial text-3xl text-[#1C1B18]">
                      {t.createHeirsTitle}
                    </h2>
                    <p className="mt-1 text-sm text-[#787368]">{t.createHeirsDesc}</p>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="iv-fallback-wallet" className="text-xs font-medium text-[#57534A]">
                      {t.fallbackWalletLabel}
                    </label>
                    <Input
                      id="iv-fallback-wallet"
                      value={fallbackWallet}
                      onChange={(e) => setFallbackWallet(e.target.value.trim())}
                      placeholder={t.fallbackPlaceholder}
                      className="font-mono text-xs"
                    />
                    <p className="text-xs text-[#666157]">{t.fallbackWalletHint}</p>
                  </div>

                  <div className="space-y-3 rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] p-4">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-[#57534A]">
                        {t.beneficiariesLabel}
                      </label>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={heirs.length >= MAX_BENEFICIARIES}
                        onClick={addHeirRow}
                      >
                        <Plus className="size-3.5 stroke-[1.5]" />
                        <span>{t.addBeneficiary}</span>
                      </Button>
                    </div>

                    <div className="space-y-2.5">
                      {heirs.map((heir, idx) => {
                        const rowBps = heirBpsList[idx];
                        const isRowPercentInvalid = !Number.isFinite(rowBps) || rowBps <= 0;
                        return (
                          <div key={heir.id} className="flex items-center gap-2">
                            <Input
                              value={heir.address}
                              onChange={(e) =>
                                updateHeir(heir.id, "address", e.target.value.trim())
                              }
                              placeholder={t.walletPlaceholder}
                              className="font-mono text-xs"
                            />
                            <div className="relative w-24 shrink-0">
                              <Input
                                type="number"
                                min="0.01"
                                max="100"
                                step="0.01"
                                aria-invalid={isRowPercentInvalid}
                                value={heir.percent}
                                onChange={(e) => updateHeir(heir.id, "percent", e.target.value)}
                                className={cn(
                                  "pr-6 text-right font-mono",
                                  isRowPercentInvalid &&
                                    "border-rose-600/60 focus-visible:border-rose-700 focus-visible:ring-rose-600/15"
                                )}
                              />
                              <span className="pointer-events-none absolute right-3 top-2.5 text-xs text-[#8D877B]">
                                %
                              </span>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              disabled={heirs.length <= 1}
                              onClick={() => removeHeirRow(heir.id)}
                              aria-label="Remove beneficiary"
                              className="text-[#787368] hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Trash2 className="size-4 stroke-[1.5]" />
                            </Button>
                          </div>
                        );
                      })}
                    </div>

                    <div className="space-y-1.5 pt-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#787368]">{t.totalAllocated}</span>
                        <span
                          className={cn(
                            "font-mono font-semibold",
                            allocationComplete ? "text-[#156E66]" : "text-rose-700"
                          )}
                        >
                          {allocatedPercentDisplay}% / 100%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5E0D5]">
                        <div
                          className={cn(
                            "h-full w-full origin-left rounded-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
                            allocationComplete ? "bg-[#156E66]" : "bg-[#787368]"
                          )}
                          style={{
                            transform: `scaleX(${Math.min(1, Math.max(0, totalBps / BPS_DENOMINATOR))})`,
                          }}
                        />
                      </div>
                      {!allHeirBpsValid && (
                        <p role="alert" className="text-xs font-medium text-rose-700">
                          {t.errZeroHeirPercent}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="iv-consensus" className="text-xs font-medium text-[#57534A]">
                      {t.consensusLabel}
                    </label>
                    <div className="flex items-center gap-2.5">
                      <Select
                        value={String(minApprovals)}
                        onValueChange={(v) => setMinApprovals(Number(v))}
                      >
                        <SelectTrigger id="iv-consensus" className="w-24 font-mono">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {heirs.map((_, idx) => (
                            <SelectItem key={idx + 1} value={String(idx + 1)} className="font-mono">
                              {idx + 1}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <span className="text-xs text-[#5F5A50]">
                        {t.consensusOf} {heirs.length} {t.consensusSuffix}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[#ECE8DF] pt-5">
                  <Button type="button" variant="outline" size="lg" onClick={() => setStep("timer")}>
                    <ArrowLeft className="size-4 stroke-[1.6]" />
                    <span>{t.btnBack}</span>
                  </Button>
                  <Button type="button" variant="primary" size="lg" onClick={() => setStep("review")}>
                    <span>{t.btnContinue}</span>
                    <ArrowRight className="size-4 stroke-[1.6]" />
                  </Button>
                </div>
              </div>
            )}

            {step === "review" && (
              <div className="flex flex-1 flex-col justify-between gap-6">
                <div className="space-y-6">
                  <div>
                    <h2 className="font-editorial text-3xl text-[#1C1B18]">
                      {t.summaryTitle}
                    </h2>
                    <p className="mt-1 text-sm text-[#787368]">{t.summaryDesc}</p>
                  </div>

                  <div className="divide-y divide-[#ECE8DF] rounded-2xl border border-[#ECE8DF] bg-[#FAF8F4] px-5 text-xs">
                    <div className="flex items-center justify-between py-3.5">
                      <span className="text-[#787368]">{t.summaryContract}</span>
                      <span className="font-mono font-medium text-[#1C1B18]">
                        {shortenAddress(FACTORY_ADDRESS, 6)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3.5">
                      <span className="text-[#787368]">{t.summaryDeposit}</span>
                      <span className="font-mono font-semibold text-[#1C1B18] tabular-nums">
                        {initialDeposit || "0"} tBNB
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3.5">
                      <span className="text-[#787368]">{t.summaryHeartbeat}</span>
                      <span className="font-mono font-medium text-[#1C1B18]">
                        {formatDuration(heartbeatSeconds)} / {formatDuration(graceSeconds)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3.5">
                      <span className="text-[#787368]">{t.summaryMode}</span>
                      <span className="font-mono font-medium text-[#1C1B18]">
                        {distMode === "lumpsum"
                          ? t.modeLumpLabel
                          : `${t.modeStreamLabel} (${formatDuration(streamingSeconds)})`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3.5">
                      <span className="text-[#787368]">{t.summaryConsensus}</span>
                      <span className="font-mono font-medium text-[#1C1B18]">
                        {minApprovals} / {heirs.length}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3.5">
                      <span className="text-[#787368]">{t.summaryFallback}</span>
                      <span className="font-mono font-medium text-[#1C1B18]">
                        {isAddress(fallbackWallet) ? shortenAddress(fallbackWallet, 6) : "—"}
                      </span>
                    </div>
                  </div>

                  {!isConnected && (
                    <p className="text-center text-xs text-[#787368]">
                      {t.deployConnectHint}
                    </p>
                  )}

                  {showReviewValidationError && (
                    <p
                      role="alert"
                      className="rounded-xl border border-rose-700/20 bg-rose-50 px-4 py-2.5 text-center text-xs font-medium text-rose-800"
                    >
                      {validationError}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ECE8DF] pt-5 sm:flex-nowrap">
                  <Button type="button" variant="outline" size="lg" onClick={() => setStep("heirs")}>
                    <ArrowLeft className="size-4 stroke-[1.6]" />
                    <span>{t.btnBack}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    className="flex-1 sm:flex-none sm:min-w-[200px]"
                    disabled={
                      !isConnected || Boolean(validationError) || isPending || isConfirming
                    }
                    onClick={handleDeploy}
                  >
                    {isPending || isConfirming ? t.deployingBtn : t.deployVaultBtn}
                  </Button>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </Card>
  );
}
