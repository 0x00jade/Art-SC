// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

contract SignatureVerifier {
  modifier isVerified(bytes memory _verificationData) {
    bool _isVerified = verify(_verificationData);
    require(_isVerified, 'Signature verification failed');
    _;
  }

  // function getMessageHash(address _userAddress, uint256 _nonce) public pure returns (bytes32) {
  //   return keccak256(abi.encodePacked(_userAddress, _nonce));
  // }

  // function getEthSignedMessageHash(bytes32 _messageHash) public pure returns (bytes32) {
  //   return keccak256(abi.encodePacked('\x19Ethereum Signed Message:\n32', _messageHash));
  // }

  function verify(bytes memory _verificationData) public view returns (bool) {
    (address _serverAddress, uint256 _timeToLive, bytes32 _ethSignedMessageHash, bytes memory signature) = abi.decode(
      _verificationData,
      (address, uint256, bytes32, bytes)
    );
    require(block.timestamp < _timeToLive, 'Verification hash is expired');

    return recoverSigner(_ethSignedMessageHash, signature) == _serverAddress;
  }

  function recoverSigner(bytes32 _messageHash, bytes memory _signature) public pure returns (address) {
    (bytes32 r, bytes32 s, uint8 v) = splitSignature(_signature);
    return ecrecover(_messageHash, v, r, s);
  }

  function splitSignature(bytes memory sig) public pure returns (bytes32 r, bytes32 s, uint8 v) {
    require(sig.length == 65, 'invalid signature length');

    assembly ('memory-safe') {
      r := mload(add(sig, 32))
      s := mload(add(sig, 64))
      v := byte(0, mload(add(sig, 96)))
    }
  }
}
