// SPDX-License-Identifier: MIT

pragma solidity ^0.8.0;
pragma abicoder v2;

import '../../contracts/marketplace/AssetMatcher.sol';

contract AssetMatcherTest is AssetMatcher {
    function matchAssetsTest(
        LibAsset.AssetType memory leftAssetType,
        LibAsset.AssetType memory rightAssetType,
        LibOrder.Order memory order
    ) external view returns (LibAsset.AssetType memory) {
        return matchAssets(leftAssetType, rightAssetType,order);
    }
}
