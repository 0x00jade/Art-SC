// SPDX-License-Identifier: MIT

pragma solidity ^0.8.17;
pragma abicoder v2;

import './FraArtMarketplaceCore.sol';
import './TransferManager.sol';

contract FraArtMarketplace is FraArtMarketplaceCore, TransferManager {
  constructor() EIP712('FraArt', '1') {
    isOperators[msg.sender] = true;
  }
}
