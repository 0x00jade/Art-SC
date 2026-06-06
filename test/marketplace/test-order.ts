import {Asset, sign, Order} from '../utils/order';
import {ERC20, ORDER_DATA, enc} from '../utils/assets';
import {Artifact} from 'hardhat/types';
import {SignerWithAddress} from 'hardhat-deploy-ethers/signers';
import {Marketplace} from '../../typechain';

export interface BatchOrder {
  orderLeft: Order;
  signatureLeft: string;
  orderRight: Order;
}

export async function createSimpleOrder(
  seller: string,
  buyer: string,
  nftAddress: string,
  token: string,
  origin: string,
  feeServiceReceiver: string,
  type: string,
  quantitySell: number,
  quantityBuy: number,
  verifyContract: Marketplace
) {
  const ZERO = '0x0000000000000000000000000000000000000000';
  const partOrigin = {
    account: feeServiceReceiver,
    value: 1000,
  };
  const data_v1 = {
    recipient: ZERO,
    originFees: [partOrigin],
    isMakeFill: true,
  };
  const nft = {
    address: nftAddress,
    tokenId: '1',
  };

  const royalties = [
    {
      account: origin,
      value: 500,
    },
  ];
  const encDataSeller = await verifyContract.encode(data_v1);

  const dataENC = await verifyContract.encodeNFT(royalties);
  const now = new Date().getTime();
  const left: Order = Order(
    seller,
    Asset(type, dataENC, quantitySell, nft.address, nft.tokenId),
    ZERO,
    Asset(ERC20, enc(token), '1000000000000000000', ZERO, 0),
    now,
    0,
    0,
    ORDER_DATA,
    encDataSeller
  );
  const right = Order(
    buyer,
    Asset(ERC20, enc(token), '1000000000000000000', ZERO, 0),
    seller,
    Asset(type, dataENC, quantityBuy, nft.address, nft.tokenId),
    now,
    0,
    0,
    '0xffffffff',
    '0x'
  );
  return {left, right};
}

export async function createBatchOrder(
  seller: SignerWithAddress,
  buyer: string,
  nftAddress: string,
  token: string,
  origin: string,
  feeServiceReceiver: string,
  type: string,
  quantitySell: number,
  quantityBuy: number,
  verifyContract: any
): Promise<BatchOrder[]> {
  const ZERO = '0x0000000000000000000000000000000000000000';
  const partOrigin = {
    account: feeServiceReceiver,
    value: 1000,
  };
  const data_v1 = {
    recipient: ZERO,
    originFees: [partOrigin],
    isMakeFill: true,
  };
  const batchOrder: BatchOrder[] = [];
  await Promise.all(
    [1, 2, 3].map(async (e) => {
      const nft = {
        address: nftAddress,
        tokenId: e,
      };

      const royalties = [
        {
          account: origin,
          value: 500,
        },
      ];
      const encDataSeller = await verifyContract.encode(data_v1);
      const dataENC = await verifyContract.encodeNFT(royalties);
      const now = new Date().getTime();
      const left = Order(
        seller.address,
        Asset(type, dataENC, quantitySell, nft.address, nft.tokenId),
        ZERO,
        Asset(ERC20, enc(token), '1000000000000000000', ZERO, 0),
        now,
        0,
        0,
        ORDER_DATA,
        encDataSeller
      );

      const right = Order(
        buyer,
        Asset(ERC20, enc(token), '1000000000000000000', ZERO, 0),
        seller.address,
        Asset(type, dataENC, quantityBuy, nft.address, nft.tokenId),
        now,
        0,
        0,
        '0xffffffff',
        '0x'
      );

      const signatureLeft = await sign(left, seller, verifyContract.address);
      batchOrder.push({
        orderLeft: left,
        signatureLeft: signatureLeft,
        orderRight: right,
      });
      return batchOrder;
    })
  );
  return batchOrder;
}
