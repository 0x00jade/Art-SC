import {SignerWithAddress} from 'hardhat-deploy-ethers/signers';
import EIP712 from './EIP712';
import {web3} from './web-service';
// import {EIP712} from './EIP712';

interface AssetType {
  assetClass: string;
  data: string;
}

interface Asset {
  assetType: AssetType;
  value: string | number;
  token: string;
  tokenId: string | number;
}

interface Order {
  maker: string;
  makeAsset: Asset;
  taker: string;
  takeAsset: Asset;
  salt: number;
  start: number;
  end: number;
  dataType: string;
  data: string;
}

const Types = {
  AssetType: [
    {name: 'assetClass', type: 'bytes4'},
    {name: 'data', type: 'bytes'},
  ],
  Asset: [
    {name: 'assetType', type: 'AssetType'},
    {name: 'value', type: 'uint256'},
    {name: 'token', type: 'address'},
    {name: 'tokenId', type: 'uint256'},
  ],
  Order: [
    {name: 'maker', type: 'address'},
    {name: 'makeAsset', type: 'Asset'},
    {name: 'taker', type: 'address'},
    {name: 'takeAsset', type: 'Asset'},
    {name: 'salt', type: 'uint256'},
    {name: 'start', type: 'uint256'},
    {name: 'end', type: 'uint256'},
    {name: 'dataType', type: 'bytes4'},
    {name: 'data', type: 'bytes'},
  ],
};

const TypesMint721 = {
  Part: [
    {name: 'account', type: 'address'},
    {name: 'value', type: 'uint96'},
  ],
  Mint721: [
    {name: 'tokenId', type: 'uint256'},
    {name: 'tokenURI', type: 'string'},
    {name: 'creators', type: 'Part[]'},
    {name: 'royalties', type: 'Part[]'},
  ],
};

const TypesMint1155 = {
  Part: [
    {name: 'account', type: 'address'},
    {name: 'value', type: 'uint96'},
  ],
  Mint1155: [
    {name: 'tokenId', type: 'uint256'},
    {name: 'supply', type: 'uint256'},
    {name: 'tokenURI', type: 'string'},
    {name: 'creators', type: 'Part[]'},
    {name: 'royalties', type: 'Part[]'},
  ],
};

function AssetType(assetClass: string, data: string): AssetType {
  return {assetClass, data};
}

function Asset(
  assetClass: string,
  assetData: string,
  value: string | number,
  token: string,
  tokenId: string | number
): Asset {
  return {assetType: AssetType(assetClass, assetData), value, token, tokenId};
}

function Order(
  maker: string,
  makeAsset: Asset,
  taker: string,
  takeAsset: Asset,
  salt: number,
  start: number,
  end: number,
  dataType: string,
  data: string
) {
  return {maker, makeAsset, taker, takeAsset, salt, start, end, dataType, data};
}

async function sign(order: Order, account: SignerWithAddress, verifyingContract: string): Promise<string> {
  const chainId = Number(await web3.eth.getChainId());
  const sig = await account._signTypedData(
    {
      name: 'FraArt',
      version: '1',
      chainId,
      verifyingContract,
    },
    Types,
    order
  );
  return sig;
}
export {AssetType, Asset, Order, sign};
