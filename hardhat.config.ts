import {config as dotEnvConfig} from 'dotenv';

dotEnvConfig();
import {HardhatUserConfig} from 'hardhat/types';
import 'hardhat-typechain';
import 'hardhat-deploy';
import 'hardhat-deploy-ethers';
import 'hardhat-contract-sizer';
import 'hardhat-gas-reporter';
import '@nomiclabs/hardhat-etherscan';
import "@xyrusworx/hardhat-solidity-json";

const accounts = [
  process.env.PRIVATE_KEY || '',
];

const config: HardhatUserConfig = {
  defaultNetwork: 'hardhat',
  networks: {
    hardhat: {
      tags: process.env.DEFAULT_TAG ? process.env.DEFAULT_TAG.split(',') : ['prod'],
      live: false,
      saveDeployments: false,
      allowUnlimitedContractSize: true,
      chainId: 1,
    },
    mainnet: {
      tags: ['development'],
      live: true,
      saveDeployments: true,
      accounts,
      loggingEnabled: true,
      url: `https://eth.llamarpc.com`,
    },
    goerli: {
      tags: ['development'],
      live: true,
      saveDeployments: true,
      accounts,
      loggingEnabled: true,
      url: `https://rpc.ankr.com/eth_goerli`,
    },
    sepolia: {
      tags: ['development'],
      live: true,
      saveDeployments: true,
      accounts,
      loggingEnabled: true,
      url: `https://eth-sepolia.api.onfinality.io/public`,
    }
  },
  etherscan: {
    apiKey: process.env.ETHERSCAN_API_KEY,
  },
  namedAccounts: {
    deployer: 0,
  },
  solidity: {
    compilers: [
      {
        version: '0.8.17',
        settings: {
          optimizer: {
            enabled: true,
            runs: 200,
          },
          viaIR: true,
        },
      },
    ],
  },
  typechain: {
    outDir: 'typechain',
    target: 'ethers-v5',
  },
  paths: {
    sources: './contracts', // change to './test' to compile contracts at test folder
    tests: './test',
    cache: './cache',
    artifacts: './artifacts',
  },
  mocha: {
    timeout: 200000,
  },
  contractSizer: {
    alphaSort: true,
    runOnCompile: true,
    disambiguatePaths: false,
  },
};

export default config;
