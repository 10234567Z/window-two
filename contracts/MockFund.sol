// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {IERC20, SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @notice One fixed omnibus holding and one redemption. Shares are ledger
/// units, never transferable. The controller has no way to cancel once sent.
contract MockFund {
    using SafeERC20 for IERC20;

    address public immutable controller;
    IERC20 public immutable asset;
    uint64 public free;
    uint64 public pending;
    uint64 public retired;
    uint64 public claimable;

    error InvalidOrder();

    constructor(address asset_, uint64 shares) {
        controller = msg.sender;
        asset = IERC20(asset_);
        free = shares;
    }

    modifier onlyController() {
        if (msg.sender != controller) revert InvalidOrder();
        _;
    }

    function request(uint64 shares) external onlyController {
        if (pending != 0 || retired != 0 || shares == 0) revert InvalidOrder();
        free -= shares;
        pending = shares;
    }

    /// @dev The controller pulls registrar cash directly into this fund.
    /// Only a new, measured deposit may be booked for collection.
    function book(uint64 shares, uint64 cash, uint256 balanceBefore) external onlyController {
        if (claimable != 0 || shares == 0 || cash == 0 || asset.balanceOf(address(this)) != balanceBefore + cash) {
            revert InvalidOrder();
        }
        pending -= shares;
        retired += shares;
        claimable = cash;
    }

    function collect() external onlyController returns (uint64 cash) {
        cash = claimable;
        if (cash == 0) revert InvalidOrder();
        claimable = 0;
        asset.safeTransfer(controller, cash);
    }
}
