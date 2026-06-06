import {ethers} from 'hardhat';
import {deployMockContract} from '@ethereum-waffle/mock-contract';
import {SignerWithAddress} from 'hardhat-deploy-ethers/signers';

async function deployMockForName(deployer: SignerWithAddress, name: string) {
  const Contract = await ethers.getContractAt(name, ethers.constants.AddressZero);
  const FormatTypes = ethers.utils.FormatTypes;
  const mock =  await deployMockContract(deployer, Contract.interface.format(FormatTypes.json));
  return mock;
  //return await deployMockContract(deployer, Contract.abi);
}

export {deployMockForName};
