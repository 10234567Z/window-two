// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";

/// @notice WindowTwo(address[4] holders, address registrar, address wrapper).
/// Six decimals throughout. Timestamps are Unix seconds. Fill numbers start at 1.
interface IWindowTwo {
    enum Phase { Intake, Sealed, Pending, Funded, SharesAllocated, Settled, Voided }

    event Reserved(address indexed holder, uint64 at);
    event Sealed(euint64 release, uint64 at);
    event Voided(uint64 at);
    event Dispatched(address indexed fund, uint64 total, uint64 at);
    event Funded(uint64 indexed index, uint64 beforeShares, uint64 sharesSold, uint64 cash, euint64 wrapped, uint64 at);
    event SharesAllocated(uint64 indexed index, uint64 pending, uint64 at);
    event CashAllocated(uint64 indexed index, uint64 at);
    event Claimed(address indexed holder, euint64 transferred, uint64 at);

    function holders(uint256 index) external view returns (address);
    function registrar() external view returns (address);
    function wrapper() external view returns (address);
    function asset() external view returns (address);
    function mockFund() external view returns (address);
    function deadline() external view returns (uint64);
    function phase() external view returns (Phase);
    function submitted(address holder) external view returns (bool);
    function release() external view returns (euint64);
    function totalShares() external view returns (uint64);
    function pendingShares() external view returns (uint64);
    function collectedCash() external view returns (uint64);
    function fillCount() external view returns (uint64);
    function fills(uint64 index) external view returns (
        uint64 beforeShares, uint64 sharesSold, uint64 cash, uint64 fundedAt,
        uint64 sharesAllocatedAt, uint64 cashAllocatedAt, euint64 wrapped
    );

    /// @dev Read encrypted fields with this controller as the decryption contract.
    /// A zero bytes32 is an absent field. Statements start on reservation.
    function statement(address holder) external view returns (
        euint64 reserved, euint64 free, euint64 remaining, euint64 credit, euint64 received
    );
    function allocation(uint64 index, address holder) external view returns (
        euint64 sold, euint64 remaining, euint64 cash
    );

    /// @notice Holder only; one bound encrypted input per holder.
    function reserve(externalEuint64 amount, bytes calldata proof) external;
    function seal() external;
    function dispatch(uint64 total, bytes calldata decryptionProof) external;
    function expire() external;
    /// @notice Registrar only; approve asset to this controller first.
    function fund(uint64 sharesSold, uint64 cash) external;
    function allocateShares() external;
    function allocateCash() external;
    /// @notice Holder only; pays to caller. All other transitions are permissionless.
    function claim() external;
}
