#!/usr/bin/env node
/**
 * Complete ENS deployment script for Oorth network
 * Deploys ALL ENS contracts for a production-ready system
 */
 
import { createPublicClient, createWalletClient, http, parseEther, getContract, namehash, keccak256, toBytes, zeroHash, zeroAddress } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { defineChain } from 'viem'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
 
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
let existingDeployments: any = {}
try {
  existingDeployments = JSON.parse(readFileSync('deployments-oorth-final.json', 'utf8'))
} catch (e) {
  console.log('No existing deployments found, starting fresh...')
}
 
// Function to read contract artifacts
function getContractArtifact(contractName: string) {
  const possiblePaths = [
    // Registry contracts
    `artifacts/contracts/registry/ENSRegistry.sol/ENSRegistry.json`,
    `artifacts/contracts/registry/ENSRegistryWithFallback.sol/ENSRegistryWithFallback.json`,
 
    // Root contract
    `artifacts/contracts/root/Root.sol/Root.json`,
 
    // Registrar contracts
    `artifacts/contracts/ethregistrar/BaseRegistrarImplementation.sol/BaseRegistrarImplementation.json`,
    `artifacts/contracts/ethregistrar/ETHRegistrarController.sol/ETHRegistrarController.json`,
    `artifacts/contracts/ethregistrar/BulkRenewal.sol/BulkRenewal.json`,
    `artifacts/contracts/ethregistrar/StaticBulkRenewal.sol/StaticBulkRenewal.json`,
 
    // Price oracles
    `artifacts/contracts/ethregistrar/DummyOracle.sol/DummyOracle.json`,
    `artifacts/contracts/ethregistrar/ExponentialPremiumPriceOracle.sol/ExponentialPremiumPriceOracle.json`,
    `artifacts/contracts/ethregistrar/LinearPremiumPriceOracle.sol/LinearPremiumPriceOracle.json`,
    `artifacts/contracts/ethregistrar/StablePriceOracle.sol/StablePriceOracle.json`,
 
    // Resolvers
    `artifacts/contracts/resolvers/PublicResolver.sol/PublicResolver.json`,
    `artifacts/contracts/resolvers/OwnedResolver.sol/OwnedResolver.json`,
 
    // Reverse registrar and resolvers
    `artifacts/contracts/reverseRegistrar/ReverseRegistrar.sol/ReverseRegistrar.json`,
    `artifacts/contracts/reverseResolver/DefaultReverseResolver.sol/DefaultReverseResolver.json`,
 
    // Wrapper contracts
    `artifacts/contracts/wrapper/NameWrapper.sol/NameWrapper.json`,
    `artifacts/contracts/wrapper/StaticMetadataService.sol/StaticMetadataService.json`,
 
    // Universal resolver
    `artifacts/contracts/universalResolver/UniversalResolver.sol/UniversalResolver.json`,
 
    // DNS contracts
    `artifacts/contracts/dnsregistrar/DNSRegistrar.sol/DNSRegistrar.json`,
    `artifacts/contracts/dnsregistrar/OffchainDNSResolver.sol/OffchainDNSResolver.json`,
    `artifacts/contracts/dnsregistrar/SimplePublicSuffixList.sol/SimplePublicSuffixList.json`,
    `artifacts/contracts/dnssec-oracle/DNSSECImpl.sol/DNSSECImpl.json`,
 
    // Test contracts
    `artifacts/contracts/test/TestRegistrar.sol/TestRegistrar.json`,
    `artifacts/contracts/ethregistrar/FIFSRegistrar.sol/FIFSRegistrar.json`,
  ]
 
  for (const path of possiblePaths) {
    if (path.includes(contractName)) {
      try {
        const content = readFileSync(path, 'utf8')
        return JSON.parse(content)
      } catch (e) {
        continue
      }
    }
  }
 
  // Try to find in any subdirectory
  try {
    const content = readFileSync(`artifacts/contracts/**/${contractName}.sol/${contractName}.json`, 'utf8')
    return JSON.parse(content)
  } catch (e) {
    console.warn(`⚠️  Artifact not found for ${contractName}, skipping...`)
    return null
  }
}
 
