// SPDX-License-Identifier: MIT

pragma solidity ^0.8.17;
pragma abicoder v2;

import '@openzeppelin/contracts/token/ERC20/IERC20.sol';
import '@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol';
import '@openzeppelin/contracts/token/ERC721/IERC721.sol';
import '@openzeppelin/contracts/token/ERC1155/IERC1155.sol';
import './interfaces/ITransferExecutor.sol';
import './lib/LibTransfer.sol';
import './lib/LibPart.sol';

abstract contract TransferExecutor is ITransferExecutor {
  using SafeERC20 for IERC20;
  using LibTransfer for address;

  // function __TransferExecutor_init_unchained() internal {}

  function transfer(LibAsset.Asset memory asset, address from, address to) internal override {
    if (asset.assetType.assetClass == LibAsset.ETH_ASSET_CLASS) {
      to.transferEth(asset.value);
    } else if (asset.assetType.assetClass == LibAsset.ERC20_ASSET_CLASS) {
      address token = abi.decode(asset.assetType.data, (address));
      SafeERC20.safeTransferFrom(IERC20(token), from, to, asset.value);
    } else if (asset.assetType.assetClass == LibAsset.ERC721_ASSET_CLASS) {
      require(asset.value == 1, 'erc721 value error');
      IERC721(asset.token).safeTransferFrom(from, to, asset.tokenId, '');
    } else if (asset.assetType.assetClass == LibAsset.ERC1155_ASSET_CLASS) {
      IERC1155(asset.token).safeTransferFrom(from, to, asset.tokenId, asset.value, '');
    } else {
      revert('asetClass is invalid');
    }
  }
}
