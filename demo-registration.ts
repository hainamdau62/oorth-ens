#!/usr/bin/env node
/**
 * Demo script showing how to register a .oxt domain on Oorth network
 */

import { createPublicClient, createWalletClient, http, getContract, parseEther, keccak256, toBytes, encodePacked } from 'viem'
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

// Load deployment info
const deploymentInfo = JSON.parse(readFileSync('deployments-oorth-final.json', 'utf8'))
const contracts = deploymentInfo.contracts

function getContractArtifact(contractName: string) {
  const possiblePaths = [
    `artifacts/contracts/ethregistrar/ETHRegistrarController.sol/ETHRegistrarController.json`,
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
  throw new Error(`Artifact not found for ${contractName}`)
}

async function demonstrateRegistration() {
  console.log('🎯 ENS .oxt Domain Registration Demo')
  console.log('=' .repeat(50))
  console.log(`Network: ${oorth.name}`)
  console.log(`Account: ${account.address}`)
  console.log('')

  try {
    // Get controller contract
    const controllerAbi = getContractArtifact('ETHRegistrarController').abi
    const controller = getContract({
      address: contracts.ETHRegistrarController as `0x${string}`,
      abi: controllerAbi,
      client: { public: publicClient, wallet: walletClient }
    })

    const domainName = 'demo'
    const duration = 365 * 24 * 60 * 60 // 1 year in seconds

    console.log(`🔍 Checking availability of "${domainName}.oxt"...`)
    const available = await controller.read.available([domainName])
    console.log(`  Available: ${available}`)

    if (!available) {
      console.log('  ❌ Domain is not available')
      return
    }

    console.log(`💰 Getting registration cost...`)
    const rentPrice = await controller.read.rentPrice([domainName, duration])
    console.log(`  Base rent: ${rentPrice.base} wei`)
    console.log(`  Premium: ${rentPrice.premium} wei`)
    console.log(`  Total: ${BigInt(rentPrice.base) + BigInt(rentPrice.premium)} wei`)

    console.log(`🔐 Creating commitment...`)
    const secret = keccak256(toBytes('my-secret-' + Date.now()))
    const commitment = await controller.read.makeCommitment([
      domainName,
      account.address,
      duration,
      secret,
      account.address, // resolver
      [],              // data
      false,           // reverseRecord
      0                // ownerControlledFuses
    ])
    console.log(`  Commitment: ${commitment}`)

    console.log(`📝 Submitting commitment...`)
    const commitTx = await controller.write.commit([commitment])
    await publicClient.waitForTransactionReceipt({ hash: commitTx })
    console.log(`  ✅ Commitment submitted: ${commitTx}`)

    console.log(`⏳ Waiting for commitment age (60 seconds)...`)
    await new Promise(resolve => setTimeout(resolve, 65000)) // Wait 65 seconds to be safe

    console.log(`🚀 Registering domain "${domainName}.oxt"...`)
    const totalCost = BigInt(rentPrice.base) + BigInt(rentPrice.premium)
    
    const registerTx = await controller.write.register([
      domainName,
      account.address,
      duration,
      secret,
      account.address, // resolver
      [],              // data
      false,           // reverseRecord
      0                // ownerControlledFuses
    ], {
      value: totalCost
    })

    const receipt = await publicClient.waitForTransactionReceipt({ hash: registerTx })
    console.log(`  ✅ Domain registered successfully!`)
    console.log(`  Transaction: ${registerTx}`)
    console.log(`  Block: ${receipt.blockNumber}`)

    console.log(`\n🎉 Success! "${domainName}.oxt" is now registered to ${account.address}`)
    console.log(`🔗 View on explorer: ${oorth.blockExplorers.default.url}/tx/${registerTx}`)

  } catch (error) {
    console.error('❌ Registration failed:', error)
  }
}

async function main() {
  await demonstrateRegistration()
}

// Only run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(console.error)
}