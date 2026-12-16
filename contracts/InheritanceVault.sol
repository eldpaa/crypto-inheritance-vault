// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title InheritanceVault
/// @notice Self-custody crypto inheritance vault with heartbeat dead-man switch, grace period,
///         M-of-N beneficiary consensus, lump-sum or linear streaming, fallback safeguard, and owner emergency veto.
contract InheritanceVault is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant BPS_DENOMINATOR = 10_000;
    uint256 public constant MAX_FEE_BPS = 50; // 0.5% max success fee
    uint256 public constant FALLBACK_DELAY = 365 days;
    uint256 public constant MAX_TRACKED_TOKENS = 20;
    uint256 public constant MAX_BENEFICIARIES = 20;
    uint256 public constant MAX_DURATION = 100 * 365 days;

    enum VaultStatus {
        Active,
        GracePeriod,
        Claimable,
        Terminated
    }

    struct Beneficiary {
        address walletAddress;
        uint256 percentageBps;
        bool exists;
    }

    address public immutable owner;
    address public immutable fallbackWallet;
    address public immutable protocolFeeRecipient;
    uint256 public immutable protocolFeeBps;
    uint256 public immutable heartbeatInterval;
    uint256 public immutable gracePeriodDuration;
    uint256 public immutable streamingDuration; // 0 = lump-sum, >0 = linear streaming in seconds
    uint256 public immutable minApprovalsRequired;

    VaultStatus public status;
    uint256 public lastActiveTimestamp;
    uint256 public claimStartTime;
    uint256 public approvalCount;
    uint256 public consensusReachedAt;

    mapping(address => Beneficiary) public beneficiaries;
    address[] public beneficiaryList;
    mapping(address => bool) public hasApprovedClaim;

    // token == address(0) denotes native coin (tBNB / ETH)
    mapping(address => mapping(address => uint256)) public claimedByBeneficiary;
    mapping(address => uint256) public totalClaimedPerToken;
    mapping(address => uint256) public accruedProtocolFees;

    address[] public trackedTokens;
    mapping(address => bool) public isTokenTracked;

    error OnlyOwner();
    error OnlyBeneficiary();
    error OnlyFallbackWallet();
    error OnlyProtocolFeeRecipient();
    error InvalidAddress();
    error InvalidFeeBps();
    error InvalidDuration();
    error InvalidBeneficiaries();
    error InvalidThreshold();
    error DuplicateBeneficiary();
    error InvalidPercentageSum();
    error InvalidAmount();
    error VaultAlreadyTerminated();
    error VaultNotTerminated();
    error VaultAlreadyClaimable();
    error VaultNotClaimable();
    error StreamingNotEnabled();
    error AlreadyApproved();
    error ConsensusNotReached();
    error NothingToClaim();
    error FallbackDelayNotElapsed(uint256 unlockTime);
    error NativeTransferFailed();
    error TooManyTrackedTokens();
    error TooManyBeneficiaries();

    event Deposited(address indexed sender, address indexed token, uint256 amount);
    event Pinged(address indexed owner, uint256 timestamp);
    event StatusChanged(VaultStatus oldStatus, VaultStatus newStatus);
    event VaultUnlocked(uint256 claimStartTime);
    event ClaimApproved(address indexed beneficiary, uint256 approvals, uint256 required);
    event ConsensusReached(uint256 timestamp);
    event FundsClaimed(
        address indexed beneficiary,
        address indexed token,
        uint256 grossAmount,
        uint256 feeAmount,
        uint256 netAmount
    );
    event FallbackClaimed(
        address indexed fallbackWallet,
        address indexed token,
        uint256 grossAmount,
        uint256 feeAmount,
        uint256 netAmount
    );
    event EmergencyRevoked(address indexed owner, uint256 nativeReturned, uint256 timestamp);
    event TokenSweepFailed(address indexed token, uint256 amount);
    event ProtocolFeesWithdrawn(
        address indexed feeRecipient,
        address indexed to,
        address indexed token,
        uint256 amount
    );

    modifier onlyOwner() {
        if (msg.sender != owner) revert OnlyOwner();
        _;
    }

    constructor(
        address _owner,
        address _fallbackWallet,
        address _protocolFeeRecipient,
        uint256 _protocolFeeBps,
        uint256 _heartbeatInterval,
        uint256 _gracePeriodDuration,
        uint256 _streamingDuration,
        uint256 _minApprovalsRequired,
        address[] memory _beneficiaries,
        uint256[] memory _percentagesBps
    ) payable {
        if (
            _owner == address(0) ||
            _fallbackWallet == address(0) ||
            _protocolFeeRecipient == address(0) ||
            _fallbackWallet == _owner
        ) {
            revert InvalidAddress();
        }
        if (_protocolFeeBps > MAX_FEE_BPS) revert InvalidFeeBps();
        if (
            _heartbeatInterval == 0 ||
            _gracePeriodDuration == 0 ||
            _heartbeatInterval > MAX_DURATION ||
            _gracePeriodDuration > MAX_DURATION ||
            _streamingDuration > MAX_DURATION
        ) {
            revert InvalidDuration();
        }
        if (_beneficiaries.length == 0 || _beneficiaries.length != _percentagesBps.length) {
            revert InvalidBeneficiaries();
        }
        if (_beneficiaries.length > MAX_BENEFICIARIES) {
            revert TooManyBeneficiaries();
        }
        if (_minApprovalsRequired == 0 || _minApprovalsRequired > _beneficiaries.length) {
            revert InvalidThreshold();
        }

        owner = _owner;
        fallbackWallet = _fallbackWallet;
        protocolFeeRecipient = _protocolFeeRecipient;
        protocolFeeBps = _protocolFeeBps;
        heartbeatInterval = _heartbeatInterval;
        gracePeriodDuration = _gracePeriodDuration;
        streamingDuration = _streamingDuration;
        minApprovalsRequired = _minApprovalsRequired;

        uint256 totalBps = 0;
        for (uint256 i = 0; i < _beneficiaries.length; i++) {
            address bAddr = _beneficiaries[i];
            uint256 pct = _percentagesBps[i];
            if (bAddr == address(0) || bAddr == _owner) revert InvalidAddress();
            if (pct == 0) revert InvalidBeneficiaries();
            if (beneficiaries[bAddr].exists) revert DuplicateBeneficiary();

            beneficiaries[bAddr] = Beneficiary({
                walletAddress: bAddr,
                percentageBps: pct,
                exists: true
            });
            beneficiaryList.push(bAddr);
            totalBps += pct;
        }
        if (totalBps != BPS_DENOMINATOR) revert InvalidPercentageSum();

        status = VaultStatus.Active;
        lastActiveTimestamp = block.timestamp;

        if (msg.value > 0) {
            emit Deposited(msg.sender, address(0), msg.value);
        }
    }

    receive() external payable {
        if (status == VaultStatus.Terminated) revert VaultAlreadyTerminated();
        if (getEffectiveStatus() == VaultStatus.Claimable) revert VaultAlreadyClaimable();
        if (msg.value > 0) {
            if (msg.sender == owner) {
                _refreshHeartbeat();
            }
            emit Deposited(msg.sender, address(0), msg.value);
        }
    }

    /// @notice Deposit additional native coin (tBNB / ETH) while vault is Active or in GracePeriod.
    function deposit() external payable {
        if (status == VaultStatus.Terminated) revert VaultAlreadyTerminated();
        if (getEffectiveStatus() == VaultStatus.Claimable) revert VaultAlreadyClaimable();
        if (msg.value == 0) revert InvalidAmount();

        if (msg.sender == owner) {
            _refreshHeartbeat();
        }
        emit Deposited(msg.sender, address(0), msg.value);
    }

    /// @notice Owner deposits ERC-20 tokens while vault is Active or in GracePeriod and refreshes heartbeat.
    function depositERC20(address token, uint256 amount) external onlyOwner nonReentrant {
        if (token == address(0)) revert InvalidAddress();
        if (amount == 0) revert InvalidAmount();
        if (status == VaultStatus.Terminated) revert VaultAlreadyTerminated();
        if (getEffectiveStatus() == VaultStatus.Claimable) revert VaultAlreadyClaimable();

        if (!isTokenTracked[token]) {
            if (trackedTokens.length >= MAX_TRACKED_TOKENS) revert TooManyTrackedTokens();
            isTokenTracked[token] = true;
            trackedTokens.push(token);
        }

        uint256 balBefore = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = IERC20(token).balanceOf(address(this)) - balBefore;
        if (received == 0) revert InvalidAmount();

        _refreshHeartbeat();
        emit Deposited(msg.sender, token, received);
    }

    /// @notice Owner "I am alive" heartbeat check-in. Resets timer and restores Active from GracePeriod.
    function ping() external onlyOwner {
        checkAndUpdateStatus();
        if (status == VaultStatus.Terminated) revert VaultAlreadyTerminated();
        if (status == VaultStatus.Claimable) revert VaultAlreadyClaimable();

        _refreshHeartbeat();
    }

    /// @notice Computes the real-time status based on block.timestamp without mutating state.
    function getEffectiveStatus() public view returns (VaultStatus) {
        if (status == VaultStatus.Terminated || status == VaultStatus.Claimable) {
            return status;
        }
        if (block.timestamp >= lastActiveTimestamp + heartbeatInterval + gracePeriodDuration) {
            return VaultStatus.Claimable;
        }
        if (block.timestamp >= lastActiveTimestamp + heartbeatInterval) {
            return VaultStatus.GracePeriod;
        }
        return VaultStatus.Active;
    }

    /// @notice Syncs stored status with current block.timestamp and locks claimStartTime when unlocked.
    function checkAndUpdateStatus() public returns (VaultStatus) {
        VaultStatus newStatus = getEffectiveStatus();
        if (newStatus != status) {
            VaultStatus oldStatus = status;
            status = newStatus;
            emit StatusChanged(oldStatus, newStatus);

            if (newStatus == VaultStatus.Claimable) {
                claimStartTime = lastActiveTimestamp + heartbeatInterval + gracePeriodDuration;
                emit VaultUnlocked(claimStartTime);
            }
        }
        return status;
    }

    /// @notice Registered beneficiary casts their approval toward the M-of-N consensus threshold.
    function approveClaim() external {
        checkAndUpdateStatus();
        if (status != VaultStatus.Claimable) revert VaultNotClaimable();
        if (!beneficiaries[msg.sender].exists) revert OnlyBeneficiary();
        if (hasApprovedClaim[msg.sender]) revert AlreadyApproved();

        hasApprovedClaim[msg.sender] = true;
        approvalCount += 1;

        emit ClaimApproved(msg.sender, approvalCount, minApprovalsRequired);
        if (approvalCount == minApprovalsRequired) {
            consensusReachedAt = block.timestamp;
            emit ConsensusReached(block.timestamp);
        }
    }

    /// @notice Withdraw lump-sum or currently vested streaming share of `token` (address(0) for native).
    function claim(address token) external nonReentrant {
        _withdraw(token);
    }

    /// @notice Explicit streaming withdraw alias for vaults configured with `streamingDuration > 0`.
    function streamWithdraw(address token) external nonReentrant {
        if (streamingDuration == 0) revert StreamingNotEnabled();
        _withdraw(token);
    }

    /// @notice Preview claimable gross, protocol fee, and net payout for a beneficiary.
    function getClaimableAmount(
        address beneficiary,
        address token
    ) external view returns (uint256 grossAmount, uint256 feeAmount, uint256 netAmount) {
        if (!beneficiaries[beneficiary].exists) return (0, 0, 0);
        if (getEffectiveStatus() != VaultStatus.Claimable) return (0, 0, 0);

        uint256 effectiveClaimStart = status == VaultStatus.Claimable
            ? claimStartTime
            : lastActiveTimestamp + heartbeatInterval + gracePeriodDuration;
        return _calculateClaimableAt(beneficiary, token, effectiveClaimStart);
    }

    /// @notice Safety-net fallback claim if vault stays locked in Claimable beyond FALLBACK_DELAY.
    function claimFallback(address token) external nonReentrant {
        if (msg.sender != fallbackWallet) revert OnlyFallbackWallet();
        checkAndUpdateStatus();
        if (status != VaultStatus.Claimable) revert VaultNotClaimable();

        uint256 baseFallbackUnlock = claimStartTime + FALLBACK_DELAY;
        bool timelyStreamingConsensus =
            streamingDuration > 0 &&
            approvalCount >= minApprovalsRequired &&
            consensusReachedAt > 0 &&
            consensusReachedAt < baseFallbackUnlock;

        uint256 unlockTime = timelyStreamingConsensus
            ? baseFallbackUnlock + streamingDuration
            : baseFallbackUnlock;

        if (block.timestamp < unlockTime) revert FallbackDelayNotElapsed(unlockTime);

        uint256 currentBal = _availableBalance(token);
        if (currentBal == 0) revert NothingToClaim();

        uint256 feeAmount = _calculateFee(currentBal);
        uint256 netAmount = currentBal - feeAmount;

        totalClaimedPerToken[token] += currentBal;

        if (feeAmount > 0) {
            accruedProtocolFees[token] += feeAmount;
        }
        if (netAmount > 0) {
            _payout(token, fallbackWallet, netAmount);
        }

        emit FallbackClaimed(fallbackWallet, token, currentBal, feeAmount, netAmount);
        _tryMarkTerminated(true);
    }

    /// @notice Owner master veto: cancels active vault/streaming immediately and sweeps 100% remaining principal to owner.
    function emergencyRevoke() external onlyOwner nonReentrant {
        if (status == VaultStatus.Terminated) revert VaultAlreadyTerminated();

        VaultStatus oldStatus = status;
        status = VaultStatus.Terminated;
        approvalCount = 0;
        consensusReachedAt = 0;
        emit StatusChanged(oldStatus, VaultStatus.Terminated);

        uint256 nativeBal = _availableBalance(address(0));
        if (nativeBal > 0) {
            _payout(address(0), owner, nativeBal);
        }

        uint256 len = trackedTokens.length;
        for (uint256 i = 0; i < len; i++) {
            address token = trackedTokens[i];
            uint256 bal = _availableBalance(token);
            if (bal > 0) {
                if (!_tryPayoutERC20(token, owner, bal)) {
                    emit TokenSweepFailed(token, bal);
                }
            }
        }

        emit EmergencyRevoked(owner, nativeBal, block.timestamp);
    }

    /// @notice Rescue an untracked ERC-20 token sent directly to this contract after termination.
    function emergencyRevokeToken(address token) external onlyOwner nonReentrant {
        if (token == address(0)) revert InvalidAddress();
        if (status != VaultStatus.Terminated) revert VaultNotTerminated();

        uint256 bal = _availableBalance(token);
        if (bal == 0) revert NothingToClaim();
        _payout(token, owner, bal);
    }

    /// @notice Pull accrued protocol fees for `token` (address(0) for native) to `to`.
    function withdrawProtocolFees(address token, address to) external nonReentrant {
        if (msg.sender != protocolFeeRecipient) revert OnlyProtocolFeeRecipient();
        if (to == address(0)) revert InvalidAddress();

        uint256 amount = accruedProtocolFees[token];
        if (amount == 0) revert NothingToClaim();

        accruedProtocolFees[token] = 0;
        _payout(token, to, amount);

        emit ProtocolFeesWithdrawn(msg.sender, to, token, amount);
    }

    function getBeneficiaries() external view returns (Beneficiary[] memory list) {
        uint256 len = beneficiaryList.length;
        list = new Beneficiary[](len);
        for (uint256 i = 0; i < len; i++) {
            list[i] = beneficiaries[beneficiaryList[i]];
        }
    }

    function getTrackedTokens() external view returns (address[] memory) {
        return trackedTokens;
    }

    function timeUntilGracePeriod() external view returns (uint256) {
        if (status == VaultStatus.Terminated || status == VaultStatus.Claimable) return 0;
        uint256 graceStart = lastActiveTimestamp + heartbeatInterval;
        return block.timestamp >= graceStart ? 0 : graceStart - block.timestamp;
    }

    function timeUntilClaimable() external view returns (uint256) {
        if (status == VaultStatus.Terminated || status == VaultStatus.Claimable) return 0;
        uint256 unlockAt = lastActiveTimestamp + heartbeatInterval + gracePeriodDuration;
        return block.timestamp >= unlockAt ? 0 : unlockAt - block.timestamp;
    }

    function _refreshHeartbeat() internal {
        lastActiveTimestamp = block.timestamp;
        if (status == VaultStatus.GracePeriod) {
            status = VaultStatus.Active;
            emit StatusChanged(VaultStatus.GracePeriod, VaultStatus.Active);
        }
        emit Pinged(msg.sender, block.timestamp);
    }

    function _withdraw(address token) internal {
        checkAndUpdateStatus();
        if (status != VaultStatus.Claimable) revert VaultNotClaimable();
        if (!beneficiaries[msg.sender].exists) revert OnlyBeneficiary();
        if (approvalCount < minApprovalsRequired) revert ConsensusNotReached();

        (uint256 grossAmount, uint256 feeAmount, uint256 netAmount) = _calculateClaimableAt(
            msg.sender,
            token,
            claimStartTime
        );
        if (grossAmount == 0) revert NothingToClaim();

        claimedByBeneficiary[msg.sender][token] += grossAmount;
        totalClaimedPerToken[token] += grossAmount;

        if (feeAmount > 0) {
            accruedProtocolFees[token] += feeAmount;
        }
        if (netAmount > 0) {
            _payout(token, msg.sender, netAmount);
        }

        emit FundsClaimed(msg.sender, token, grossAmount, feeAmount, netAmount);
        _tryMarkTerminated(false);
    }

    function _calculateClaimableAt(
        address beneficiary,
        address token,
        uint256 startTime
    ) internal view returns (uint256 grossAmount, uint256 feeAmount, uint256 netAmount) {
        uint256 currentBal = _availableBalance(token);
        uint256 totalPool = currentBal + totalClaimedPerToken[token];
        uint256 totalShare = (totalPool * beneficiaries[beneficiary].percentageBps) / BPS_DENOMINATOR;

        uint256 vested;
        if (streamingDuration == 0) {
            vested = totalShare;
        } else {
            uint256 elapsed = block.timestamp > startTime ? block.timestamp - startTime : 0;
            if (elapsed >= streamingDuration) {
                vested = totalShare;
            } else {
                vested = (totalShare * elapsed) / streamingDuration;
            }
        }

        uint256 alreadyClaimed = claimedByBeneficiary[beneficiary][token];
        if (vested <= alreadyClaimed) return (0, 0, 0);

        grossAmount = vested - alreadyClaimed;
        if (grossAmount > currentBal) {
            grossAmount = currentBal;
        }

        feeAmount = _calculateFee(grossAmount);
        netAmount = grossAmount - feeAmount;
    }

    function _calculateFee(uint256 grossAmount) internal view returns (uint256) {
        if (protocolFeeBps == 0 || grossAmount == 0) return 0;
        return (grossAmount * protocolFeeBps + BPS_DENOMINATOR - 1) / BPS_DENOMINATOR;
    }

    function _availableBalance(address token) internal view returns (uint256) {
        uint256 raw = _tokenBalance(token);
        uint256 reserved = accruedProtocolFees[token];
        return raw > reserved ? raw - reserved : 0;
    }

    function _tokenBalance(address token) internal view returns (uint256) {
        return token == address(0) ? address(this).balance : IERC20(token).balanceOf(address(this));
    }

    function _payout(address token, address to, uint256 amount) internal {
        if (token == address(0)) {
            (bool success, ) = payable(to).call{value: amount}("");
            if (!success) revert NativeTransferFailed();
        } else {
            IERC20(token).safeTransfer(to, amount);
        }
    }

    function _tryPayoutERC20(address token, address to, uint256 amount) internal returns (bool) {
        if (token.code.length == 0) return false;
        (bool ok, bytes memory data) = token.call(abi.encodeCall(IERC20.transfer, (to, amount)));
        return ok && (data.length == 0 || (data.length >= 32 && abi.decode(data, (bool))));
    }

    function _tryMarkTerminated(bool isFallback) internal {
        if (status == VaultStatus.Terminated) return;
        if (isFallback) {
            if (_availableBalance(address(0)) > 0) return;

            uint256 len = trackedTokens.length;
            for (uint256 i = 0; i < len; i++) {
                if (_availableBalance(trackedTokens[i]) > 0) {
                    return;
                }
            }
        } else {
            if (streamingDuration > 0 && block.timestamp < claimStartTime + streamingDuration) {
                return;
            }
            if (_hasRemainingBeneficiaryClaims(address(0))) return;

            uint256 len = trackedTokens.length;
            for (uint256 i = 0; i < len; i++) {
                if (_hasRemainingBeneficiaryClaims(trackedTokens[i])) {
                    return;
                }
            }
        }

        VaultStatus oldStatus = status;
        status = VaultStatus.Terminated;
        emit StatusChanged(oldStatus, VaultStatus.Terminated);
    }

    function _hasRemainingBeneficiaryClaims(address token) internal view returns (bool) {
        if (_availableBalance(token) == 0) return false;
        uint256 len = beneficiaryList.length;
        for (uint256 i = 0; i < len; i++) {
            (uint256 grossAmount, , ) = _calculateClaimableAt(
                beneficiaryList[i],
                token,
                claimStartTime
            );
            if (grossAmount > 0) return true;
        }
        return false;
    }
}
