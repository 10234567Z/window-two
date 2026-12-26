// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {IACL} from "@fhevm/forge/interfaces/IACL.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {ZamaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {IWindowTwo} from "../IWindowTwo.sol";
import {WindowTwo} from "../WindowTwo.sol";
import {MockFund} from "../MockFund.sol";
import {LocalUSD, LocalCash} from "./LocalCash.sol";

/// @dev Local EVM, Zama's cleartext test host. No RPC or production keys.
contract WindowTwoTest is TestFhevm {
    WindowTwo internal order;
    MockFund internal source;
    LocalUSD internal usd;
    LocalCash internal token;
    IACL internal acl;
    address[4] internal clients;
    address internal registrar;
    uint64 internal constant FIRST = 50_612_469525;
    uint64 internal constant SECOND = 350_779_734707;

    function setUp() public override {
        clients = [makeAddr("A"), makeAddr("B"), makeAddr("C"), makeAddr("D")];
        registrar = makeAddr("Registrar");
        acl = IACL(ZamaConfig.getBscCoprocessorConfig().ACLAddress);
        usd = new LocalUSD();
        token = new LocalCash(usd);
        order = new WindowTwo(clients, registrar, address(token));
        source = MockFund(order.mockFund());
        usd.mint(registrar, 1_000_000e6);
        vm.prank(registrar);
        usd.approve(address(order), 1_000_000e6);
    }

    function _meter(string memory label) private {
        FhevmHCUMeter memory h = lastHCU();
        assertGt(h.transaction, 0);
        assertLe(h.transaction, 20_000_000);
        assertLe(h.maxHandle, 5_000_000);
        emit log_named_uint(string.concat(label, " total HCU"), h.transaction);
        emit log_named_uint(string.concat(label, " depth HCU"), h.maxHandle);
    }

    function _reserve(address client, uint64 value) private {
        (externalEuint64 input, bytes memory proof) = encryptUint64(value, address(order), client);
        resetHCU();
        vm.prank(client);
        order.reserve(input, proof);
        _meter("reserve");
    }

    function _seal(uint64[4] memory amounts) private returns (uint64, bytes memory) {
        for (uint256 i; i < 4; i++) _reserve(clients[i], amounts[i]);
        resetHCU();
        order.seal();
        _meter("seal");
        return decryptPublicWithSignatures(order.release());
    }

    function _open(uint64 shift) private {
        (uint64 total, bytes memory proof) =
            _seal([uint64(75_179_101828) - shift, 122_680_898172 + shift, 182_640e6, 0]);
        assertEq(total, 380_500e6);
        resetHCU();
        order.dispatch(total, proof);
        assertEq(source.pending(), total);
    }

    function _fill(uint64 sold, uint64 cash) private {
        resetHCU();
        vm.prank(registrar);
        order.fund(sold, cash);
        _meter("fund");
        resetHCU();
        order.allocateShares();
        _meter("shares");
        resetHCU();
        order.allocateCash();
        _meter("cash");
    }

    function _claim(uint256 index) private {
        resetHCU();
        vm.prank(clients[index]);
        order.claim();
        _meter("claim");
    }

    function _read(euint64 value) private returns (uint64) {
        return decrypt(value, address(order), "Registrar");
    }

    function _balances(uint256 index, uint64 pending, uint64 owed, uint64 paid) private {
        (,, euint64 remaining, euint64 credit, euint64 received) = order.statement(clients[index]);
        assertEq(_read(remaining), pending);
        assertEq(_read(credit), owed);
        assertEq(_read(received), paid);
    }

    function _scenario(uint64 shift) private {
        _open(shift);
        _fill(48_000e6, FIRST);
        uint64 friday = 10_000e6 - shift;
        _balances(0, 65_695_272951, friday, 0);
        _balances(1, 107_204_727049, 16_318_484153 + shift, 0);
        _balances(2, 159_600e6, 24_293_985372, 0);
        _balances(3, 0, 0, 0);
        assertEq(source.pending(), 332_500e6);
        _claim(3);
        _claim(0);
        _claim(0);
        assertEq(decrypt(token.balance(clients[0]), address(token), "A"), friday);
        _balances(0, 65_695_272951, 0, friday);
        _claim(2);
        vm.warp(block.timestamp + 3 days);
        _fill(332_500e6, SECOND);
        _balances(0, 0, 69_306_978698, friday);
        _balances(1, 0, 129_416_967502 + shift, 0);
        _balances(2, 0, 168_374_272660, 24_293_985372);
        _balances(3, 0, 0, 0);
        _claim(2);
        _claim(1);
        _claim(0);
        _balances(1, 0, 0, 129_416_967502 + shift);
        assertEq(decrypt(token.balance(clients[0]), address(token), "A"), 79_306_978698 - shift);
        assertEq(decrypt(token.balance(clients[1]), address(token), "B"), 129_416_967502 + shift);
        assertEq(decrypt(token.balance(clients[2]), address(token), "C"), 192_668_258032);
        assertEq(decrypt(token.balance(clients[3]), address(token), "D"), 0);
        assertEq(usd.balanceOf(address(token)), FIRST + SECOND);
        assertEq(order.collectedCash(), FIRST + SECOND);
        assertEq(source.retired(), 380_500e6);
        assertEq(source.free(), 3_200_000e6 - 380_500e6);
        assertEq(source.pending(), 0);
        assertEq(uint8(order.phase()), uint8(IWindowTwo.Phase.Settled));
        (euint64 sold, euint64 remaining, euint64 cash) = order.allocation(1, clients[0]);
        assertEq(decrypt(sold, address(order), "A"), 9_483_828877 - shift);
        assertEq(_read(remaining), 65_695_272951);
        assertEq(_read(cash), friday);
    }

    function testMain() public {
        _scenario(0);
    }

    function testOneAtomControl() public {
        _scenario(1);
    }

    function testRosterAndChain() public {
        address[4] memory bad = clients;
        bad[2] = bad[0];
        vm.expectRevert(WindowTwo.InvalidConfiguration.selector);
        new WindowTwo(bad, registrar, address(token));
        vm.expectRevert(WindowTwo.InvalidConfiguration.selector);
        new WindowTwo(clients, clients[1], address(token));
        vm.chainId(56);
        vm.expectRevert(WindowTwo.InvalidConfiguration.selector);
        new WindowTwo(clients, registrar, address(token));
        vm.chainId(97);
        vm.expectRevert(WindowTwo.InvalidConfiguration.selector);
        new WindowTwo(clients, registrar, address(token));
    }

    function testBoundProofAndCap() public {
        address a = clients[0];
        (externalEuint64 input, bytes memory proof) = encryptUint64(type(uint64).max, address(order), a);
        vm.expectRevert(WindowTwo.Unauthorized.selector);
        order.reserve(input, proof);
        vm.prank(clients[1]);
        vm.expectRevert();
        order.reserve(input, proof);
        WindowTwo other = new WindowTwo(clients, registrar, address(token));
        vm.prank(a);
        vm.expectRevert();
        other.reserve(input, proof);
        vm.startPrank(a);
        vm.expectRevert(WindowTwo.InvalidInput.selector);
        order.reserve(input, "");
        order.reserve(input, proof);
        vm.expectRevert(WindowTwo.InvalidInput.selector);
        order.reserve(input, proof);
        vm.stopPrank();
        vm.expectRevert(WindowTwo.InvalidInput.selector);
        order.seal();
        (euint64 reserved, euint64 free,,,) = order.statement(a);
        assertEq(_read(reserved), 800_000e6);
        assertEq(_read(free), 0);
        vm.warp(order.deadline());
        order.expire();
        (, free,,,) = order.statement(a);
        assertEq(_read(free), 800_000e6);
        _balances(0, 0, 0, 0);
    }

    function _blocked(uint64[4] memory amounts) private {
        (uint64 total, bytes memory proof) = _seal(amounts);
        assertEq(total, 0);
        order.dispatch(total, proof);
        assertEq(uint8(order.phase()), uint8(IWindowTwo.Phase.Voided));
        assertEq(source.pending(), 0);
        assertEq(source.free(), 3_200_000e6);
        for (uint256 i; i < 4; i++) {
            (, euint64 free,,,) = order.statement(clients[i]);
            assertEq(_read(free), 800_000e6);
            _balances(i, 0, 0, 0);
        }
        vm.expectRevert(WindowTwo.WrongPhase.selector);
        order.dispatch(total, proof);
    }

    function testConcentrated() public {
        _blocked([uint64(372_890e6), 3_805e6, 3_805e6, 0]);
    }

    function testPadded() public {
        _blocked([uint64(380_500e6), 0, 0, 0]);
    }

    function testBelowMinimum() public {
        _blocked([uint64(250e6), 250e6, 250e6, 250e6 - 1]);
    }

    function testAboveMaximum() public {
        _blocked([uint64(225_000e6), 225_000e6, 225_000e6 + 1, 225_000e6]);
    }

    function testConcentrationBoundaryAndProofReplay() public {
        (uint64 total, bytes memory proof) = _seal([uint64(0), 400e6, 500e6, 100e6]);
        assertEq(total, 1_000e6);
        vm.expectRevert();
        order.dispatch(total + 1, proof);
        vm.expectRevert();
        order.dispatch(0, proof);
        order.dispatch(total, proof);
        vm.expectRevert(WindowTwo.WrongPhase.selector);
        order.dispatch(total, proof);
        vm.warp(order.deadline());
        vm.expectRevert(WindowTwo.WrongPhase.selector);
        order.expire();
        vm.expectRevert(MockFund.InvalidOrder.selector);
        source.request(1);
        _fill(total, 1_000_000e6);
        _balances(3, 0, 100_000e6, 0);
    }

    function testTimeoutInvalidatesRelease() public {
        (uint64 total, bytes memory proof) = _seal([uint64(250e6), 250e6, 250e6, 250e6]);
        vm.expectRevert(WindowTwo.WrongPhase.selector);
        order.expire();
        vm.warp(order.deadline());
        vm.expectRevert(WindowTwo.WrongPhase.selector);
        order.dispatch(total, proof);
        order.expire();
        vm.expectRevert(WindowTwo.WrongPhase.selector);
        order.expire();
        vm.expectRevert(WindowTwo.WrongPhase.selector);
        order.dispatch(total, proof);
        assertEq(source.pending(), 0);
        _balances(0, 0, 0, 0);
    }

    function testAccessControl() public {
        _open(0);
        _fill(48_000e6, FIRST);
        _claim(0);
        (euint64 reserved, euint64 free, euint64 remaining, euint64 credit, euint64 received) =
            order.statement(clients[0]);
        (euint64 sold,, euint64 cash) = order.allocation(1, clients[0]);
        euint64[7] memory values = [reserved, free, remaining, credit, received, sold, cash];
        for (uint256 i; i < values.length; ++i) {
            bytes32 h = euint64.unwrap(values[i]);
            assertTrue(acl.persistAllowed(h, clients[0]));
            assertTrue(acl.persistAllowed(h, registrar));
            assertTrue(acl.persistAllowed(h, address(order)));
            assertFalse(acl.persistAllowed(h, clients[1]));
            assertFalse(acl.persistAllowed(h, address(token)));
            assertFalse(acl.isAllowedForDecryption(h));
        }
        assertTrue(acl.isAllowedForDecryption(euint64.unwrap(order.release())));
        assertEq(decrypt(received, address(order), "A"), 10_000e6);
        vm.expectRevert();
        this.readAsOutsider(received);
        vm.expectRevert(WindowTwo.Unauthorized.selector);
        order.claim();
    }

    function readAsOutsider(euint64 handle) external returns (uint64) {
        return decrypt(handle, address(order), "B");
    }

    function testBackingAndLimits() public {
        _open(0);
        usd.mint(address(order), 9);
        usd.mint(address(source), 7);
        usd.mint(address(token), 3);
        vm.expectRevert(WindowTwo.Unauthorized.selector);
        order.fund(1, 1);
        vm.startPrank(registrar);
        vm.expectRevert(WindowTwo.InvalidFill.selector);
        order.fund(0, 1);
        vm.expectRevert(WindowTwo.InvalidFill.selector);
        order.fund(1, 0);
        vm.expectRevert(WindowTwo.InvalidFill.selector);
        order.fund(380_500e6 + 1, FIRST);
        vm.expectRevert(WindowTwo.InvalidFill.selector);
        order.fund(1, 1_000_000e6);
        usd.approve(address(order), 0);
        vm.expectRevert();
        order.fund(1, 1);
        usd.approve(address(order), 1_000_000e6);
        token.faults(true, false, false, 1);
        vm.expectRevert(WindowTwo.BackingMismatch.selector);
        order.fund(48_000e6, FIRST);
        token.faults(false, false, false, 2);
        vm.expectRevert(WindowTwo.InvalidConfiguration.selector);
        order.fund(48_000e6, FIRST);
        token.faults(false, false, false, 1);
        vm.stopPrank();
        assertEq(usd.balanceOf(registrar), 1_000_000e6);
        assertEq(source.pending(), 380_500e6);
        assertEq(order.fillCount(), 0);
        _fill(48_000e6, FIRST);
        assertEq(usd.balanceOf(address(order)), 9);
        assertEq(usd.balanceOf(address(source)), 7);
        assertEq(usd.balanceOf(address(token)), FIRST + 3);
        assertEq(usd.allowance(address(order), address(token)), 0);
        vm.prank(registrar);
        vm.expectRevert(WindowTwo.InvalidFill.selector);
        order.fund(332_500e6, 1_000_000e6 - FIRST + 1);
    }

    function testRetryAndInterruptedAllocation() public {
        _open(0);
        vm.prank(registrar);
        order.fund(48_000e6, FIRST);
        vm.expectRevert(WindowTwo.WrongPhase.selector);
        order.allocateCash();
        vm.prank(clients[0]);
        vm.expectRevert(WindowTwo.WrongPhase.selector);
        order.claim();
        order.allocateShares();
        vm.expectRevert(WindowTwo.WrongPhase.selector);
        order.allocateShares();
        vm.prank(registrar);
        vm.expectRevert(WindowTwo.WrongPhase.selector);
        order.fund(1, 1);
        order.allocateCash();
        vm.expectRevert(WindowTwo.WrongPhase.selector);
        order.allocateCash();
        token.faults(false, true, false, 1);
        _claim(0);
        _balances(0, 65_695_272951, 10_000e6, 0);
        token.faults(false, false, true, 1);
        vm.prank(clients[0]);
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        order.claim();
        token.faults(false, false, false, 1);
        vm.prank(registrar);
        order.fund(332_500e6, SECOND);
        order.allocateShares();
        _claim(0);
        _balances(0, 0, 0, 10_000e6);
        order.allocateCash();
        _balances(0, 0, 69_306_978698, 10_000e6);
    }

    function testThreeFillsAtMaximum() public {
        (uint64 total, bytes memory proof) = _seal([uint64(225_000e6), 225_000e6, 225_000e6, 225_000e6]);
        assertEq(total, 900_000e6);
        order.dispatch(total, proof);
        _fill(1, 1);
        _balances(0, 225_000e6, 0, 0);
        _balances(3, 225_000e6 - 1, 1, 0);
        _fill(1, 1);
        _fill(total - 2, 1_000_000e6 - 2);
        uint64 sum;
        for (uint256 i; i < 4; i++) {
            (,, euint64 remaining, euint64 credit,) = order.statement(clients[i]);
            assertEq(_read(remaining), 0);
            sum += _read(credit);
        }
        assertEq(sum, 1_000_000e6);
        assertEq(order.pendingShares(), 0);
    }
}
