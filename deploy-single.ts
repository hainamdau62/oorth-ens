#!/usr/bin/env node
/**
 * Deploy a single contract for testing
 */
 
import { createPublicClient, createWalletClient, http, parseEther, getContract, namehash, keccak256, toBytes, zeroHash, zeroAddress } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { defineChain } from 'viem'
import { readFileSync } from 'fs'
 
// Define Oorth chain
const oorth = defineChain({
  id: 982025,
  name: 'Oorth',
  network: 'oorth',
  nativeCurrency: {
    decimals: 18,
    name: 'OXT',
    symbol: 'OXT',
  },
  rpcUrls: {
    default: {
      http: ['https://rpc-data.oorthnexus.xyz'],
    },
  },
})
 
// Setup account and clients
const account = privateKeyToAccount(`0x6fd92db1feb8119b128749c02a7e244c5dff08e98c9ef17491aa967db63eb2b1`)
 
const publicClient = createPublicClient({
  chain: oorth,
  transport: http()
})
 
const walletClient = createWalletClient({
  account,
  chain: oorth,
  transport: http()
})
 
// Load existing deployments
const existingDeployments = JSON.parse(readFileSync('deployments-oorth-complete.json', 'utf8'))
const contracts = existingDeployments.contracts
 
async function deployNameWrapper() {
  console.log('🔧 Deploying NameWrapper...')
 
  try {
    const artifact = JSON.parse(readFileSync('artifacts/contracts/wrapper/NameWrapper.sol/NameWrapper.json', 'utf8'))
 
    console.log('  Constructor args:')
    console.log(`    ENSRegistry: ${contracts.ENSRegistry}`)
    console.log(`    BaseRegistrar: ${contracts.BaseRegistrarImplementation}`)
    console.log(`    MetadataService: ${contracts.StaticMetadataService}`)
 
    const hash = await walletClient.deployContract({
      abi: artifact.abi,
      bytecode: artifact.bytecode as `0x${string}`,
      args: [
        contracts.ENSRegistry,
        contracts.BaseRegistrarImplementation,
        contracts.StaticMetadataService
      ],
    })
 
    console.log(`  Transaction hash: ${hash}`)
 
    const receipt = await publicClient.waitForTransactionReceipt({ hash })
    console.log(`  ✅ NameWrapper deployed at: ${receipt.contractAddress}`)
    console.log(`  Gas used: ${receipt.gasUsed}`)
 
    return receipt.contractAddress
 
  } catch (error) {
    console.error('❌ NameWrapper deployment failed:', error)
    return null
  }
}
 
async function main() {
  const balance = await publicClient.getBalance({ address: account.address })
  console.log(`Balance: ${Number(balance) / 1e18} OXT`)
 
  const nameWrapperAddress = await deployNameWrapper()
 
  if (nameWrapperAddress) {
    console.log(`\n🎉 NameWrapper successfully deployed at: ${nameWrapperAddress}`)
  }
}
 
main().catch(console.error)