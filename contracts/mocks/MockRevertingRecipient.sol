// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IInheritanceVaultFeePuller {
    function withdrawProtocolFees(address token, address to) external;
}

/// @title MockRevertingRecipient
/// @notice Mock fee recipient that rejects native coin transfers to test pull-payment protocol fees.
contract MockRevertingRecipient {
    receive() external payable {
        revert("ETH rejected");
    }

    function withdrawFees(address vault, address token, address to) external {
        IInheritanceVaultFeePuller(vault).withdrawProtocolFees(token, to);
    }
}
