// SPDX-License-Identifier: GPL-3.0-only
pragma solidity ^0.8.17;

contract AuctionFractions {
  address public auctionFractionsImpl;

  constructor(address auctionFractionsImpl_) {
    auctionFractionsImpl = auctionFractionsImpl_;
  }

  fallback() external payable {
    assembly {
      calldatacopy(0, 0, calldatasize())
      let result := delegatecall(gas(), sload(auctionFractionsImpl.slot), 0, calldatasize(), 0, 0) // replace 2nd parameter by AuctionFractionsImpl address on deploy
      returndatacopy(0, 0, returndatasize())
      switch result
      case 0 {
        revert(0, returndatasize())
      }
      default {
        return(0, returndatasize())
      }
    }
  }
}