async function deployContract(name: string, args: any[] = [], skipIfExists = true) {
  // Check if already deployed
  if (skipIfExists && existingDeployments.contracts && existingDeployments.contracts[name]) {
    console.log(`⏭️  ${name} already deployed at: ${existingDeployments.contracts[name]}`)
    return {
      address: existingDeployments.contracts[name],
      abi: getContractArtifact(name)?.abi || [],
      existing: true
    }
  }
 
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
 
async function deployAllContracts() {
  console.log('🚀 Starting Complete ENS Deployment on Oorth Network')
  console.log('=' .repeat(70))
  console.log(`Account: ${account.address}`)
  console.log(`Network: ${oorth.name} (Chain ID: ${oorth.id})`)
  console.log('')
 
  const deployments: Record<string, any> = { ...existingDeployments.contracts || {} }
 
  // Phase 1: Core Registry Contracts
  console.log('\n🏗️  Phase 1: Core Registry Contracts')
  console.log('-'.repeat(40))
 
  const registry = await deployContract('ENSRegistry')
  if (!registry) return
  deployments.ENSRegistry = registry.address
 
  const registryWithFallback = await deployContract('ENSRegistryWithFallback', [registry.address])
  if (registryWithFallback) deployments.ENSRegistryWithFallback = registryWithFallback.address
 
  const root = await deployContract('Root', [registry.address])
  if (!root) return
  deployments.Root = root.address
 
  // Phase 2: Base Registrar and Price Oracles
  console.log('\n💰 Phase 2: Registrar and Price Oracles')
  console.log('-'.repeat(40))
 
  const oxtNode = namehash('oxt')
  const baseRegistrar = await deployContract('BaseRegistrarImplementation', [registry.address, oxtNode])
  if (!baseRegistrar) return
  deployments.BaseRegistrarImplementation = baseRegistrar.address
 
  // Deploy price oracles
  const dummyOracle = await deployContract('DummyOracle', [100000000]) // $1 USD with 8 decimals
  if (dummyOracle) deployments.DummyOracle = dummyOracle.address
 
  const rentPrices = [
    parseEther('640'), // 1 letter: $640/year
    parseEther('160'), // 2 letter: $160/year  
    parseEther('5'),   // 3 letter: $5/year
    parseEther('5'),   // 4 letter: $5/year
    parseEther('5')    // 5+ letter: $5/year
  ]
 
  const stablePriceOracle = await deployContract('StablePriceOracle', [dummyOracle?.address || zeroAddress, rentPrices])
  if (stablePriceOracle) deployments.StablePriceOracle = stablePriceOracle.address
 
  const exponentialPriceOracle = await deployContract('ExponentialPremiumPriceOracle', [
    dummyOracle?.address || zeroAddress,
    rentPrices,
    parseEther('100000'), // start premium
    21 // decay days
  ])
  if (exponentialPriceOracle) deployments.ExponentialPremiumPriceOracle = exponentialPriceOracle.address
 
  const linearPriceOracle = await deployContract('LinearPremiumPriceOracle', [
    dummyOracle?.address || zeroAddress,
    rentPrices,
    parseEther('100000'), // start premium
    parseEther('1000')    // end premium
  ])
  if (linearPriceOracle) deployments.LinearPremiumPriceOracle = linearPriceOracle.address
 
  // Phase 3: Reverse Registration
  console.log('\n🔄 Phase 3: Reverse Registration')
  console.log('-'.repeat(40))
 
  const reverseRegistrar = await deployContract('ReverseRegistrar', [registry.address])
  if (!reverseRegistrar) return
  deployments.ReverseRegistrar = reverseRegistrar.address
 
  const defaultReverseResolver = await deployContract('DefaultReverseResolver', [registry.address])
  if (defaultReverseResolver) deployments.DefaultReverseResolver = defaultReverseResolver.address
 
  // Phase 4: Controllers
  console.log('\n🎮 Phase 4: Controllers')
  console.log('-'.repeat(40))
 
  const ethRegistrarController = await deployContract('ETHRegistrarController', [
    baseRegistrar.address,
    exponentialPriceOracle?.address || stablePriceOracle?.address || zeroAddress,
    60,    // min commitment age
    86400, // max commitment age
    reverseRegistrar.address,
    account.address, // name wrapper (temporary)
    account.address  // owner
  ])
  if (!ethRegistrarController) return
  deployments.ETHRegistrarController = ethRegistrarController.address
 
  // Phase 5: Wrapper System
  console.log('\n📦 Phase 5: Name Wrapper System')
  console.log('-'.repeat(40))
 
  const staticMetadataService = await deployContract('StaticMetadataService', [
    'https://metadata.ens.domains/oorth/{id}'
  ])
  if (staticMetadataService) deployments.StaticMetadataService = staticMetadataService.address
 
  const nameWrapper = await deployContract('NameWrapper', [
    registry.address,
    baseRegistrar.address,
    staticMetadataService?.address || zeroAddress
  ])
  if (nameWrapper) deployments.NameWrapper = nameWrapper.address
 
  // Phase 6: Resolvers
  console.log('\n🔍 Phase 6: Resolvers')
  console.log('-'.repeat(40))
 
  const publicResolver = await deployContract('PublicResolver', [
    registry.address,
    nameWrapper?.address || zeroAddress,
    ethRegistrarController.address,
    reverseRegistrar.address
  ])
  if (publicResolver) deployments.PublicResolver = publicResolver.address
 
  const ownedResolver = await deployContract('OwnedResolver')
  if (ownedResolver) deployments.OwnedResolver = ownedResolver.address
 
  // Phase 7: Utility Contracts
  console.log('\n🛠️  Phase 7: Utility Contracts')
  console.log('-'.repeat(40))
 
  const bulkRenewal = await deployContract('BulkRenewal', [registry.address])
  if (bulkRenewal) deployments.BulkRenewal = bulkRenewal.address
 
  const staticBulkRenewal = await deployContract('StaticBulkRenewal', [registry.address])
  if (staticBulkRenewal) deployments.StaticBulkRenewal = staticBulkRenewal.address
 
  const universalResolver = await deployContract('UniversalResolver', [
    registry.address,
    ['https://universal-resolver.oorth.network/']
  ])
  if (universalResolver) deployments.UniversalResolver = universalResolver.address
 
  // Phase 8: DNS Integration
  console.log('\n🌐 Phase 8: DNS Integration')
  console.log('-'.repeat(40))
 
  const simplePublicSuffixList = await deployContract('SimplePublicSuffixList')
  if (simplePublicSuffixList) deployments.SimplePublicSuffixList = simplePublicSuffixList.address
 
  const dnssecImpl = await deployContract('DNSSECImpl')
  if (dnssecImpl) deployments.DNSSECImpl = dnssecImpl.address
 
  const dnsRegistrar = await deployContract('DNSRegistrar', [
    zeroAddress, // previous registrar
    registry.address,
    dnssecImpl?.address || zeroAddress,
    simplePublicSuffixList?.address || zeroAddress,
    registry.address // resolver
  ])
  if (dnsRegistrar) deployments.DNSRegistrar = dnsRegistrar.address
 
  const offchainDNSResolver = await deployContract('OffchainDNSResolver', [
    registry.address,
    dnssecImpl?.address || zeroAddress,
    'https://dns-gateway.oorth.network/'
  ])
  if (offchainDNSResolver) deployments.OffchainDNSResolver = offchainDNSResolver.address
 
  // Phase 9: Test Contracts (for development)
  console.log('\n🧪 Phase 9: Test/Development Contracts')
  console.log('-'.repeat(40))
 
  const testRegistrar = await deployContract('TestRegistrar', [registry.address, namehash('test')])
  if (testRegistrar) deployments.TestRegistrar = testRegistrar.address
 
  const fifsRegistrar = await deployContract('FIFSRegistrar', [registry.address, namehash('fifs')])
  if (fifsRegistrar) deployments.FIFSRegistrar = fifsRegistrar.address
 
  return deployments
}
 
async function main() {
  try {
    const balance = await publicClient.getBalance({ address: account.address })
    console.log(`Account balance: ${Number(balance) / 1e18} OXT`)
 
    if (balance === 0n) {
      console.error('❌ Account has no balance. Please fund the account first.')
      return
    }
 
    const deployments = await deployAllContracts()
    if (!deployments) {
      console.error('❌ Deployment failed')
      return
    }
 
    console.log('\n🎉 Complete ENS deployment finished!')
    console.log('=' .repeat(70))
 
    // Save comprehensive deployment info
    const deploymentInfo = {
      network: 'oorth',
      chainId: oorth.id,
      deployer: account.address,
      timestamp: new Date().toISOString(),
      domain: 'oxt',
      contracts: deployments,
      explorer: 'https://explorer.oorthnexus.xyz',
      rpc: 'https://rpc-data.oorthnexus.xyz',
      metadata: {
        totalContracts: Object.keys(deployments).length,
        phases: [
          'Core Registry Contracts',
          'Registrar and Price Oracles', 
          'Reverse Registration',
          'Controllers',
          'Name Wrapper System',
          'Resolvers',
          'Utility Contracts',
          'DNS Integration',
          'Test/Development Contracts'
        ]
      }
    }
 
    console.log('\n📋 Deployment Summary:')
    console.log(`  Total contracts deployed: ${Object.keys(deployments).length}`)
 
    for (const [name, address] of Object.entries(deployments)) {
      console.log(`  ${name}: ${address}`)
    }
 
    writeFileSync('deployments-oorth-complete.json', JSON.stringify(deploymentInfo, null, 2))
    console.log('\n💾 Complete deployment info saved to deployments-oorth-complete.json')
 
  } catch (error) {
    console.error('❌ Deployment failed:', error)
    process.exit(1)
  }
}
 
main().catch(console.error)