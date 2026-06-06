// SPDX-License-Identifier: MIT

pragma solidity ^0.8.0;

import '../../contracts/marketplace/OrderValidator.sol';

contract OrderValidatorTest is OrderValidator {
  constructor() EIP712('test', 'test') {}

  function validateOrder(LibOrder.Order memory order, bytes memory signature) external view {
    _verifySignature(order, signature);
  }
}
