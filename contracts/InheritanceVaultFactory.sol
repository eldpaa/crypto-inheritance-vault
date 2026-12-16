// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./InheritanceVault.sol";

/// @title InheritanceVaultFactory
/// @notice Deploys isolated InheritanceVault instances per owner and indexes vaults by owner and beneficiary.
contract InheritanceVaultFactory {
    uint256 public constant MAX_FEE_BPS = 50; // 0.5%

    address public protocolAdmin;
    address public pendingProtocolAdmin;
    address public protocolFeeRecipient;
    uint256 public protocolFeeBps;

    address[] public allVaults;
    mapping(address => address[]) private vaultsByOwner;
    mapping(address => address[]) private vaultsByBeneficiary;

    error OnlyProtocolAdmin();
    error OnlyPendingProtocolAdmin();
    error InvalidAddress();
    error InvalidFeeBps();

    event VaultCreated(
        address indexed vault,
        address indexed owner,
        address indexed fallbackWallet,
        uint256 heartbeatInterval,
        uint256 gracePeriodDuration,
        uint256 streamingDuration,
        uint256 minApprovalsRequired,
        uint256 initialDepositNative
    );
    event ProtocolFeeRecipientUpdated(address indexed oldRecipient, address indexed newRecipient);
    event ProtocolFeeBpsUpdated(uint256 oldFeeBps, uint256 newFeeBps);
    event ProtocolAdminTransferStarted(address indexed currentAdmin, address indexed pendingAdmin);
    event ProtocolAdminTransferred(address indexed oldAdmin, address indexed newAdmin);

    modifier onlyProtocolAdmin() {
        if (msg.sender != protocolAdmin) revert OnlyProtocolAdmin();
        _;
    }

    constructor(address _protocolFeeRecipient, uint256 _protocolFeeBps) {
        if (_protocolFeeRecipient == address(0)) revert InvalidAddress();
        if (_protocolFeeBps > MAX_FEE_BPS) revert InvalidFeeBps();

        protocolAdmin = msg.sender;
        protocolFeeRecipient = _protocolFeeRecipient;
        protocolFeeBps = _protocolFeeBps;
    }

    /// @notice Deploy a new isolated InheritanceVault owned by msg.sender, optionally funding with native coin.
    function createVault(
        address _fallbackWallet,
        uint256 _heartbeatInterval,
        uint256 _gracePeriodDuration,
        uint256 _streamingDuration,
        uint256 _minApprovalsRequired,
        address[] calldata _beneficiaries,
        uint256[] calldata _percentagesBps
    ) external payable returns (address vaultAddress) {
        InheritanceVault vault = new InheritanceVault{value: msg.value}(
            msg.sender,
            _fallbackWallet,
            protocolFeeRecipient,
            protocolFeeBps,
            _heartbeatInterval,
            _gracePeriodDuration,
            _streamingDuration,
            _minApprovalsRequired,
            _beneficiaries,
            _percentagesBps
        );

        vaultAddress = address(vault);
        allVaults.push(vaultAddress);
        vaultsByOwner[msg.sender].push(vaultAddress);

        for (uint256 i = 0; i < _beneficiaries.length; i++) {
            vaultsByBeneficiary[_beneficiaries[i]].push(vaultAddress);
        }

        emit VaultCreated(
            vaultAddress,
            msg.sender,
            _fallbackWallet,
            _heartbeatInterval,
            _gracePeriodDuration,
            _streamingDuration,
            _minApprovalsRequired,
            msg.value
        );
    }

    function setProtocolFeeRecipient(address _newRecipient) external onlyProtocolAdmin {
        if (_newRecipient == address(0)) revert InvalidAddress();
        address old = protocolFeeRecipient;
        protocolFeeRecipient = _newRecipient;
        emit ProtocolFeeRecipientUpdated(old, _newRecipient);
    }

    function setProtocolFeeBps(uint256 _newFeeBps) external onlyProtocolAdmin {
        if (_newFeeBps > MAX_FEE_BPS) revert InvalidFeeBps();
        uint256 old = protocolFeeBps;
        protocolFeeBps = _newFeeBps;
        emit ProtocolFeeBpsUpdated(old, _newFeeBps);
    }

    function transferProtocolAdmin(address _newAdmin) external onlyProtocolAdmin {
        if (_newAdmin == address(0)) revert InvalidAddress();
        pendingProtocolAdmin = _newAdmin;
        emit ProtocolAdminTransferStarted(protocolAdmin, _newAdmin);
    }

    function acceptProtocolAdmin() external {
        if (msg.sender != pendingProtocolAdmin) revert OnlyPendingProtocolAdmin();
        address oldAdmin = protocolAdmin;
        protocolAdmin = msg.sender;
        pendingProtocolAdmin = address(0);
        emit ProtocolAdminTransferred(oldAdmin, msg.sender);
    }

    function getAllVaults() external view returns (address[] memory) {
        return allVaults;
    }

    function getVaultsByOwner(address _owner) external view returns (address[] memory) {
        return vaultsByOwner[_owner];
    }

    function getVaultsByBeneficiary(address _beneficiary) external view returns (address[] memory) {
        return vaultsByBeneficiary[_beneficiary];
    }

    function totalVaults() external view returns (uint256) {
        return allVaults.length;
    }

    function getAllVaultsPaginated(
        uint256 offset,
        uint256 limit
    ) external view returns (address[] memory vaults, uint256 total) {
        return _paginate(allVaults, offset, limit);
    }

    function getVaultsByOwnerPaginated(
        address _owner,
        uint256 offset,
        uint256 limit
    ) external view returns (address[] memory vaults, uint256 total) {
        return _paginate(vaultsByOwner[_owner], offset, limit);
    }

    function getVaultsByBeneficiaryPaginated(
        address _beneficiary,
        uint256 offset,
        uint256 limit
    ) external view returns (address[] memory vaults, uint256 total) {
        return _paginate(vaultsByBeneficiary[_beneficiary], offset, limit);
    }

    function _paginate(
        address[] storage source,
        uint256 offset,
        uint256 limit
    ) internal view returns (address[] memory page, uint256 total) {
        total = source.length;
        if (offset >= total || limit == 0) {
            return (new address[](0), total);
        }
        uint256 remaining = total - offset;
        uint256 size = limit < remaining ? limit : remaining;
        page = new address[](size);
        for (uint256 i = 0; i < size; i++) {
            page[i] = source[offset + i];
        }
    }
}
