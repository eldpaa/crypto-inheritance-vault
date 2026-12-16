export const DEFAULT_FACTORY_ADDRESS =
  "0x3D16d0B1B9337A37dce0a407FE823Eae5B18dD3F" as const;

export const FACTORY_ADDRESS = (
  import.meta.env.VITE_FACTORY_ADDRESS || DEFAULT_FACTORY_ADDRESS
) as `0x${string}`;

export const NATIVE_TOKEN_ADDRESS =
  "0x0000000000000000000000000000000000000000" as `0x${string}`;

export const FALLBACK_DELAY_SECONDS = 365 * 86400;
export const MAX_BENEFICIARIES = 20;
export const MAX_DURATION_SECONDS = 100 * 365 * 86400;

export const VaultStatus = {
  Active: 0,
  GracePeriod: 1,
  Claimable: 2,
  Terminated: 3,
} as const;

export type VaultStatusValue = (typeof VaultStatus)[keyof typeof VaultStatus];

export const INHERITANCE_VAULT_FACTORY_ABI = [
  {
    type: "constructor",
    inputs: [
      { name: "_protocolFeeRecipient", type: "address" },
      { name: "_protocolFeeBps", type: "uint256" },
    ],
    stateMutability: "nonpayable",
  },
  // Custom Errors
  {
    type: "error",
    name: "InvalidAddress",
    inputs: [],
  },
  {
    type: "error",
    name: "InvalidFeeBps",
    inputs: [],
  },
  {
    type: "error",
    name: "OnlyPendingProtocolAdmin",
    inputs: [],
  },
  {
    type: "error",
    name: "OnlyProtocolAdmin",
    inputs: [],
  },
  // Events
  {
    type: "event",
    name: "ProtocolAdminTransferStarted",
    anonymous: false,
    inputs: [
      { name: "currentAdmin", type: "address", indexed: true },
      { name: "pendingAdmin", type: "address", indexed: true },
    ],
  },
  {
    type: "event",
    name: "ProtocolAdminTransferred",
    anonymous: false,
    inputs: [
      { name: "oldAdmin", type: "address", indexed: true },
      { name: "newAdmin", type: "address", indexed: true },
    ],
  },
  {
    type: "event",
    name: "ProtocolFeeBpsUpdated",
    anonymous: false,
    inputs: [
      { name: "oldFeeBps", type: "uint256", indexed: false },
      { name: "newFeeBps", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ProtocolFeeRecipientUpdated",
    anonymous: false,
    inputs: [
      { name: "oldRecipient", type: "address", indexed: true },
      { name: "newRecipient", type: "address", indexed: true },
    ],
  },
  {
    type: "event",
    name: "VaultCreated",
    anonymous: false,
    inputs: [
      { name: "vault", type: "address", indexed: true },
      { name: "owner", type: "address", indexed: true },
      { name: "fallbackWallet", type: "address", indexed: true },
      { name: "heartbeatInterval", type: "uint256", indexed: false },
      { name: "gracePeriodDuration", type: "uint256", indexed: false },
      { name: "streamingDuration", type: "uint256", indexed: false },
      { name: "minApprovalsRequired", type: "uint256", indexed: false },
      { name: "initialDepositNative", type: "uint256", indexed: false },
    ],
  },
  // Functions
  {
    type: "function",
    name: "MAX_FEE_BPS",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "acceptProtocolAdmin",
    inputs: [],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "allVaults",
    inputs: [{ name: "", type: "uint256" }],
    outputs: [{ name: "", type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "createVault",
    inputs: [
      { name: "_fallbackWallet", type: "address" },
      { name: "_heartbeatInterval", type: "uint256" },
      { name: "_gracePeriodDuration", type: "uint256" },
      { name: "_streamingDuration", type: "uint256" },
      { name: "_minApprovalsRequired", type: "uint256" },
      { name: "_beneficiaries", type: "address[]" },
      { name: "_percentagesBps", type: "uint256[]" },
    ],
    outputs: [{ name: "vaultAddress", type: "address" }],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "getAllVaults",
    inputs: [],
    outputs: [{ name: "", type: "address[]" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getAllVaultsPaginated",
    inputs: [
      { name: "offset", type: "uint256" },
      { name: "limit", type: "uint256" },
    ],
    outputs: [
      { name: "vaults", type: "address[]" },
      { name: "total", type: "uint256" },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getVaultsByBeneficiary",
    inputs: [{ name: "_beneficiary", type: "address" }],
    outputs: [{ name: "", type: "address[]" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getVaultsByBeneficiaryPaginated",
    inputs: [
      { name: "_beneficiary", type: "address" },
      { name: "offset", type: "uint256" },
      { name: "limit", type: "uint256" },
    ],
    outputs: [
      { name: "vaults", type: "address[]" },
      { name: "total", type: "uint256" },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getVaultsByOwner",
    inputs: [{ name: "_owner", type: "address" }],
    outputs: [{ name: "", type: "address[]" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getVaultsByOwnerPaginated",
    inputs: [
      { name: "_owner", type: "address" },
      { name: "offset", type: "uint256" },
      { name: "limit", type: "uint256" },
    ],
    outputs: [
      { name: "vaults", type: "address[]" },
      { name: "total", type: "uint256" },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "pendingProtocolAdmin",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "protocolAdmin",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "protocolFeeBps",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "protocolFeeRecipient",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "setProtocolFeeBps",
    inputs: [{ name: "_newFeeBps", type: "uint256" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "setProtocolFeeRecipient",
    inputs: [{ name: "_newRecipient", type: "address" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "totalVaults",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "transferProtocolAdmin",
    inputs: [{ name: "_newAdmin", type: "address" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
] as const;

export const INHERITANCE_VAULT_ABI = [
  {
    type: "constructor",
    inputs: [
      { name: "_owner", type: "address" },
      { name: "_fallbackWallet", type: "address" },
      { name: "_protocolFeeRecipient", type: "address" },
      { name: "_protocolFeeBps", type: "uint256" },
      { name: "_heartbeatInterval", type: "uint256" },
      { name: "_gracePeriodDuration", type: "uint256" },
      { name: "_streamingDuration", type: "uint256" },
      { name: "_minApprovalsRequired", type: "uint256" },
      { name: "_beneficiaries", type: "address[]" },
      { name: "_percentagesBps", type: "uint256[]" },
    ],
    stateMutability: "payable",
  },
  // Custom Errors
  {
    type: "error",
    name: "AlreadyApproved",
    inputs: [],
  },
  {
    type: "error",
    name: "ConsensusNotReached",
    inputs: [],
  },
  {
    type: "error",
    name: "DuplicateBeneficiary",
    inputs: [],
  },
  {
    type: "error",
    name: "FallbackDelayNotElapsed",
    inputs: [{ name: "unlockTime", type: "uint256" }],
  },
  {
    type: "error",
    name: "InvalidAddress",
    inputs: [],
  },
  {
    type: "error",
    name: "InvalidAmount",
    inputs: [],
  },
  {
    type: "error",
    name: "InvalidBeneficiaries",
    inputs: [],
  },
  {
    type: "error",
    name: "InvalidDuration",
    inputs: [],
  },
  {
    type: "error",
    name: "InvalidFeeBps",
    inputs: [],
  },
  {
    type: "error",
    name: "InvalidPercentageSum",
    inputs: [],
  },
  {
    type: "error",
    name: "InvalidThreshold",
    inputs: [],
  },
  {
    type: "error",
    name: "NativeTransferFailed",
    inputs: [],
  },
  {
    type: "error",
    name: "NothingToClaim",
    inputs: [],
  },
  {
    type: "error",
    name: "OnlyBeneficiary",
    inputs: [],
  },
  {
    type: "error",
    name: "OnlyFallbackWallet",
    inputs: [],
  },
  {
    type: "error",
    name: "OnlyOwner",
    inputs: [],
  },
  {
    type: "error",
    name: "OnlyProtocolFeeRecipient",
    inputs: [],
  },
  {
    type: "error",
    name: "ReentrancyGuardReentrantCall",
    inputs: [],
  },
  {
    type: "error",
    name: "SafeERC20FailedOperation",
    inputs: [{ name: "token", type: "address" }],
  },
  {
    type: "error",
    name: "StreamingNotEnabled",
    inputs: [],
  },
  {
    type: "error",
    name: "TooManyBeneficiaries",
    inputs: [],
  },
  {
    type: "error",
    name: "TooManyTrackedTokens",
    inputs: [],
  },
  {
    type: "error",
    name: "VaultAlreadyClaimable",
    inputs: [],
  },
  {
    type: "error",
    name: "VaultAlreadyTerminated",
    inputs: [],
  },
  {
    type: "error",
    name: "VaultNotClaimable",
    inputs: [],
  },
  {
    type: "error",
    name: "VaultNotTerminated",
    inputs: [],
  },
  // Events
  {
    type: "event",
    name: "ClaimApproved",
    anonymous: false,
    inputs: [
      { name: "beneficiary", type: "address", indexed: true },
      { name: "approvals", type: "uint256", indexed: false },
      { name: "required", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ConsensusReached",
    anonymous: false,
    inputs: [{ name: "timestamp", type: "uint256", indexed: false }],
  },
  {
    type: "event",
    name: "Deposited",
    anonymous: false,
    inputs: [
      { name: "sender", type: "address", indexed: true },
      { name: "token", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "EmergencyRevoked",
    anonymous: false,
    inputs: [
      { name: "owner", type: "address", indexed: true },
      { name: "nativeReturned", type: "uint256", indexed: false },
      { name: "timestamp", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "FallbackClaimed",
    anonymous: false,
    inputs: [
      { name: "fallbackWallet", type: "address", indexed: true },
      { name: "token", type: "address", indexed: true },
      { name: "grossAmount", type: "uint256", indexed: false },
      { name: "feeAmount", type: "uint256", indexed: false },
      { name: "netAmount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "FundsClaimed",
    anonymous: false,
    inputs: [
      { name: "beneficiary", type: "address", indexed: true },
      { name: "token", type: "address", indexed: true },
      { name: "grossAmount", type: "uint256", indexed: false },
      { name: "feeAmount", type: "uint256", indexed: false },
      { name: "netAmount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "Pinged",
    anonymous: false,
    inputs: [
      { name: "owner", type: "address", indexed: true },
      { name: "timestamp", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ProtocolFeesWithdrawn",
    anonymous: false,
    inputs: [
      { name: "feeRecipient", type: "address", indexed: true },
      { name: "to", type: "address", indexed: true },
      { name: "token", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "StatusChanged",
    anonymous: false,
    inputs: [
      { name: "oldStatus", type: "uint8", indexed: false },
      { name: "newStatus", type: "uint8", indexed: false },
    ],
  },
  {
    type: "event",
    name: "TokenSweepFailed",
    anonymous: false,
    inputs: [
      { name: "token", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "VaultUnlocked",
    anonymous: false,
    inputs: [{ name: "claimStartTime", type: "uint256", indexed: false }],
  },
  // Functions
  {
    type: "function",
    name: "BPS_DENOMINATOR",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "FALLBACK_DELAY",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "MAX_BENEFICIARIES",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "MAX_DURATION",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "MAX_FEE_BPS",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "MAX_TRACKED_TOKENS",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "accruedProtocolFees",
    inputs: [{ name: "", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "approvalCount",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "approveClaim",
    inputs: [],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "beneficiaries",
    inputs: [{ name: "", type: "address" }],
    outputs: [
      { name: "walletAddress", type: "address" },
      { name: "percentageBps", type: "uint256" },
      { name: "exists", type: "bool" },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "beneficiaryList",
    inputs: [{ name: "", type: "uint256" }],
    outputs: [{ name: "", type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "checkAndUpdateStatus",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "claim",
    inputs: [{ name: "token", type: "address" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "claimFallback",
    inputs: [{ name: "token", type: "address" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "claimStartTime",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "claimedByBeneficiary",
    inputs: [
      { name: "", type: "address" },
      { name: "", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "consensusReachedAt",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "deposit",
    inputs: [],
    outputs: [],
    stateMutability: "payable",
  },
  {
    type: "function",
    name: "depositERC20",
    inputs: [
      { name: "token", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "emergencyRevoke",
    inputs: [],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "emergencyRevokeToken",
    inputs: [{ name: "token", type: "address" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "fallbackWallet",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getBeneficiaries",
    inputs: [],
    outputs: [
      {
        name: "list",
        type: "tuple[]",
        components: [
          { name: "walletAddress", type: "address" },
          { name: "percentageBps", type: "uint256" },
          { name: "exists", type: "bool" },
        ],
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getClaimableAmount",
    inputs: [
      { name: "beneficiary", type: "address" },
      { name: "token", type: "address" },
    ],
    outputs: [
      { name: "grossAmount", type: "uint256" },
      { name: "feeAmount", type: "uint256" },
      { name: "netAmount", type: "uint256" },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getEffectiveStatus",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getTrackedTokens",
    inputs: [],
    outputs: [{ name: "", type: "address[]" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "gracePeriodDuration",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "hasApprovedClaim",
    inputs: [{ name: "", type: "address" }],
    outputs: [{ name: "", type: "bool" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "heartbeatInterval",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "isTokenTracked",
    inputs: [{ name: "", type: "address" }],
    outputs: [{ name: "", type: "bool" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "lastActiveTimestamp",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "minApprovalsRequired",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "owner",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "ping",
    inputs: [],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "protocolFeeBps",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "protocolFeeRecipient",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "status",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "streamWithdraw",
    inputs: [{ name: "token", type: "address" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "streamingDuration",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "timeUntilClaimable",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "timeUntilGracePeriod",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "totalClaimedPerToken",
    inputs: [{ name: "", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "trackedTokens",
    inputs: [{ name: "", type: "uint256" }],
    outputs: [{ name: "", type: "address" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "withdrawProtocolFees",
    inputs: [
      { name: "token", type: "address" },
      { name: "to", type: "address" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "receive",
    stateMutability: "payable",
  },
] as const;

export const ERC20_ABI = [
  {
    type: "function",
    name: "approve",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "allowance",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "balanceOf",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "symbol",
    inputs: [],
    outputs: [{ name: "", type: "string" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "decimals",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
    stateMutability: "view",
  },
] as const;
