// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IWindowTwo} from "../IWindowTwo.sol";

/// @dev Local fixtures only. The real pair on chain 97 is fixed by WindowTwo.
contract LocalUSD is ERC20 {
    constructor() ERC20("Test Dollar", "TEST") {
        require(block.chainid == 31337);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract LocalCash is ZamaBscConfig {
    LocalUSD public immutable underlying;
    uint8 public constant decimals = 6;
    uint256 public constant maxTotalSupply = type(uint64).max;
    uint256 public rate = 1;
    mapping(address => euint64) public balance;
    bool public shortWrap;
    bool public refuse;
    bool public reenter;

    constructor(LocalUSD usd) {
        require(block.chainid == 31337);
        underlying = usd;
    }

    function faults(bool short_, bool refuse_, bool reenter_, uint256 rate_) external {
        shortWrap = short_;
        refuse = refuse_;
        reenter = reenter_;
        rate = rate_;
    }

    function inferredTotalSupply() external view returns (uint256) {
        return underlying.balanceOf(address(this)) / rate;
    }

    function wrap(address to, uint256 amount) external returns (euint64 minted) {
        if (shortWrap) amount--;
        require(underlying.transferFrom(msg.sender, address(this), amount));
        require(amount <= type(uint64).max);
        minted = FHE.asEuint64(uint64(amount));
        _set(to, FHE.add(balance[to], minted));
        FHE.allowTransient(minted, msg.sender);
    }

    function confidentialTransfer(address to, euint64 requested) external returns (euint64 actual) {
        require(FHE.isAllowed(requested, msg.sender));
        if (reenter) IWindowTwo(msg.sender).claim();
        euint64 zero = FHE.asEuint64(0);
        actual = refuse ? zero : FHE.select(FHE.ge(balance[msg.sender], requested), requested, zero);
        _set(msg.sender, FHE.sub(balance[msg.sender], actual));
        _set(to, FHE.add(balance[to], actual));
        FHE.allowThis(actual);
        FHE.allow(actual, to);
        FHE.allow(actual, msg.sender);
    }

    function _set(address owner, euint64 value) private {
        balance[owner] = FHE.allowThis(value);
        FHE.allow(value, owner);
    }
}
