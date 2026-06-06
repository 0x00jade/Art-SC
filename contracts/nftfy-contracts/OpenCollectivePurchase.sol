// SPDX-License-Identifier: GPL-3.0-only
pragma solidity ^0.8.17;

import {Ownable} from '@openzeppelin/contracts/access/Ownable.sol';
import {IERC20} from '@openzeppelin/contracts/token/ERC20/IERC20.sol';
import {SafeERC20} from '@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol';
import {ERC721Holder} from '@openzeppelin/contracts/token/ERC721/utils/ERC721Holder.sol';
import {IERC721} from '@openzeppelin/contracts/token/ERC721/IERC721.sol';
import {ReentrancyGuard} from '@openzeppelin/contracts/security/ReentrancyGuard.sol';
import {IAuctionFractionalizer} from './IAuctionFractionalizer.sol';
import {SafeERC721} from './SafeERC721.sol';

contract OpenCollectivePurchase is ERC721Holder, Ownable, ReentrancyGuard {
  using SafeERC20 for IERC20;
  using SafeERC721 for IERC721;

  enum State {
    Created,
    Ended,
    Canceled
  }

  struct BuyerInfo {
    uint256 amount;
  }

  struct ListingInfo {
    State state;
    address payable seller;
    address collection;
    uint256 tokenId;
    bool listed;
    address paymentToken;
    uint256 targetAmount;
    uint256 reservePrice;
    uint256 serviceFee;
    uint256 priceMultiplier;
    bytes extra;
    uint256 amount;
    uint256 fractionsMaxSupply;
    uint256 fractionsCount;
    address fractions;
    uint256 endDate;
    mapping(address => BuyerInfo) buyers;
  }

  struct CreatorInfo {
    address payable creator;
    uint256 fee;
  }

  uint8 public constant FRACTIONS_DECIMALS = 0;

  uint256 public platformFee;
  address payable public vault;
  mapping(bytes32 => address) public fractionalizers;

  mapping(address => uint256) private balances;
  mapping(address => mapping(uint256 => bool)) private items;
  ListingInfo[] public listings;
  CreatorInfo[] public creators;

  modifier inState(uint256 _listingId, State _state) {
    ListingInfo storage _listing = listings[_listingId];
    require(_state == _listing.state, 'not available due to mismatched state');
    _;
  }

  modifier onlyCreator(uint256 _listingId) {
    CreatorInfo storage _creator = creators[_listingId];
    require(msg.sender == _creator.creator, 'only creator');
    _;
  }

  constructor(uint256 _platformFee, address payable _vault) {
    require(_platformFee <= 100e16, 'invalid fee');
    require(_vault != address(0), 'invalid address');
    platformFee = _platformFee;
    vault = _vault;
  }

  function listingCount() external view returns (uint256 _count) {
    return listings.length;
  }

  function getFractionPriceAtJoining(uint256 _listingId) public view returns (uint256) {
    ListingInfo storage _listing = listings[_listingId];
    uint256 fractionPrice = _listing.targetAmount / _listing.fractionsMaxSupply;
    return fractionPrice;
  }

  function getValidFractionPriceAtJoining(uint256 _listingId, uint256 _amount) public view returns (uint256) {
    ListingInfo storage _listing = listings[_listingId];
    uint256 fractionsAmount = (_amount * _listing.fractionsMaxSupply) / _listing.targetAmount;
    uint256 validAmount = (fractionsAmount * _listing.targetAmount) / _listing.fractionsMaxSupply;
    return validAmount;
  }

  function buyers(uint256 _listingId, address _buyer) external view returns (uint256 _amount) {
    ListingInfo storage _listing = listings[_listingId];
    BuyerInfo storage _info = _listing.buyers[_buyer];
    return _info.amount;
  }

  function status(uint256 _listingId) external view returns (string memory _status) {
    ListingInfo storage _listing = listings[_listingId];
    if (_listing.state == State.Created) return 'CREATED';
    if (_listing.state == State.Ended) return 'ENDED';
    return 'CANCELED';
  }

  function buyerFractionsCount(
    uint256 _listingId,
    address _buyer
  ) external view inState(_listingId, State.Ended) returns (uint256 _fractionsCount) {
    ListingInfo storage _listing = listings[_listingId];
    uint256 _amount = _listing.buyers[_buyer].amount;
    _fractionsCount = (_amount * _listing.fractionsCount) / _listing.reservePrice;
    return _fractionsCount;
  }

  function sellerPayout(
    uint256 _listingId
  ) external view returns (uint256 _netAmount, uint256 _feeAmount, uint256 _creatorFeeAmount) {
    ListingInfo storage _listing = listings[_listingId];
    CreatorInfo storage _creator = creators[_listingId];
    uint256 _amount = _listing.amount;
    _feeAmount = (_amount * _listing.serviceFee) / 1e18;
    _creatorFeeAmount = (_amount * _creator.fee) / 1e18;
    _netAmount = _amount - (_feeAmount + _creatorFeeAmount);
  }

  function setVaultAndPlatformFee(address payable _vault, uint256 _platformFee) external onlyOwner {
    require(_platformFee <= 70e16, 'invalid fee'); // max platform fee is 70%
    require(_vault != address(0), 'invalid address');

    platformFee = _platformFee;
    vault = _vault;

    emit UpdateVaultFee(_vault, _platformFee);
  }

  function setCreatorFee(
    uint256 _listingId,
    uint256 _fee
  ) public onlyCreator(_listingId) inState(_listingId, State.Created) {
    CreatorInfo storage _creator = creators[_listingId];
    require(platformFee + _fee <= 100e16, 'invalid fee');
    _creator.fee = _fee;
    emit UpdateCreatorFee(_listingId, _fee);
  }

  function addFractionalizer(bytes32 _type, address _fractionalizer) external onlyOwner {
    require(fractionalizers[_type] == address(0), 'already defined');
    fractionalizers[_type] = _fractionalizer;
    emit AddFractionalizer(_type, _fractionalizer);
  }

  function list(
    address _collection,
    uint256 _tokenId,
    bool _listed,
    uint256 _fee,
    address _paymentToken,
    uint256 _targetAmount,
    uint256 _joinAmount,
    uint256 _priceMultiplier,
    uint256 _fractionsMaxSupply,
    uint256 _endDate,
    bytes calldata _extra
  ) external payable nonReentrant returns (uint256 _listingId) {
    address payable _creator = payable(msg.sender);
    require(_fee <= 30e16, 'invalid fee'); // max creator fee is 30%
    require(0 < _priceMultiplier && _priceMultiplier <= 10000, 'invalid multiplier'); // from 1% up to 100x
    require(_endDate > block.timestamp, 'invalid endDate');
    _validate(_extra);

    _listingId = listings.length;
    listings.push();
    ListingInfo storage listingInfo = listings[_listingId];
    listingInfo.state = State.Created;
    listingInfo.seller = payable(address(0)); // seller is the one who calls acquire() function
    listingInfo.collection = _collection;
    listingInfo.tokenId = _tokenId;
    listingInfo.listed = _listed;
    listingInfo.paymentToken = _paymentToken;
    listingInfo.targetAmount = _targetAmount;
    listingInfo.reservePrice = 0;
    listingInfo.priceMultiplier = _priceMultiplier;
    listingInfo.extra = _extra;
    listingInfo.amount = 0;
    listingInfo.fractionsMaxSupply = _fractionsMaxSupply;
    listingInfo.fractionsCount = 0;
    listingInfo.fractions = address(0);
    listingInfo.endDate = _endDate;
    listingInfo.serviceFee = platformFee;
    creators.push(CreatorInfo({creator: _creator, fee: _fee}));
    emit Listed(_listingId, _creator);

    _join(_listingId, _joinAmount);
    return _listingId;
  }

  // function updateListing(
  //   uint256 _listingId,
  //   uint256 _fee,
  //   address _paymentToken,
  //   uint256 _targetAmount,
  //   uint256 _priceMultiplier,
  //   uint256 _fractionsMaxSupply,
  //   uint256 _endDate,
  //   bytes calldata _extra
  // ) external nonReentrant onlyCreator(_listingId) inState(_listingId, State.Created) {
  //   ListingInfo storage _listing = listings[_listingId];
  //   require(_listing.amount == 0, '[updateListing] Amount is not equal to 0');
  //   require(platformFee + _fee <= 10e16, 'invalid fee'); // max total fee is 10%
  //   require(0 < _priceMultiplier && _priceMultiplier <= 10000, 'invalid multiplier'); // from 1% up to 100x
  //   _validate(_extra);
  //   _listing.paymentToken = _paymentToken;
  //   _listing.targetAmount = _targetAmount;
  //   _listing.priceMultiplier = _priceMultiplier;
  //   _listing.extra = _extra;
  //   _listing.fractionsMaxSupply = _fractionsMaxSupply;
  //   setCreatorFee(_listingId, _fee);
  //   emit ListingUpdated(_listingId);
  // }

  // function cancel(uint256 _listingId) external nonReentrant onlyCreator(_listingId) inState(_listingId, State.Created) {
  //   ListingInfo storage _listing = listings[_listingId];
  //   require(_listing.amount == 0, 'pool has funds');
  //   _listing.listed = false;
  //   _listing.state = State.Canceled;
  //   emit Canceled(_listingId, msg.sender);
  // }

  function _join(uint256 _listingId, uint256 _amount) private inState(_listingId, State.Created) {
    address payable _buyer = payable(msg.sender);
    uint256 _value = msg.value;
    ListingInfo storage _listing = listings[_listingId];
    require(_listing.endDate > block.timestamp, 'listing expired');
    require(_listing.amount < _listing.targetAmount, 'Target reached');
    require(_amount <= getMaximumJoinAmount(_listingId), 'Join amount is too big');
    uint256 fractionsAmount = (_amount * _listing.fractionsMaxSupply) / _listing.targetAmount;
    uint256 validAmount = (fractionsAmount * _listing.targetAmount) / _listing.fractionsMaxSupply;
    _safeTransferFrom(_listing.paymentToken, _buyer, _value, payable(address(this)), validAmount);
    balances[_listing.paymentToken] += validAmount;
    _listing.amount += validAmount;
    _listing.buyers[_buyer].amount += validAmount;
    _listing.reservePrice = _listing.amount;
    emit Join(_listingId, _buyer, validAmount);
  }

  function join(uint256 _listingId, uint256 _amount) public payable nonReentrant inState(_listingId, State.Created) {
    _join(_listingId, _amount);
  }

  function getMaximumJoinAmount(uint256 _listingId) public view returns (uint256) {
    ListingInfo storage _listing = listings[_listingId];
    require(_listing.targetAmount > _listing.amount, 'Target reached');
    return _listing.targetAmount - _listing.amount;
  }

  function leave(uint256 _listingId) external nonReentrant inState(_listingId, State.Created) {
    address payable _buyer = payable(msg.sender);
    ListingInfo storage _listing = listings[_listingId];
    CreatorInfo storage _creator = creators[_listingId];
    if (_buyer == _creator.creator) {
      require(block.timestamp > _listing.endDate, 'creator cannot leave before endDate');
    }
    uint256 _amount = _listing.buyers[_buyer].amount;
    require(_amount > 0, 'insufficient balance');
    _listing.buyers[_buyer].amount = 0;
    _listing.amount -= _amount;
    _listing.reservePrice = _listing.amount;
    balances[_listing.paymentToken] -= _amount;
    _safeTransfer(_listing.paymentToken, _buyer, _amount);
    emit Leave(_listingId, _buyer, _amount);
  }

  function acquire(uint256 _listingId) public nonReentrant inState(_listingId, State.Created) {
    address payable _seller = payable(msg.sender);
    ListingInfo storage _listing = listings[_listingId];

    require(_listing.amount >= _listing.targetAmount, 'Target not reached');
    require(block.timestamp <= _listing.endDate, 'Cannot acquire due to listing ended');

    IERC721(_listing.collection).transferFrom(_seller, address(this), _listing.tokenId);
    items[_listing.collection][_listing.tokenId] = true;
    _listing.seller = _seller;
    emit Acquired(_listingId);
  }

  function relist(
    uint256 _listingId,
    address _auctionFractionsImpl
  ) internal nonReentrant onlyCreator(_listingId) inState(_listingId, State.Created) {
    ListingInfo storage _listing = listings[_listingId];
    require(_listing.amount >= _listing.targetAmount, 'Target not reached');
    require(items[_listing.collection][_listing.tokenId] == true, 'Listing is not acquired');
    require(_listing.seller != address(0), 'No seller');
    uint256 _fractionPrice = _listing.reservePrice / _listing.fractionsMaxSupply;
    uint256 _relistFractionPrice = (_listing.priceMultiplier * _fractionPrice) / 100;
    _listing.state = State.Ended;
    _listing.fractions = _fractionalize(_listingId, _relistFractionPrice, _auctionFractionsImpl);
    _listing.fractionsCount = _balanceOf(_listing.fractions);
    items[_listing.collection][_listing.tokenId] = false;
    balances[_listing.fractions] = _listing.fractionsCount;
    emit Relisted(_listingId);
  }

  function payout(uint256 _listingId) internal nonReentrant onlyCreator(_listingId) inState(_listingId, State.Ended) {
    ListingInfo storage _listing = listings[_listingId];
    CreatorInfo storage _creator = creators[_listingId];
    uint256 _amount = _listing.amount;
    require(_amount > 0, 'insufficient balance');
    uint256 _feeAmount = (_amount * _listing.serviceFee) / 1e18;
    uint256 _creatorFeeAmount = (_amount * _creator.fee) / 1e18;
    uint256 _netAmount = _amount - (_feeAmount + _creatorFeeAmount);
    _listing.amount = 0;
    balances[_listing.paymentToken] -= _amount;
    _safeTransfer(_listing.paymentToken, _creator.creator, _creatorFeeAmount);
    _safeTransfer(_listing.paymentToken, vault, _feeAmount);
    _safeTransfer(_listing.paymentToken, _listing.seller, _netAmount);
    emit Payout(_listingId, _listing.seller, _netAmount, _feeAmount, _creatorFeeAmount);
  }

  function claim(uint256 _listingId, address payable _buyer) public nonReentrant inState(_listingId, State.Ended) {
    ListingInfo storage _listing = listings[_listingId];
    uint256 _amount = _listing.buyers[_buyer].amount;
    require(_amount > 0, 'insufficient balance');
    uint256 _fractionsCount = (_amount * _listing.fractionsCount) / _listing.reservePrice;
    _listing.buyers[_buyer].amount = 0;
    balances[_listing.fractions] -= _fractionsCount;
    _safeTransfer(_listing.fractions, _buyer, _fractionsCount);
    emit Claim(_listingId, _buyer, _amount, _fractionsCount);
  }

  function relistPayoutAndClaim(
    uint256 _listingId,
    address payable[] calldata _buyers,
    address _auctionFractionsImpl
  ) external onlyCreator(_listingId) {
    ListingInfo storage _listing = listings[_listingId];
    if (_listing.state != State.Ended) {
      relist(_listingId, _auctionFractionsImpl);
    }
    if (_listing.amount > 0) {
      payout(_listingId);
    }
    for (uint256 _i = 0; _i < _buyers.length; _i++) {
      address payable _buyer = _buyers[_i];
      if (_listing.buyers[_buyer].amount > 0) {
        claim(_listingId, _buyer);
      }
    }
    emit RelistPayoutAndClaim(_listingId, _buyers);
  }

  function redeemNFT(uint256 _listingId) public nonReentrant inState(_listingId, State.Created) {
    address payable _seller = payable(msg.sender);
    ListingInfo storage _listing = listings[_listingId];

    require(_seller == _listing.seller, 'not the seller');
    require(block.timestamp > _listing.endDate, 'listing is not ended');

    IERC721(_listing.collection).transferFrom(address(this), _seller, _listing.tokenId);
    items[_listing.collection][_listing.tokenId] = false;
    _listing.seller = payable(address(0));
    emit NFTRedeemed(_listingId);
  }

  function recoverLostFunds(address _token, address payable _to) external onlyOwner nonReentrant {
    uint256 _balance = balances[_token];
    uint256 _current = _balanceOf(_token);
    if (_current > _balance) {
      uint256 _excess = _current - _balance;
      _safeTransfer(_token, _to, _excess);
    }
  }

  function recoverLostItem(address _collection, uint256 _tokenId, address _to) external onlyOwner nonReentrant {
    if (items[_collection][_tokenId]) return;
    IERC721(_collection).safeTransfer(_to, _tokenId);
  }

  function erc20FractionEventEmitter(address fractions) external {
    emit ERC20FractionTransactionEvent(fractions);
  }

  function _validate(bytes calldata _extra) internal view {
    (bytes32 _type, , , uint256 _duration, uint256 _fee) = abi.decode(
      _extra,
      (bytes32, string, string, uint256, uint256)
    );
    require(fractionalizers[_type] != address(0), 'unsupported type');
    require(30 minutes <= _duration && _duration <= 731 days, 'invalid duration');
    require(_fee <= 100e16, 'invalid fee');
  }

  function _fractionalize(
    uint256 _listingId,
    uint256 _fractionPrice,
    address _auctionFractionsImpl
  ) internal returns (address _fractions) {
    ListingInfo storage _listing = listings[_listingId];
    (bytes32 _type, string memory _name, string memory _symbol, uint256 _duration) = abi.decode(
      _listing.extra,
      (bytes32, string, string, uint256)
    );
    IERC721(_listing.collection).approve(fractionalizers[_type], _listing.tokenId);
    return
      IAuctionFractionalizer(fractionalizers[_type]).fractionalize(
        _listing.collection,
        _listing.tokenId,
        _name,
        _symbol,
        FRACTIONS_DECIMALS,
        _listing.fractionsMaxSupply,
        _fractionPrice,
        _listing.paymentToken,
        0,
        _duration,
        _auctionFractionsImpl
      );
  }

  function _balanceOf(address _token) internal view returns (uint256 _balance) {
    if (_token == address(0)) {
      return address(this).balance;
    } else {
      return IERC20(_token).balanceOf(address(this));
    }
  }

  function _safeTransfer(address _token, address payable _to, uint256 _amount) internal {
    if (_token == address(0)) {
      _to.transfer(_amount);
    } else {
      IERC20(_token).safeTransfer(_to, _amount);
    }
  }

  function _safeTransferFrom(
    address _token,
    address payable _from,
    uint256 _value,
    address payable _to,
    uint256 _amount
  ) internal {
    if (_token == address(0)) {
      require(_value == _amount, 'invalid value');
      if (_to != address(this)) _to.transfer(_amount);
    } else {
      require(_value == 0, 'invalid value');
      IERC20(_token).safeTransferFrom(_from, _to, _amount);
    }
  }

  receive() external payable {}

  event UpdateVaultFee(address _vault, uint256 _fee);
  event UpdateCreatorFee(uint256 indexed _listingId, uint256 _fee);
  event AddFractionalizer(bytes32 indexed _type, address indexed _fractionalizer);
  event Listed(uint256 indexed _listingId, address indexed _creator);
  event ListingUpdated(uint256 indexed _listingId);
  event Canceled(uint256 indexed _listingId, address indexed _from);
  event Acquired(uint256 indexed _listingId);
  event Relisted(uint256 indexed _listingId);
  event Join(uint256 indexed _listingId, address indexed _buyer, uint256 _amount);
  event Leave(uint256 indexed _listingId, address indexed _buyer, uint256 _amount);
  event Payout(
    uint256 indexed _listingId,
    address indexed _seller,
    uint256 _netAmount,
    uint256 _feeAmount,
    uint256 _creatorFeeAmount
  );
  event Claim(uint256 indexed _listingId, address indexed _buyer, uint256 _amount, uint256 _fractionsCount);
  event RelistPayoutAndClaim(uint256 indexed _listingId, address payable[] indexed _buyers);
  event ERC20FractionTransactionEvent(address indexed _fractions);
  event NFTRedeemed(uint256 indexed _listingId);
}
