// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title MockRevertingERC20
/// @notice Mock ERC-20 token that can toggle transfer failures to simulate paused or blacklisted tokens.
contract MockRevertingERC20 is ERC20 {
    bool public revertOnTransfer = false;

    error TransferBlocked();

    constructor(string memory name_, string memory symbol_) ERC20(name_, symbol_) {}

    function setRevertOnTransfer(bool v) external {
        revertOnTransfer = v;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (revertOnTransfer && from != address(0) && to != address(0)) {
            revert TransferBlocked();
        }
        super._update(from, to, value);
    }
}
