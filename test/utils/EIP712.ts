import {SignerWithAddress} from 'hardhat-deploy-ethers/signers';
import {web3} from './web-service';
import {AbstractProvider} from 'web3-core';
import {Provider} from '@truffle/hdwallet-provider/dist/constructor/types';
interface TypedDataField {
  type: string;
  name: string;
}

interface TypedData {
  types: {
    [key: string]: TypedDataField[];
  };
  domain: any;
  primaryType: string;
  message: any;
}

interface Signature {
  data: string;
  sig: string;
  v: number;
  r: string;
  s: string;
}

const DOMAIN_TYPE: TypedDataField[] = [
  {
    type: 'string',
    name: 'name',
  },
  {
    type: 'string',
    name: 'version',
  },
  {
    type: 'uint256',
    name: 'chainId',
  },
  {
    type: 'address',
    name: 'verifyingContract',
  },
];

const signTypedMessage = function (from: SignerWithAddress, data: string): Promise<Signature> {
  return new Promise(async (resolve, reject) => {
    async function cb(err: any, result: any): Promise<void> {
      if (err) {
        return reject(err);
      }
      if (result.error) {
        console.log('error', result.error);
      }
      const sig = result.result;
      const sig0 = sig.substring(2);
      const r = '0x' + sig0.substring(0, 64);
      const s = '0x' + sig0.substring(64, 128);
      const v = parseInt(sig0.substring(128, 130), 16);
      resolve({
        data,
        sig,
        v,
        r,
        s,
      });
    }
    // if (web3.currentProvider.isMetaMask) {
    //   console.log(22222);
    //   web3.currentProvider.sendAsync(
    //     {
    //       jsonrpc: '2.0',
    //       method: 'eth_signTypedData_v4',
    //       params: [from, JSON.stringify(data)],
    //       id: new Date().getTime(),
    //     },
    //     cb
    //   );
    // } else {
    //   let send: any = (web3.currentProvider as AbstractProvider)?.sendAsync;
    //   if (!send) {
    //     send = (web3.currentProvider as AbstractProvider)?.send;
    //   }
    //   send.bind(web3.currentProvider)(
    //     {
    //       jsonrpc: '2.0',
    //       method: 'eth_signTypedData',
    //       params: [from.address, data],
    //       from: from.address,
    //       id: new Date().getTime(),
    //     },
    //     cb
    //   );
    // }
  });
};

export = {
  createTypeData: function (domainData: any, primaryType: string, message: any, types: any): TypedData {
    const res = {
      types: {
        EIP712Domain: [
          {
            type: 'string',
            name: 'name',
          },
          {
            type: 'string',
            name: 'version',
          },
          {
            type: 'uint256',
            name: 'chainId',
          },
          {
            type: 'address',
            name: 'verifyingContract',
          },
        ],
        ...types,
      },
      domain: domainData,
      primaryType: primaryType,
      message: message,
    };
    return res;
  },
  signData: async function (from: SignerWithAddress, dataToSign: string): Promise<Signature> {
    const signature = await signTypedMessage(from, dataToSign);
    return signature;
  },
};
