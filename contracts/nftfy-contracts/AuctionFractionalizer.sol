// SPDX-License-Identifier: GPL-3.0-only
pragma solidity ^0.8.17;

import {IERC721} from '@openzeppelin/contracts/token/ERC721/IERC721.sol';
import {ReentrancyGuard} from '@openzeppelin/contracts/security/ReentrancyGuard.sol';
import {AuctionFractions} from './AuctionFractions.sol';
import {AuctionFractionsImpl} from './AuctionFractionsImpl.sol';
import {IAuctionFractionalizer} from './IAuctionFractionalizer.sol';

contract AuctionFractionalizer is IAuctionFractionalizer, ReentrancyGuard {
  address private _openCollectivePurchase;
  // nft address => tokenId => auctionFractionsImpl address
  mapping(address => mapping(uint256 => address)) public auctionFractionsImplList;

  modifier onlyOpenCollectivePurchase() {
    require(msg.sender == _openCollectivePurchase, 'only for OpenCollectivePurchase');
    _;
  }

  constructor(address _vault, address openCollectivePurchase_) {
    _openCollectivePurchase = openCollectivePurchase_;
  }

  function fractionalize(
    address _target,
    uint256 _tokenId,
    string memory _name,
    string memory _symbol,
    uint8 _decimals,
    uint256 _fractionsCount,
    uint256 _fractionPrice,
    address _paymentToken,
    uint256 _kickoff,
    uint256 _duration,
    address _auctionFractionsImpl
  ) external override nonReentrant onlyOpenCollectivePurchase returns (address _fractions) {
    address _from = msg.sender;
    auctionFractionsImplList[_target][_tokenId] = _auctionFractionsImpl;
    _fractions = address(new AuctionFractions(_auctionFractionsImpl));
    IERC721(_target).transferFrom(_from, _fractions, _tokenId);
    AuctionFractionsImpl(_fractions).initialize(
      _from,
      _target,
      _tokenId,
      _name,
      _symbol,
      _decimals,
      _fractionsCount,
      _fractionPrice,
      _paymentToken,
      _kickoff,
      _duration,
      _openCollectivePurchase
    );
    emit Fractionalize(_from, _target, _tokenId, _fractions);
    return _fractions;
  }

  event Fractionalize(address indexed _from, address indexed _target, uint256 indexed _tokenId, address _fractions);
}
