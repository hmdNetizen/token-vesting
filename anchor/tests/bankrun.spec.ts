import * as anchor from '@coral-xyz/anchor'
import {BN} from "@coral-xyz/anchor"
import { Keypair, PublicKey } from '@solana/web3.js'
import { BanksClient, Clock, ProgramTestContext, startAnchor } from 'solana-bankrun'
import { BankrunProvider } from 'anchor-bankrun'
import IDL from '../target/idl/Vesting.json'
import { SYSTEM_PROGRAM_ID } from '@coral-xyz/anchor/dist/cjs/native/system'
import { Vesting } from '../target/types/Vesting'
import { createMint, mintTo } from 'spl-token-bankrun'
import NodeWallet from '@coral-xyz/anchor/dist/cjs/nodewallet'
import { TOKEN_PROGRAM_ID } from '@coral-xyz/anchor/dist/cjs/utils/token'

describe('Testing smart contract tests', () => {
  const companyName = 'companyName'
  let beneficiary: Keypair
  let context: ProgramTestContext
  let provider: BankrunProvider
  let program: anchor.Program<Vesting>
  let banksClient: BanksClient
  let employer: Keypair
  let mint: PublicKey
  let beneficiaryProvider: BankrunProvider
  let program2: anchor.Program<Vesting>
  let vestingAccountKey: PublicKey
  let treasureTokenAccount: PublicKey
  let employeeAccount: PublicKey

  beforeAll(async () => {
    beneficiary = new anchor.web3.Keypair()

    context = await startAnchor(
      '',
      [{ name: 'vesting', programId: new PublicKey(IDL.address) }],
      [
        {
          address: beneficiary.publicKey,
          info: {
            lamports: 1_000_000_000,
            data: Buffer.alloc(0),
            owner: SYSTEM_PROGRAM_ID,
            executable: false,
          },
        },
      ],
    )

    provider = new BankrunProvider(context)

    anchor.setProvider(provider)

    program = new anchor.Program<Vesting>(IDL as Vesting, provider)

    banksClient = context.banksClient

    employer = provider.wallet.payer

    mint = await createMint(banksClient, employer, employer.publicKey, null, 2)

    beneficiaryProvider = new BankrunProvider(context)
    beneficiaryProvider.wallet = new NodeWallet(beneficiary)

    program2 = new anchor.Program<Vesting>(IDL as Vesting, beneficiaryProvider);
    [vestingAccountKey] = PublicKey.findProgramAddressSync([Buffer.from(companyName)], program.programId);
    [treasureTokenAccount] = PublicKey.findProgramAddressSync(
      [Buffer.from('vesting_treasury'), Buffer.from(companyName)],
      program.programId,
    );

    [employeeAccount] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("employee_vesting"),
        beneficiary.publicKey.toBuffer(),
        vestingAccountKey.toBuffer()
      ],
      program.programId
    )
  })

  it("should create a vesting account", async () => {
    const tx = await program.methods.createVestingAccount(companyName).accounts({
      signer: employer.publicKey,
      mint,
      tokenProgram: TOKEN_PROGRAM_ID
    }).rpc({commitment: "confirmed"})

    const vestingAccountData = await program.account.vestingAccount.fetch(vestingAccountKey, "confirmed");
    console.log("Create Vesting Account: ", tx);
    console.log("Vesting Account Data", vestingAccountData);
  })

  it("should fund the treasury token account", async () => {
    const amount = 10_000 * 10 ** 9;
    const mintTx = await mintTo(
      banksClient,
      employer,
      mint,
      treasureTokenAccount,
      employer,
      amount
    )

    console.log("Mint Treasure Token Account:", mintTx)
  })

  it("should create employee vesting account", async () => {
    const tx2 = await program.methods.createEmployeeAccount(new BN(0), new BN(100), new BN(100), new BN(0)).accounts({beneficiary: beneficiary.publicKey, vestingAccount: vestingAccountKey}).rpc({commitment: "confirmed", skipPreflight: true})
    console.log("Create Emloyee Account Tx:", tx2);
    console.log("Employee Account:", employeeAccount.toBase58());
  })

  it("should claim employee's tested token", async () => {
    await new Promise((resolve) => setTimeout(resolve, 1000));

    const currentClock = await banksClient.getClock();
    context.setClock(
      new Clock(
        currentClock.slot,
        currentClock.epochStartTimestamp,
        currentClock.epoch,
        currentClock.leaderScheduleEpoch,
        1000n
      )
    );

    console.log("Employee account", employeeAccount.toBase58());

    const tx3 = await program2.methods
      .claimTokens(companyName)
      .accounts({
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc({ commitment: "confirmed" });

    console.log("Claim Tokens transaction signature", tx3);
  })
})
