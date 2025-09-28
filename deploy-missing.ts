#!/usr/bin/env node
/**
 * Deploy missing ENS contracts that failed in the main deployment
 */
 
import { createPublicClient, createWalletClient, http, parseEther, getContract, namehash, keccak256, toBytes, zeroHash, zeroAddress } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { defineChain } from 'viem'
import { readFileSync, writeFileSync } from 'fs'
 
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
  blockExplorers: {
    default: { name: 'Explorer', url: 'https://explorer.oorthnexus.xyz' },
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
 
function getContractArtifact(contractName: string) {
  const possiblePaths = [
    `artifacts/contracts/wrapper/NameWrapper.sol/NameWrapper.json`,
    `artifacts/contracts/resolvers/PublicResolver.sol/PublicResolver.json`,
    `artifacts/contracts/universalResolver/UniversalResolver.sol/UniversalResolver.json`,
    `artifacts/contracts/dnssec-oracle/DNSSECImpl.sol/DNSSECImpl.json`,
    `artifacts/contracts/test/TestRegistrar.sol/TestRegistrar.json`,
    `artifacts/contracts/ethregistrar/FIFSRegistrar.sol/FIFSRegistrar.json`,
  ]
 
  for (const path of possiblePaths) {
    if (path.includes(contractName)) {
      try {
        const content = readFileSync(path, 'utf8')
        return JSON.parse(content)
      } catch (e) {
        console.warn(`⚠️  Could not read ${path}:`, e.message)
        continue
      }
    }
  }
 
  console.warn(`⚠️  Artifact not found for ${contractName}`)
  return null
}
 
async function deployContract(name: string, args: any[] = []) {
  console.log(`\n📦 Deploying ${name}...`)
 
  const artifact = getContractArtifact(name)
  if (!artifact) {
    console.error(`❌ Could not load artifact for ${name}`)
    return null
  }
 
  try {
    const hash = await walletClient.deployContract({
      abi: artifact.abi,
      bytecode: artifact.bytecode as `0x${string}`,
      args,
    })
 
    console.log(`  Transaction hash: ${hash}`)
 
    const receipt = await publicClient.waitForTransactionReceipt({ hash })
    console.log(`  ✅ ${name} deployed at: ${receipt.contractAddress}`)
    console.log(`  Gas used: ${receipt.gasUsed}`)
 
    return {
      address: receipt.contractAddress,
      abi: artifact.abi,
      transactionHash: hash,
      blockNumber: receipt.blockNumber
    }
  } catch (error) {
    console.error(`❌ Failed to deploy ${name}:`, error)
    return null
  }
}
 
async function deployMissingContracts() {
  console.log('🔧 Deploying Missing ENS Contracts')
  console.log('=' .repeat(50))
 
  const newDeployments = { ...contracts }
 
  // Try to deploy NameWrapper
  if (!contracts.NameWrapper) {
    console.log('\n📦 Attempting NameWrapper deployment...')
    const nameWrapper = await deployContract('NameWrapper', [
      contracts.ENSRegistry,
      contracts.BaseRegistrarImplementation,
      contracts.StaticMetadataService || zeroAddress
    ])
    if (nameWrapper) newDeployments.NameWrapper = nameWrapper.address
  }
 
  // Try to deploy PublicResolver
  if (!contracts.PublicResolver) {
    console.log('\n🔍 Attempting PublicResolver deployment...')
    const publicResolver = await deployContract('PublicResolver', [
      contracts.ENSRegistry,
      newDeployments.NameWrapper || zeroAddress,
      contracts.ETHRegistrarController,
      contracts.ReverseRegistrar
    ])
    if (publicResolver) newDeployments.PublicResolver = publicResolver.address
  }
 
  // Try to deploy UniversalResolver
  if (!contracts.UniversalResolver) {
    console.log('\n🌐 Attempting UniversalResolver deployment...')
    const universalResolver = await deployContract('UniversalResolver', [
      contracts.ENSRegistry,
      ['https://universal-resolver.oorth.network/']
    ])
    if (universalResolver) newDeployments.UniversalResolver = universalResolver.address
  }
 
  // Try to deploy DNSSECImpl
  if (!contracts.DNSSECImpl) {
    console.log('\n🔐 Attempting DNSSECImpl deployment...')
    const dnssecImpl = await deployContract('DNSSECImpl')
    if (dnssecImpl) newDeployments.DNSSECImpl = dnssecImpl.address
  }
 
  // Try to deploy TestRegistrar
  if (!contracts.TestRegistrar) {
    console.log('\n🧪 Attempting TestRegistrar deployment...')
    const testRegistrar = await deployContract('TestRegistrar', [
      contracts.ENSRegistry,
      namehash('test')
    ])
    if (testRegistrar) newDeployments.TestRegistrar = testRegistrar.address
  }
 
  // Try to deploy FIFSRegistrar
  if (!contracts.FIFSRegistrar) {
    console.log('\n📝 Attempting FIFSRegistrar deployment...')
    const fifsRegistrar = await deployContract('FIFSRegistrar', [
      contracts.ENSRegistry,
      namehash('fifs')
    ])
    if (fifsRegistrar) newDeployments.FIFSRegistrar = fifsRegistrar.address
  }
 
  return newDeployments
}
 
async function main() {
  try {
    console.log(`Account: ${account.address}`)
    console.log(`Network: ${oorth.name} (Chain ID: ${oorth.id})`)
 
    const balance = await publicClient.getBalance({ address: account.address })
    console.log(`Balance: ${Number(balance) / 1e18} OXT`)
 
    const updatedDeployments = await deployMissingContracts()
 
    // Update deployment file
    const updatedDeploymentInfo = {
      ...existingDeployments,
      contracts: updatedDeployments,
      timestamp: new Date().toISOString(),
      metadata: {
        ...existingDeployments.metadata,
        totalContracts: Object.keys(updatedDeployments).length,
        lastUpdate: new Date().toISOString()
      }
    }
 
    writeFileSync('deployments-oorth-complete.json', JSON.stringify(updatedDeploymentInfo, null, 2))
 
    console.log('\n📋 Updated Deployment Summary:')
    console.log(`  Total contracts: ${Object.keys(updatedDeployments).length}`)
 
    const newContracts = Object.keys(updatedDeployments).filter(name => !contracts[name])
    if (newContracts.length > 0) {
      console.log(`  New contracts deployed: ${newContracts.join(', ')}`)
    }
 
    console.log('\n💾 Updated deployment info saved to deployments-oorth-complete.json')
 
  } catch (error) {
    console.error('❌ Deployment failed:', error)
    process.exit(1)
  }
}
 
main().catch(console.error)