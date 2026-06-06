// SPDX-License-Identifier: MIT

pragma solidity ^0.8.0;
pragma abicoder v2;

import '../../contracts/marketplace/TransferExecutor.sol';

contract TransferExecutorTest is TransferExecutor {
  function transferAsset(LibAsset.Asset memory asset, address from, address to) external payable {
    transfer(asset, from, to);
  }
}
