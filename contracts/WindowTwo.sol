// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IWindowTwo} from "./IWindowTwo.sol";
import {MockFund} from "./MockFund.sol";

interface IConfidentialCash {
    function underlying() external view returns (address);
    function rate() external view returns (uint256);
    function decimals() external view returns (uint8);
    function inferredTotalSupply() external view returns (uint256);
    function maxTotalSupply() external view returns (uint256);
    function wrap(address to, uint256 amount) external returns (euint64);
    function confidentialTransfer(address to, euint64 amount) external returns (euint64);
}

/// @notice One isolated mock redemption. The registrar chooses the funded
/// installments. The frozen holder order determines how integer remainders fall.
contract WindowTwo is IWindowTwo, ZamaBscConfig, ReentrancyGuard {
    using SafeERC20 for IERC20Metadata;

    uint64 public constant INVENTORY = 800_000e6;
    uint64 public constant MIN_ORDER = 1_000e6;
    uint64 public constant MAX_ORDER = 900_000e6;
    uint64 public constant MAX_CASH = 1_000_000e6;

    address[4] public holders;
    address public immutable registrar;
    address public immutable wrapper;
    address public immutable asset;
    address public immutable mockFund;
    uint64 public immutable deadline;
    Phase public phase;
    mapping(address => bool) private member;
    mapping(address => bool) public submitted;
    euint64 public release;
    uint64 public totalShares;
    uint64 public pendingShares;
    uint64 public collectedCash;
    uint64 public fillCount;

    struct Fill {
        uint64 beforeShares;
        uint64 sharesSold;
        uint64 cash;
        uint64 fundedAt;
        uint64 sharesAllocatedAt;
        uint64 cashAllocatedAt;
        euint64 wrapped;
    }

    struct Statement {
        euint64 reserved;
        euint64 free;
        euint64 remaining;
        euint64 credit;
        euint64 received;
    }

    struct Allocation {
        euint64 sold;
        euint64 remaining;
        euint64 cash;
    }

    mapping(uint64 => Fill) public fills;
    mapping(address => Statement) public statement;
    mapping(uint64 => mapping(address => Allocation)) public allocation;
    euint64[4] private soldPrefixes;

    error InvalidConfiguration();
    error Unauthorized();
    error WrongPhase();
    error InvalidInput();
    error InvalidFill();
    error BackingMismatch();

    constructor(address[4] memory holders_, address registrar_, address wrapper_) {
        if (block.chainid != 97 && block.chainid != 31337) revert InvalidConfiguration();
        if (block.chainid == 97 && wrapper_ != 0xbD875FBC6048461f703691793049Da082CeF9e78) {
            revert InvalidConfiguration();
        }
        if (registrar_ == address(0)) revert InvalidConfiguration();
        for (uint256 i; i < 4; ++i) {
            address h = holders_[i];
            if (h == address(0) || h == registrar_ || member[h]) revert InvalidConfiguration();
            member[h] = true;
        }
        holders = holders_;
        registrar = registrar_;
        wrapper = wrapper_;
        asset = IConfidentialCash(wrapper_).underlying();
        if (block.chainid == 97 && asset != 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC) {
            revert InvalidConfiguration();
        }
        _checkPair();
        mockFund = address(new MockFund(asset, 4 * INVENTORY));
        deadline = uint64(block.timestamp + 1 days);
    }

    function _checkPair() private view {
        IConfidentialCash token = IConfidentialCash(wrapper);
        if (
            token.underlying() != asset || token.rate() != 1 || token.decimals() != 6
                || IERC20Metadata(asset).decimals() != 6
        ) revert InvalidConfiguration();
    }

    modifier during(Phase expected) {
        if (phase != expected) revert WrongPhase();
        _;
    }

    function _record(euint64 value, address h) private returns (euint64) {
        FHE.allowThis(value);
        FHE.allow(value, h);
        FHE.allow(value, registrar);
        return value;
    }

    function reserve(externalEuint64 amount, bytes calldata proof) external nonReentrant during(Phase.Intake) {
        if (!member[msg.sender]) revert Unauthorized();
        if (block.timestamp >= deadline || submitted[msg.sender] || proof.length == 0) revert InvalidInput();
        submitted[msg.sender] = true;
        euint64 actual = FHE.min(FHE.fromExternal(amount, proof), INVENTORY);
        euint64 zero = _record(FHE.sub(actual, actual), msg.sender);
        Statement storage s = statement[msg.sender];
        s.reserved = _record(actual, msg.sender);
        s.free = _record(FHE.sub(FHE.asEuint64(INVENTORY), actual), msg.sender);
        s.remaining = actual;
        s.credit = zero;
        s.received = zero;
        emit Reserved(msg.sender, uint64(block.timestamp));
    }

    function seal() external nonReentrant during(Phase.Intake) {
        if (block.timestamp >= deadline) revert WrongPhase();
        euint64[4] memory r;
        for (uint256 i; i < 4; ++i) {
            if (!submitted[holders[i]]) revert InvalidInput();
            r[i] = statement[holders[i]].reserved;
        }
        euint64 total = FHE.add(FHE.add(r[0], r[1]), FHE.add(r[2], r[3]));
        euint64 x = FHE.max(r[0], r[1]);
        euint64 y = FHE.max(r[2], r[3]);
        euint64 largest = FHE.max(x, y);
        euint64 second = FHE.max(FHE.min(x, y), FHE.max(FHE.min(r[0], r[1]), FHE.min(r[2], r[3])));
        euint64 rest = FHE.sub(FHE.sub(total, largest), second);
        ebool inRange = FHE.and(FHE.ge(total, MIN_ORDER), FHE.le(total, MAX_ORDER));
        ebool pass = FHE.and(inRange, FHE.ge(FHE.mul(rest, 5), largest));
        release = FHE.select(pass, total, FHE.asEuint64(0));
        FHE.allowThis(release);
        FHE.makePubliclyDecryptable(release);
        phase = Phase.Sealed;
        emit Sealed(release, uint64(block.timestamp));
    }

    function dispatch(uint64 total, bytes calldata decryptionProof) external nonReentrant during(Phase.Sealed) {
        if (block.timestamp >= deadline) revert WrongPhase();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = euint64.unwrap(release);
        FHE.checkSignatures(handles, abi.encode(total), decryptionProof);
        if (total == 0) return _void();
        if (total < MIN_ORDER || total > MAX_ORDER) revert InvalidInput();
        MockFund(mockFund).request(total);
        totalShares = total;
        pendingShares = total;
        phase = Phase.Pending;
        emit Dispatched(mockFund, total, uint64(block.timestamp));
    }

    function expire() external nonReentrant {
        if (block.timestamp < deadline || (phase != Phase.Intake && phase != Phase.Sealed)) revert WrongPhase();
        _void();
    }

    function _void() private {
        phase = Phase.Voided;
        for (uint256 i; i < 4; ++i) {
            address h = holders[i];
            if (!submitted[h]) continue;
            Statement storage s = statement[h];
            s.free = _record(FHE.add(s.free, s.remaining), h);
            s.remaining = s.credit; // Slot-specific zero; no credits before dispatch.
        }
        emit Voided(uint64(block.timestamp));
    }

    function fund(uint64 sharesSold, uint64 cash) external nonReentrant during(Phase.Pending) {
        if (msg.sender != registrar) revert Unauthorized();
        uint64 beforeShares = pendingShares;
        if (sharesSold == 0 || sharesSold > beforeShares || cash == 0 || cash > MAX_CASH - collectedCash) {
            revert InvalidFill();
        }
        // Leave at least one atom for the final installment.
        if (sharesSold < beforeShares && collectedCash + cash == MAX_CASH) revert InvalidFill();
        _checkPair();
        _collect(sharesSold, cash);
        euint64 wrapped = _wrap(cash);
        pendingShares = beforeShares - sharesSold;
        collectedCash += cash;
        uint64 index = ++fillCount;
        fills[index] = Fill(beforeShares, sharesSold, cash, uint64(block.timestamp), 0, 0, wrapped);
        phase = Phase.Funded;
        emit Funded(index, beforeShares, sharesSold, cash, wrapped, uint64(block.timestamp));
    }

    function _collect(uint64 sharesSold, uint64 cash) private {
        MockFund source = MockFund(mockFund);
        IERC20Metadata usd = IERC20Metadata(asset);
        uint256 prior = usd.balanceOf(mockFund);
        uint256 balance = usd.balanceOf(address(this));
        if (source.pending() != pendingShares || source.claimable() != 0) revert BackingMismatch();
        usd.safeTransferFrom(registrar, mockFund, cash);
        source.book(sharesSold, cash, prior);
        if (
            source.collect() != cash || source.claimable() != 0 || source.pending() != pendingShares - sharesSold
                || usd.balanceOf(address(this)) != balance + cash || usd.balanceOf(mockFund) != prior
        ) revert BackingMismatch();
    }

    // At rate 1 each new backing atom mints one unit under the pinned
    // wrapper's supply check. The proxy and its upgrade authority are trusted.
    function _wrap(uint64 cash) private returns (euint64 minted) {
        IConfidentialCash token = IConfidentialCash(wrapper);
        IERC20Metadata usd = IERC20Metadata(asset);
        uint256 prior = usd.balanceOf(wrapper);
        uint256 balance = usd.balanceOf(address(this));
        if (token.inferredTotalSupply() != prior || prior + cash > token.maxTotalSupply()) revert BackingMismatch();
        usd.forceApprove(wrapper, cash);
        minted = token.wrap(address(this), cash);
        usd.forceApprove(wrapper, 0);
        if (
            !FHE.isInitialized(minted) || usd.balanceOf(address(this)) + cash != balance
                || usd.balanceOf(wrapper) != prior + cash || token.inferredTotalSupply() != prior + cash
        ) revert BackingMismatch();
        FHE.allowThis(minted);
        FHE.allow(minted, registrar);
    }

    function allocateShares() external nonReentrant during(Phase.Funded) {
        Fill storage f = fills[fillCount];
        euint64 prefix = FHE.asEuint64(0);
        euint64 previous = prefix;
        for (uint256 i; i < 4; ++i) {
            address h = holders[i];
            Statement storage s = statement[h];
            // Read each slot before writing its new balance. Never expose a
            // cumulative prefix to either statement reader.
            prefix = FHE.add(prefix, s.remaining);
            euint64 through = FHE.mulDiv(prefix, f.sharesSold, f.beforeShares);
            soldPrefixes[i] = FHE.allowThis(through);
            euint64 sold = _record(FHE.sub(through, previous), h);
            s.remaining = _record(FHE.sub(s.remaining, sold), h);
            Allocation storage row = allocation[fillCount][h];
            row.sold = sold;
            row.remaining = s.remaining;
            previous = through;
        }
        f.sharesAllocatedAt = uint64(block.timestamp);
        phase = Phase.SharesAllocated;
        emit SharesAllocated(fillCount, pendingShares, f.sharesAllocatedAt);
    }

    function allocateCash() external nonReentrant during(Phase.SharesAllocated) {
        Fill storage f = fills[fillCount];
        euint64 previous = FHE.asEuint64(0);
        for (uint256 i; i < 4; ++i) {
            address h = holders[i];
            euint64 through = FHE.mulDiv(soldPrefixes[i], f.cash, f.sharesSold);
            euint64 due = _record(FHE.sub(through, previous), h);
            allocation[fillCount][h].cash = due;
            Statement storage s = statement[h];
            s.credit = _record(FHE.add(s.credit, due), h);
            previous = through;
        }
        f.cashAllocatedAt = uint64(block.timestamp);
        phase = pendingShares == 0 ? Phase.Settled : Phase.Pending;
        emit CashAllocated(fillCount, f.cashAllocatedAt);
    }

    function claim() external nonReentrant {
        if (!member[msg.sender]) revert Unauthorized();
        if (fills[1].cashAllocatedAt == 0) revert WrongPhase();
        Statement storage s = statement[msg.sender];
        euint64 payout = FHE.add(s.credit, uint64(0));
        FHE.allowTransient(payout, wrapper);
        euint64 actual = IConfidentialCash(wrapper).confidentialTransfer(msg.sender, payout);
        if (!FHE.isInitialized(actual)) revert BackingMismatch();
        s.credit = _record(FHE.sub(s.credit, actual), msg.sender);
        s.received = _record(FHE.add(s.received, actual), msg.sender);
        emit Claimed(msg.sender, actual, uint64(block.timestamp));
    }
}
