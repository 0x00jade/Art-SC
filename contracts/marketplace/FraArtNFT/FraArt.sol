// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import {ERC721} from '@openzeppelin/contracts/token/ERC721/ERC721.sol';
import {ERC721URIStorage} from '@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol';
import {Pausable} from '@openzeppelin/contracts/security/Pausable.sol';
import {Ownable} from '@openzeppelin/contracts/access/Ownable.sol';
import {ReentrancyGuard} from '@openzeppelin/contracts/security/ReentrancyGuard.sol';

contract FraArtNFT is ERC721, ERC721URIStorage, Pausable, Ownable, ReentrancyGuard {
  uint256 private _tokenIdCounter;
  address public admin;
  event Creator(address creator, uint256 tokenId);

  /**
   * @notice Validate caller
   */
  modifier onlyAdmin() {
    require(admin == msg.sender, 'FraArt: The caller is not admin');
    _;
  }

  constructor(string memory _name, string memory _symbol) ERC721(_name, _symbol) {
    admin = msg.sender;
  }

  function safeMint(address creator, address to, string memory uri) public onlyAdmin whenNotPaused nonReentrant {
    uint256 tokenId = _tokenIdCounter;
    ++_tokenIdCounter;
    _safeMint(to, tokenId);
    _setTokenURI(tokenId, uri);
    emit Creator(creator, tokenId);
  }

  function setTokenUri(uint256 tokenId, string memory uri) public whenNotPaused {
    require(_ownerOf(tokenId) == msg.sender && admin == msg.sender, 'Required be both owner and admin');
    _setTokenURI(tokenId, uri);
  }

  function pause() public onlyOwner {
    _pause();
  }

  function unpause() public onlyOwner {
    _unpause();
  }

  function setAdmin(address _newAdmin) public onlyOwner {
    admin = _newAdmin;
  }
  
  function tokenURI(uint256 tokenId) public view override(ERC721, ERC721URIStorage) returns (string memory) {
    return super.tokenURI(tokenId);
  }

  function supportsInterface(bytes4 interfaceId) public view override(ERC721, ERC721URIStorage) returns (bool) {
    return super.supportsInterface(interfaceId);
  }

  function _beforeTokenTransfer(
    address from,
    address to,
    uint256 tokenId,
    uint256 batchSize
  ) internal override whenNotPaused {
    super._beforeTokenTransfer(from, to, tokenId, batchSize);
  }

  // The following functions are overrides required by Solidity.

  function _burn(uint256 tokenId) internal override(ERC721, ERC721URIStorage) {
    super._burn(tokenId);
  }
}
