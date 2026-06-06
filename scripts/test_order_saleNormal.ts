import { Asset, Order } from '../test/utils/order';
import { web3 } from '../test/utils/web-service';
import { ETH, ERC721, encData, enc721Lazy, cancel, ORDER_DATA_V2, ORDER_DATA, ERC20, enc, matchOrders } from '../test/utils/assets';
import { SignerWithAddress } from 'hardhat-deploy-ethers/signers';
import EIP712 from '../test/utils/EIP712';
import { ethers } from 'hardhat';
const verifyContract = '0x45a13a7a2B0B5bb4b93A22Fe3c028799874C2269';
const buyer = '0x487F4674179709886AF687b5D5c30166A3cEC40A';
const seller = '0x34f36Ef27B40fFb98f59e7d6eAFCB302FC98611c';
const origin = '0xcd453124ECC0437399dE4B37A1490A7ADC19C62b';
const ZERO = '0x0000000000000000000000000000000000000000';
const nfts = [
  {
    address: '0xb0ca7804B8De72d68Ac9137c4C479976fed23CeA',
    tokenId: '7',
  },
];

const data_v1 = {
  recipient: ZERO,
  originFees: [
    {
      account: origin,
      value: 50,
    },
  ],
  isMakeFill: true,
};

async function main() {
  const [signer]: SignerWithAddress[] = await ethers.getSigners();
  const batchOrder: any[] = [];
  const arrRoy: any[] = [
    { account: "0xcd453124ECC0437399dE4B37A1490A7ADC19C62b", value: 500 },
    { account: "0x0f933845dBA13F2bc269621303AF5467B361F7A2", value: 500 },
  ];
  const amount1 = '2000000000000000';
  const amount2 = '14000000000000000';
  await Promise.all(
    nfts.map(async (nft) => {
      const encDataSeller = await encData(data_v1, verifyContract);
      const dataENC = await enc721Lazy(arrRoy, verifyContract);
      const now1 = new Date().getTime();
      const left = Order(
        seller,
        Asset(ERC721, dataENC, 1, nft.address, nft.tokenId),
        ZERO,
        Asset(ETH, '0x', amount1, ZERO, 0),
        now1,
        0,
        0,
        ORDER_DATA,
        encDataSeller
      );
      console.log('🚀 ~ file: test_order.ts:55 ~ nfts.map ~ left:', left);
      const now2 = new Date().getTime();
      const right = Order(
        buyer,
        Asset(ETH, '0x', amount1, ZERO, 0),
        ZERO,
        Asset(ERC721, dataENC, 1, nft.address, nft.tokenId),
        now2,
        0,
        0,
        ORDER_DATA,
        encDataSeller
      );
      console.log('🚀 ~ file: test_order.ts:66 ~ nfts.map ~ right:', right);
      const listing = await getSignature(left);
      const offer = await getSignature(right);


      batchOrder.push({
        orderLeft: left,
        signatureLeft: "0x6cd737c9ff19978ad8e5c12db5567ade4d2994229f03661299c82d9c04b9cad571888998ad517d7e7c2d1a0f01d6fdf20544a92e50a3aa70be542384613b3d3e1c",
        orderRight: right,
        signatureRight: "0x00",
      });
    })
  );
  // console.log(batchOrder);
  const res = await cancel(signer);
  // console.log(res);
}

async function getSignature(order: Order) {
  const chainId = Number(await web3.eth.getChainId());
  console.log('🚀 ~ file: test_order.ts:85 ~ getSignature ~ chainId:', chainId, verifyContract);
  const data = EIP712.createTypeData(
    {
      name: 'FraArt',
      version: '1',
      chainId,
      verifyingContract: verifyContract,
    },
    'Order',
    order,
    Types
  );
  console.log(JSON.stringify(data));
}
const Types = {
  AssetType: [
    { name: 'assetClass', type: 'bytes4' },
    { name: 'data', type: 'bytes' },
  ],
  Asset: [
    { name: 'assetType', type: 'AssetType' },
    { name: 'value', type: 'uint256' },
    { name: 'token', type: 'address' },
    { name: 'tokenId', type: 'uint256' },
  ],
  Order: [
    { name: 'maker', type: 'address' },
    { name: 'makeAsset', type: 'Asset' },
    { name: 'taker', type: 'address' },
    { name: 'takeAsset', type: 'Asset' },
    { name: 'salt', type: 'uint256' },
    { name: 'start', type: 'uint256' },
    { name: 'end', type: 'uint256' },
    { name: 'dataType', type: 'bytes4' },
    { name: 'data', type: 'bytes' },
  ],
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
